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
import type { DarwinKeychainBackend } from "./types.js";
/**
 * Loads `tjs:ffi` and constructs the txiki backend exactly once.
 *
 * Zero top-level await: this module is inert until this async loader runs.
 */
export declare function loadTxikiBackendAsync(): Promise<DarwinKeychainBackend>;
/** Eagerly opens Security.framework and CoreFoundation through `tjs:ffi`. */
export declare function open(): void;
/** Reports whether the backend currently holds opened frameworks. */
export declare function isOpened(): boolean;
/** Unloads both frameworks so a later {@link open} starts from a clean state. */
export declare function close(): void;
/**
 * The txiki.js implementation of the {@link DarwinKeychainBackend} contract,
 * backed by Security.framework. Load it with {@link loadTxikiBackendAsync}.
 */
export declare const backend: DarwinKeychainBackend;
