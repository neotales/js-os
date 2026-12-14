/**
 * Vael native backend adapter for `@neotales/win-cred`.
 *
 * Resolves the guarded `vael:win32/cred` module once via
 * `Vael.getBuiltInModule` (never a static `vael:*` import) and binds it to
 * the pure vault backend contract from `vault_core.ts`. Capability denial
 * is final (H-9): when the accessor exists but returns `undefined`, no
 * `process.getBuiltinModule` fallback is ever consulted.
 *
 * @module @neotales/win-cred/vael
 * @internal
 */

import { WinCredError } from "./errors.ts";
import { WINDOWS } from "./types.ts";
import type { CredEntry, CredSecret, CredTarget, SaveSecretOptions } from "./types.ts";
import type { VaultBackend } from "./vault_core.ts";

const MAX_LIST_ENTRIES = 4096;

interface VaelCredModule {
  isAvailable?: () => boolean;
  getSecretSync(target: CredTarget): CredSecret | null;
  saveSecretSync(options: SaveSecretOptions, secret: string | Uint8Array): void;
  removeSecretSync(target: CredTarget): boolean;
  listSecretsSync(service?: string): readonly CredEntry[];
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

let cachedModule: VaelCredModule | undefined;

function vaelModule(): VaelCredModule {
  if (cachedModule !== undefined) return cachedModule;
  const getter = getVaelGetter();
  if (getter === undefined) {
    throw new WinCredError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "vael:win32/cred requires the VaelJS runtime (Vael.getBuiltInModule is unavailable).",
    );
  }
  const mod = getter("vael:win32/cred") as VaelCredModule | undefined;
  if (mod && typeof mod.getSecretSync === "function") {
    cachedModule = mod;
    return mod;
  }
  throw new WinCredError(
    "VAEL_UNSUPPORTED_RUNTIME",
    "vael:win32/cred was denied by the VaelJS capability accessor.",
  );
}

function wrapVaelError(error: unknown): WinCredError {
  if (error instanceof WinCredError) return error;
  const code = (error as { code?: unknown })?.code;
  if (code === "VAEL_UNSUPPORTED_PLATFORM") return new WinCredError(WINDOWS ? "VAEL_WIN32_SYSTEM" : "VAEL_UNSUPPORTED_PLATFORM", "Windows Credential Manager is unavailable in this runtime.");
  const message = error instanceof Error ? error.message : String(error);
  return new WinCredError(typeof code === "string" ? code : "VAEL_WIN32_SYSTEM", message, {
    cause: error,
  });
}

function vaelBackend(mod: VaelCredModule): VaultBackend {
  return {
    read(target) {
      let result: CredSecret | null;
      try {
        result = mod.getSecretSync({
          targetName: target.targetName,
          service: target.service,
          account: target.account,
        });
      } catch (error) {
        throw wrapVaelError(error);
      }
      return result === null ? null : { ...result, secret: result.secret.slice() };
    },
    write(options, secret) {
      try {
        mod.saveSecretSync(
        {
          targetName: options.targetName,
          service: options.service,
          account: options.account,
          userName: options.userName,
          comment: options.comment,
          persistence: options.persistence,
        },
          secret,
        );
      } catch (error) {
        throw wrapVaelError(error);
      }
    },
    remove(target) {
      try {
        return mod.removeSecretSync({
          targetName: target.targetName,
          service: target.service,
          account: target.account,
        });
      } catch (error) {
        throw wrapVaelError(error);
      }
    },
    list(service) {
      let entries: readonly CredEntry[];
      try {
        entries = mod.listSecretsSync(service);
      } catch (error) {
        throw wrapVaelError(error);
      }
      if (entries.length > MAX_LIST_ENTRIES) {
        throw new WinCredError(
          "VAEL_WIN32_LIMIT_EXCEEDED",
          `Credential listing exceeds ${MAX_LIST_ENTRIES} entries.`,
        );
      }
      return [...entries].map((e) => ({
        targetName: e.targetName,
        service: e.service ?? null,
        account: e.account ?? null,
        userName: e.userName ?? null,
        comment: e.comment ?? null,
        persistence: e.persistence,
        lastWrittenUnixMs: e.lastWrittenUnixMs ?? null,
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
