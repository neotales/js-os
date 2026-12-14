/**
 * txiki.js FFI backend for Linux libsecret.
 *
 * Loads libsecret, GLib, and GObject through `tjs:ffi`, with GIO loaded when
 * available. The specifier is imported through a variable so bundlers and
 * other runtimes never resolve it statically.
 *
 * @module
 * @internal
 */

import { createTxikiBackend, type TxikiFfiModule } from "./txiki_bindings.ts";
import type { LibsecretBindings } from "./types.ts";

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
      typeof ffi.read?.ptr !== "function" ||
      typeof ffi.types?.pointer?.size !== "number" ||
      typeof ffi.types?.size?.size !== "number"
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

type Impl = ReturnType<typeof createTxikiBackend>;
let impl: Impl | undefined;
let loading: Promise<Impl> | undefined;

/**
 * Loads `tjs:ffi` and constructs the txiki backend exactly once.
 *
 * Zero top-level await: this module is inert until this async loader runs.
 */
export async function loadTxikiBackendAsync(): Promise<LibsecretBindings> {
  loading ??= loadTxikiFfi().then((ffi) => {
    impl = createTxikiBackend(ffi);
    return impl;
  });
  return (await loading).backend;
}

function requireImpl(): Impl {
  if (impl === undefined) {
    throw new Error("txiki libsecret backend is not loaded; await loadTxikiBackendAsync() first.");
  }
  return impl;
}

/** Eagerly opens libsecret, GLib, GObject, and GIO when present. */
export function open(): void {
  requireImpl().open();
}

/** Reports whether the required native libraries are currently open. */
export function isOpened(): boolean {
  return impl?.isOpened() ?? false;
}

/** Unloads the libraries so a later {@link open} starts from a clean state. */
export function close(): void {
  impl?.close();
}

/**
 * The txiki.js implementation of the {@link LibsecretBindings} contract.
 * Load it with {@link loadTxikiBackendAsync} first.
 */
export const backend: LibsecretBindings = {
  get runtime() {
    return requireImpl().backend.runtime;
  },
  secretSchemaNew(...args) {
    return requireImpl().backend.secretSchemaNew(...args);
  },
  secretPasswordLookupSync(...args) {
    return requireImpl().backend.secretPasswordLookupSync(...args);
  },
  secretPasswordStoreSync(...args) {
    return requireImpl().backend.secretPasswordStoreSync(...args);
  },
  secretPasswordClearSync(...args) {
    return requireImpl().backend.secretPasswordClearSync(...args);
  },
  secretPasswordFree(...args) {
    requireImpl().backend.secretPasswordFree(...args);
  },
  listSecretRecords(service) {
    const resolved = requireImpl().backend;
    if (resolved.listSecretRecords === undefined) throw new Error("Linux keyring enumeration is unavailable in this runtime.");
    return resolved.listSecretRecords(service);
  },
  get gio() {
    return requireImpl().backend.gio;
  },
};
