/**
 * Elevation detection pre-bound to the guarded `vael:os/user` native module.
 *
 * @module @neotales/is-elevated/vael
 */
import "./_dnt.polyfills.js";
export { ElevationError } from "./errors.js";
export type { IsElevatedOptions } from "./mod.js";
/** Reports whether `vael:os/user` elevation detection is available. */
export declare function isAvailable(): boolean;
/** Reports whether the current process is elevated, via `vael:os/user` only. */
export declare function isElevated(): boolean;
/** Asynchronously reports elevation (identical under the Vael backend). */
export declare function isElevatedAsync(): Promise<boolean>;
