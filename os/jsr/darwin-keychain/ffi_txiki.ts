/**
 * txiki.js FFI backend for macOS Keychain.
 *
 * Loads Security.framework and CoreFoundation through `tjs:ffi`. The specifier
 * is imported through a variable so bundlers and other runtimes never resolve
 * it statically. The libraries also load lazily on the first backend call.
 *
 * @module
 * @internal
 */

import {
  createTxikiKeychainBackend,
  type TxikiFfiModule,
} from "./txiki_bindings.ts";
import type { DarwinKeychainBackend } from "./types.ts";

/**
 * Imports `tjs:ffi` through a variable specifier so the module is never
 * statically resolved by runtimes that lack txiki.js support.
 *
 * @returns The subset of the `tjs:ffi` API used by this backend.
 * @throws {Error} If `tjs:ffi` cannot be loaded or does not expose the expected API.
 */
async function loadTxikiFfi(): Promise<TxikiFfiModule> {
  const specifier = "tjs:ffi";
  try {
    const ffi = await import(/* @vite-ignore */ specifier);
    if (
      typeof ffi.dlopen !== "function" ||
      typeof ffi.createPointer !== "function" ||
      typeof ffi.bufferToPointer !== "function" ||
      typeof ffi.read?.ptr !== "function"
    ) {
      throw new TypeError("module does not expose dlopen/createPointer/bufferToPointer/read");
    }
    return ffi as TxikiFfiModule;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Failed to load "${specifier}", which is only available inside the txiki.js runtime: ${reason}`,
      { cause: error },
    );
  }
}

type Impl = ReturnType<typeof createTxikiKeychainBackend>;
let impl: Impl | undefined;
let loading: Promise<Impl> | undefined;

/**
 * Loads `tjs:ffi` and constructs the txiki backend exactly once.
 *
 * Zero top-level await: this module is inert until this async loader runs.
 */
export async function loadTxikiBackendAsync(): Promise<DarwinKeychainBackend> {
  loading ??= loadTxikiFfi().then((ffi) => {
    impl = createTxikiKeychainBackend(ffi);
    return impl;
  });
  return (await loading).backend;
}

function requireImpl(): Impl {
  if (impl === undefined) {
    throw new Error("txiki Keychain backend is not loaded; await loadTxikiBackendAsync() first.");
  }
  return impl;
}

/** Eagerly opens Security.framework and CoreFoundation through `tjs:ffi`. */
export function open(): void {
  requireImpl().open();
}

/** Reports whether the backend currently holds opened frameworks. */
export function isOpened(): boolean {
  return impl?.isOpened() ?? false;
}

/** Unloads both frameworks so a later {@link open} starts from a clean state. */
export function close(): void {
  impl?.close();
}

/**
 * The txiki.js implementation of the {@link DarwinKeychainBackend} contract,
 * backed by Security.framework. Load it with {@link loadTxikiBackendAsync}.
 */
export const backend: DarwinKeychainBackend = {
  getSecretBytes(service, account) {
    return requireImpl().backend.getSecretBytes(service, account);
  },
  saveSecretBytes(service, account, secret, options) {
    requireImpl().backend.saveSecretBytes(service, account, secret, options);
  },
  removeSecret(service, account) {
    return requireImpl().backend.removeSecret(service, account);
  },
  listSecrets(service) {
    const resolved = requireImpl().backend;
    if (resolved.listSecrets === undefined) throw new Error("Keychain enumeration is unavailable in this runtime.");
    return resolved.listSecrets(service);
  },
};
