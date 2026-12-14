/**
 * Vael native backend adapter for `@neotales/darwin-keychain`.
 *
 * Resolves the guarded `vael:darwin/keychain` module once via
 * `Vael.getBuiltInModule` (never a static `vael:*` import) and binds it to
 * the pure vault backend contract from `vault_core.ts`. Capability denial
 * is final (H-9): when the accessor exists but returns `undefined`, no
 * `process.getBuiltinModule` fallback is ever consulted.
 *
 * @module @neotales/darwin-keychain/vael
 * @internal
 */

import { KeychainError } from "./errors.ts";
import { DARWIN } from "./types.ts";
import type { KeychainItem, KeychainOptions } from "./types.ts";
import type { VaultBackend } from "./vault_core.ts";

const MAX_LIST_ENTRIES = 4096;

interface VaelKeychainModule {
  isAvailable?: () => boolean;
  getSecretSync(service: string, account: string, options?: KeychainOptions): Uint8Array | null;
  saveSecretSync(
    service: string,
    account: string,
    secret: string | Uint8Array,
    options?: KeychainOptions,
  ): void;
  removeSecretSync(service: string, account: string, options?: KeychainOptions): boolean;
  listSecretsSync(service?: string, options?: KeychainOptions): readonly KeychainItem[];
}

let cachedGetter: ((specifier: string) => unknown) | undefined;
let getterProbed = false;

function getVaelGetter(): ((specifier: string) => unknown) | undefined {
  if (!getterProbed) {
    getterProbed = true;
    const vael = (globalThis as { Vael?: { getBuiltInModule?: (s: string) => unknown } }).Vael;
    cachedGetter = typeof vael?.getBuiltInModule === "function"
      ? (specifier) => vael.getBuiltInModule!(specifier)
      : undefined;
  }
  return cachedGetter;
}

/** Reports whether the Vael capability accessor is present in this host. */
export function hasVaelAccessor(): boolean {
  return getVaelGetter() !== undefined;
}

let cachedModule: VaelKeychainModule | undefined;

function vaelModule(): VaelKeychainModule {
  if (cachedModule !== undefined) return cachedModule;
  const getter = getVaelGetter();
  if (getter === undefined) {
    throw new KeychainError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "vael:darwin/keychain requires the VaelJS runtime (Vael.getBuiltInModule is unavailable).",
    );
  }
  const mod = getter("vael:darwin/keychain") as VaelKeychainModule | undefined;
  if (mod && typeof mod.getSecretSync === "function") {
    cachedModule = mod;
    return mod;
  }
  throw new KeychainError(
    "VAEL_UNSUPPORTED_RUNTIME",
    "vael:darwin/keychain was denied by the VaelJS capability accessor.",
  );
}

function wrapVaelError(error: unknown): KeychainError {
  if (error instanceof KeychainError) return error;
  const code = (error as { code?: unknown })?.code;
  if (code === "VAEL_UNSUPPORTED_PLATFORM") return new KeychainError(DARWIN ? "VAEL_DARWIN_SYSTEM" : "VAEL_UNSUPPORTED_PLATFORM", "macOS Keychain is unavailable in this runtime.");
  const message = error instanceof Error ? error.message : String(error);
  return new KeychainError(
    typeof code === "string" ? code : "VAEL_DARWIN_SYSTEM",
    message,
    { cause: error },
  );
}

function vaelBackend(mod: VaelKeychainModule): VaultBackend {
  return {
    getSecret(service, account, options) {
      try {
        return mod.getSecretSync(service, account, options);
      } catch (error) {
        throw wrapVaelError(error);
      }
    },
    saveSecret(service, account, secret, options) {
      try {
        mod.saveSecretSync(service, account, secret, options);
      } catch (error) {
        throw wrapVaelError(error);
      }
    },
    removeSecret(service, account, options) {
      try {
        return mod.removeSecretSync(service, account, options);
      } catch (error) {
        throw wrapVaelError(error);
      }
    },
    listItems(service, options) {
      let items: readonly KeychainItem[];
      try {
        items = mod.listSecretsSync(service, options);
      } catch (error) {
        throw wrapVaelError(error);
      }
      if (items.length > MAX_LIST_ENTRIES) {
        throw new KeychainError(
          "VAEL_DARWIN_LIMIT_EXCEEDED",
          `Keychain listing exceeds ${MAX_LIST_ENTRIES} entries.`,
        );
      }
      return [...items].map((item) => ({
        service: item.service,
        account: item.account,
        label: item.label ?? null,
        comment: item.comment ?? null,
        accessGroup: item.accessGroup ?? null,
      }));
    },
  };
}

let cachedBackend: VaultBackend | undefined;

/** Returns the Vael-backed vault backend, resolving the module once. */
export function createVaelBackend(): VaultBackend {
  cachedBackend ??= vaelBackend(vaelModule());
  return cachedBackend;
}

/**
 * Returns the Vael-backed vault backend when the accessor is present,
 * otherwise `undefined` (the caller may select an FFI backend instead).
 */
export function tryVaelBackend(): VaultBackend | undefined {
  if (getVaelGetter() === undefined) return undefined;
  return createVaelBackend();
}

/** Reports whether the guarded Vael module is present and available. */
export function isVaelBackendAvailable(): boolean {
  if (getVaelGetter() === undefined) return false;
  try {
    const mod = vaelModule();
    return mod.isAvailable?.() ?? true;
  } catch {
    return false;
  }
}
