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
import type { LibsecretBindings } from "./types.js";
/**
 * Loads `tjs:ffi` and constructs the txiki backend exactly once.
 *
 * Zero top-level await: this module is inert until this async loader runs.
 */
export declare function loadTxikiBackendAsync(): Promise<LibsecretBindings>;
/** Eagerly opens libsecret, GLib, GObject, and GIO when present. */
export declare function open(): void;
/** Reports whether the required native libraries are currently open. */
export declare function isOpened(): boolean;
/** Unloads the libraries so a later {@link open} starts from a clean state. */
export declare function close(): void;
/**
 * The txiki.js implementation of the {@link LibsecretBindings} contract.
 * Load it with {@link loadTxikiBackendAsync} first.
 */
export declare const backend: LibsecretBindings;
