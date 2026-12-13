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
import type { WinCredentials } from "./types.js";
/**
 * Loads `tjs:ffi` and constructs the txiki backend exactly once.
 *
 * Zero top-level await: this module is inert until this async loader runs.
 */
export declare function loadTxikiBackendAsync(): Promise<WinCredentials>;
/** Eagerly opens `advapi32.dll` and `kernel32.dll` through `tjs:ffi`. */
export declare function open(): void;
/** Reports whether the backend currently holds opened native libraries. */
export declare function isOpened(): boolean;
/** Unloads `advapi32.dll` and `kernel32.dll` so a later {@link open} starts from a clean state. */
export declare function close(): void;
/**
 * The txiki.js implementation of the {@link WinCredentials} contract, backed
 * by `advapi32.dll`. Load it with {@link loadTxikiBackendAsync} first.
 */
export declare const backend: WinCredentials;
