/**
 * Elevation detection pre-bound to the Node.js (`node:ffi` with `koffi` fallback on Windows, `process.geteuid`/`getuid` on Unix) backend.
 *
 * Imports only the pure core and the Node.js backends; no other runtime's FFI glue is loaded.
 *
 * @module @neotales/is-elevated/node
 */
import "./_dnt.polyfills.js";
import type { ElevationApi } from "./core.js";
/** Reports whether elevation detection is available via this backend. */
export declare const isAvailable: ElevationApi["isAvailable"];
/** @deprecated Use {@linkcode isAvailable}. */
export declare const isElevatedAvailable: ElevationApi["isElevatedAvailable"];
/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param options Either `{ cache }` or the legacy positional boolean.
 * @returns Whether the process has elevated privileges.
 */
export declare const isElevated: ElevationApi["isElevated"];
/**
 * Asynchronously reports whether the current process is elevated.
 *
 * @param options See {@linkcode isElevated}.
 * @returns Promise resolving to whether the process is elevated.
 */
export declare const isElevatedAsync: ElevationApi["isElevatedAsync"];
export { ElevationError } from "./errors.js";
export type { IsElevatedOptions } from "./core.js";
