/**
 * txiki.js FFI backend for Windows Credential Manager.
 *
 * Loads `advapi32.dll` through `tjs:ffi`. The specifier is imported through a
 * variable so bundlers and other runtimes never resolve it statically. The
 * library also loads lazily on the first backend call when {@link open} was
 * never used.
 *
 * @module
 * @internal
 */

import { createTxikiBackend, type TxikiFfiModule } from "./txiki_bindings.ts";
import type { WinCredentials } from "./types.ts";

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
      typeof ffi.read?.u32 !== "function"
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
export async function loadTxikiBackendAsync(): Promise<WinCredentials> {
  loading ??= loadTxikiFfi().then((ffi) => {
    impl = createTxikiBackend(ffi);
    return impl;
  });
  return (await loading).backend;
}

function requireImpl(): Impl {
  if (impl === undefined) {
    throw new Error("txiki Credential Manager backend is not loaded; await loadTxikiBackendAsync() first.");
  }
  return impl;
}

/** Eagerly opens `advapi32.dll` and `kernel32.dll` through `tjs:ffi`. */
export function open(): void {
  requireImpl().open();
}

/** Reports whether the backend currently holds opened native libraries. */
export function isOpened(): boolean {
  return impl?.isOpened() ?? false;
}

/** Unloads `advapi32.dll` and `kernel32.dll` so a later {@link open} starts from a clean state. */
export function close(): void {
  impl?.close();
}

/**
 * The txiki.js implementation of the {@link WinCredentials} contract, backed
 * by `advapi32.dll`. Load it with {@link loadTxikiBackendAsync} first.
 */
export const backend: WinCredentials = {
  write(credential, flags) {
    requireImpl().backend.write(credential, flags);
  },
  read(targetName, type) {
    return requireImpl().backend.read(targetName, type);
  },
  delete(targetName, type) {
    return requireImpl().backend.delete(targetName, type);
  },
  enumerate(filter, flags) {
    return requireImpl().backend.enumerate(filter, flags);
  },
};
