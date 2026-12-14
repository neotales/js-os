/**
 * Native macOS Keychain API. Internal: not a public entrypoint.
 *
 * @module
 * @internal
 */

import type {
  DarwinKeychainBackend,
  GenericPassword,
  KeychainHandle,
  KeychainRuntime,
  SecretRecord,
} from "./types.ts";
import { DARWIN, KeychainHandle as KeychainHandleValue } from "./types.ts";
import { backend as bunBackend } from "./ffi_bun.ts";
import { backend as denoBackend, Keychain as denoKeychain } from "./ffi_deno.ts";
import { backend as nodeBackend } from "./ffi_node.ts";
import { KeychainError } from "./errors.ts";

export { KeychainError } from "./errors.ts";

let unavailableReason = DARWIN
  ? "macOS Keychain backend is unavailable in this runtime."
  : "macOS Keychain is only available on macOS.";

function unavailable(): never {
  throw new KeychainError(
    DARWIN ? "VAEL_DARWIN_SYSTEM" : "VAEL_UNSUPPORTED_PLATFORM",
    unavailableReason,
  );
}

const unavailableBackend: DarwinKeychainBackend = {
  getSecretBytes(): Uint8Array | null {
    return unavailable();
  },
  saveSecretBytes(): void {
    unavailable();
  },
  removeSecret(): boolean {
    return unavailable();
  },
  listSecrets(): SecretRecord[] {
    return unavailable();
  },
};

let backend: DarwinKeychainBackend = unavailableBackend;
let runtime: KeychainRuntime = "node";
let backendLoaded = false;
let backendPromise: Promise<DarwinKeychainBackend> | undefined;

function vaelGetter(): ((specifier: string) => unknown) | undefined {
  const vael = (globalThis as { Vael?: { getBuiltInModule?: (s: string) => unknown } }).Vael;
  return typeof vael?.getBuiltInModule === "function"
    ? (specifier) => vael.getBuiltInModule!(specifier)
    : undefined;
}

function hasNodeFfiHost(): boolean {
  // Same guard as linux-libsecret: under VaelJS or workerd the node:module
  // shim is not a usable createRequire, and FFI selection must not probe it.
  if (vaelGetter() !== undefined) return false;
  if (typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair === "function") return false;
  const proc = (globalThis as {
    process?: { getBuiltinModule?: (name: string) => { createRequire?: unknown } | undefined };
  }).process;
  if (typeof proc?.getBuiltinModule !== "function") return false;
  try {
    return typeof proc.getBuiltinModule("node:module")?.createRequire === "function";
  } catch {
    return false;
  }
}

interface DarwinKeychainApi {
  getSecretBytes(service: string, account: string): Uint8Array | null;
  saveSecretBytes(service: string, account: string, secret: Uint8Array): void;
  removeSecret(service: string, account: string): boolean;
  listSecrets(service?: string): SecretRecord[];
}
type KeychainApi = {
  SecKeychainFindGenericPassword(service: string, account: string): GenericPassword | null;
  SecKeychainAddGenericPassword(
    service: string,
    account: string,
    secret: Uint8Array,
  ): KeychainHandle;
  SecKeychainItemModifyAttributesAndData(item: KeychainHandle, secret: Uint8Array): void;
  SecKeychainItemDelete(item: KeychainHandle): void;
  SecKeychainSearchCreateFromAttributes(service: string): KeychainHandle;
  SecKeychainSearchCopyNext(search: KeychainHandle): KeychainHandle | null;
  SecKeychainItemCopyAttributesAndData(item: KeychainHandle, service: string): SecretRecord | null;
  CFRelease(handle: KeychainHandle): void;
};
const unavailableKeychain: KeychainApi = {
  SecKeychainFindGenericPassword(): GenericPassword | null {
    return unavailable();
  },
  SecKeychainAddGenericPassword(): KeychainHandle {
    return unavailable();
  },
  SecKeychainItemModifyAttributesAndData(): void {
    unavailable();
  },
  SecKeychainItemDelete(): void {
    unavailable();
  },
  SecKeychainSearchCreateFromAttributes(): KeychainHandle {
    return unavailable();
  },
  SecKeychainSearchCopyNext(): KeychainHandle | null {
    return unavailable();
  },
  SecKeychainItemCopyAttributesAndData(): SecretRecord | null {
    return unavailable();
  },
  CFRelease(): void {
    unavailable();
  },
};
type ItemPointer = { service: string; account: string };
type SearchPointer = { records: SecretRecord[]; index: number };

function itemPointer(handle: KeychainHandle): ItemPointer {
  if (handle.runtime !== runtime)
    throw new TypeError("Keychain handle belongs to a different runtime.");
  const pointer = handle.valueOf();
  if (!pointer || typeof pointer !== "object" || !("service" in pointer) || !("account" in pointer))
    throw new TypeError("Invalid Keychain item handle.");
  return pointer as ItemPointer;
}

function searchPointer(handle: KeychainHandle): SearchPointer {
  if (handle.runtime !== runtime)
    throw new TypeError("Keychain handle belongs to a different runtime.");
  const pointer = handle.valueOf();
  if (!pointer || typeof pointer !== "object" || !("records" in pointer) || !("index" in pointer))
    throw new TypeError("Invalid Keychain search handle.");
  return pointer as SearchPointer;
}

const portableKeychain: KeychainApi = {
  SecKeychainFindGenericPassword(service, account): GenericPassword | null {
    const secret = getDarwinBackendSync().getSecretBytes(service, account);
    return secret === null
      ? null
      : { item: new KeychainHandleValue(runtime, { service, account }), secret };
  },
  SecKeychainAddGenericPassword(service, account, secret): KeychainHandle {
    getDarwinBackendSync().saveSecretBytes(service, account, secret);
    return new KeychainHandleValue(runtime, { service, account });
  },
  SecKeychainItemModifyAttributesAndData(item, secret): void {
    const pointer = itemPointer(item);
    getDarwinBackendSync().saveSecretBytes(pointer.service, pointer.account, secret);
  },
  SecKeychainItemDelete(item): void {
    const pointer = itemPointer(item);
    if (!getDarwinBackendSync().removeSecret(pointer.service, pointer.account))
      throw new Error("SecKeychainItemDelete could not find the item.");
  },
  SecKeychainSearchCreateFromAttributes(service): KeychainHandle {
    const resolved = getDarwinBackendSync();
    if (resolved.listSecrets === undefined)
      throw new Error("Keychain enumeration is unavailable in this runtime.");
    return new KeychainHandleValue(runtime, { records: resolved.listSecrets(service), index: 0 });
  },
  SecKeychainSearchCopyNext(search): KeychainHandle | null {
    const pointer = searchPointer(search);
    const record = pointer.records[pointer.index++];
    return record === undefined
      ? null
      : new KeychainHandleValue(runtime, { service: record.service, account: record.account });
  },
  SecKeychainItemCopyAttributesAndData(item, service): SecretRecord | null {
    const pointer = itemPointer(item);
    if (pointer.service !== service)
      throw new RangeError("Item handle does not belong to the requested service.");
    const secret = getDarwinBackendSync().getSecretBytes(service, pointer.account);
    return secret === null ? null : { service, account: pointer.account, secret };
  },
  CFRelease(handle): void {
    if (handle.runtime !== runtime)
      throw new TypeError("Keychain handle belongs to a different runtime.");
  },
};

/**
 * Security.framework-style operations using opaque handles.
 *
 * Backend selection is lazy (first call); under Deno the native handle API is
 * used, elsewhere a portable adapter over the byte backend.
 */
export const Keychain: KeychainApi = new Proxy({} as KeychainApi, {
  get(_target, prop) {
    const resolved = currentKeychainApi();
    const value = (resolved as unknown as Record<string | symbol, unknown>)[prop];
    return typeof value === "function" ? value.bind(resolved) : value;
  },
});
let denoKeychainActive = false;
function currentKeychainApi(): KeychainApi {
  getDarwinBackendSync();
  return denoKeychainActive ? denoKeychain : portableKeychain;
}

/**
 * Loads (once) and returns the synchronous macOS Keychain backend.
 *
 * @throws {KeychainError} When no synchronous backend is available (including
 *   txiki.js, which is async-only, and VaelJS, where the vault uses the
 *   guarded `vael:darwin/keychain` module instead).
 * @internal
 */
export function getDarwinBackendSync(): DarwinKeychainBackend {
  if (backendLoaded) return backend;
  if (vaelGetter() !== undefined) {
    throw new KeychainError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "Under VaelJS use the guarded vael:darwin/keychain module (vault layer); FFI backends are not loaded and process.getBuiltinModule is never consulted.",
    );
  }
  if (!DARWIN) unavailable();
  try {
    if ("Deno" in globalThis) {
      backend = denoBackend;
      runtime = "deno";
      denoKeychainActive = true;
    } else if ("Bun" in globalThis) {
      backend = bunBackend;
      runtime = "bun";
    } else if ("tjs" in globalThis) {
      throw new KeychainError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "txiki.js FFI is async-only: use the async vault API instead of the *Sync methods.",
      );
    } else if (hasNodeFfiHost()) {
      backend = nodeBackend;
      runtime = "node";
    } else {
      throw new KeychainError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "No Keychain FFI backend for this runtime. Use Deno with --allow-ffi, Bun, or Node.js >= 26 with --experimental-ffi.",
      );
    }
    backendLoaded = true;
    return backend;
  } catch (error) {
    if (error instanceof KeychainError) throw error;
    unavailableReason = error instanceof Error ? error.message : String(error);
    throw new KeychainError("VAEL_DARWIN_SYSTEM", unavailableReason, { cause: error });
  }
}

/**
 * Loads (once) and returns the macOS Keychain backend, importing the txiki.js
 * backend dynamically under txiki.js.
 *
 * @internal
 */
export async function getDarwinBackendAsync(): Promise<DarwinKeychainBackend> {
  if (backendLoaded) return backend;
  backendPromise ??= (async () => {
    if ("tjs" in globalThis && vaelGetter() === undefined && DARWIN) {
      const ffi = await import("./ffi_txiki.ts");
      await ffi.loadTxikiBackendAsync();
      ffi.open();
      backend = ffi.backend;
      runtime = "tjs";
      backendLoaded = true;
      return backend;
    }
    return getDarwinBackendSync();
  })();
  try {
    return await backendPromise;
  } catch (error) {
    backendPromise = undefined;
    throw error;
  }
}

/**
 * Reports whether the native Keychain backend loaded successfully.
 *
 * Probing is lazy: it loads the backend once and performs one read-only
 * lookup of a probe item, so missing FFI permission reports `false`.
 */
export function isDarwinKeychainAvailable(): boolean {
  try {
    const resolved = getDarwinBackendSync();
    resolved.getSecretBytes("__neotales_probe__", "__neotales_probe__");
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the reason the Keychain backend could not load.
 *
 * @returns An error carrying the load or platform reason.
 */
export function darwinKeychainUnavailableError(): KeychainError {
  return new KeychainError(
    DARWIN ? "VAEL_DARWIN_SYSTEM" : "VAEL_UNSUPPORTED_PLATFORM",
    unavailableReason,
  );
}

/**
 * Byte-oriented native generic-password operations.
 */
export const DarwinKeychain: DarwinKeychainApi = {
  getSecretBytes(service: string, account: string): Uint8Array | null {
    return getDarwinBackendSync().getSecretBytes(service, account);
  },
  saveSecretBytes(service: string, account: string, secret: Uint8Array): void {
    getDarwinBackendSync().saveSecretBytes(service, account, secret);
  },
  removeSecret(service: string, account: string): boolean {
    return getDarwinBackendSync().removeSecret(service, account);
  },
  listSecrets(service?: string): SecretRecord[] {
    const resolved = getDarwinBackendSync();
    if (resolved.listSecrets === undefined)
      throw new Error("Keychain enumeration is unavailable in this runtime.");
    return resolved.listSecrets(service ?? "");
  },
};

export {
  DARWIN,
  type DarwinKeychainBackend,
  type GenericPassword,
  KeychainHandle,
  type KeychainRuntime,
  type SecretRecord,
} from "./types.ts";
