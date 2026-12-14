/**
 * Elevation detection pre-bound to the guarded `vael:os/user` backend.
 *
 * Capability denial is final (H-9): `process.getBuiltinModule` is never consulted.
 *
 * @module @neotales/is-elevated/vael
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
