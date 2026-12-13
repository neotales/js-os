/**
 * Detects whether the current process is running with elevated privileges.
 *
 * Zero top-level await: importing this module never loads FFI, opens native
 * libraries, or stalls on any runtime. Backends resolve lazily on first call
 * through synchronous host primitives (`Vael.getBuiltInModule`,
 * `process.getBuiltinModule`, `Deno.dlopen`). txiki.js `tjs:ffi` is
 * async-only, so use {@linkcode isElevatedAsync} there.
 *
 * @module @neotales/is-elevated
 */
import "./_dnt.polyfills.js";
export { ElevationError } from "./errors.js";
/**
 * Options for {@linkcode isElevated} and {@linkcode isElevatedAsync}.
 *
 * @example
 * ```ts
 * import { isElevated } from "@neotales/is-elevated";
 *
 * console.log(isElevated({ cache: false }));
 * ```
 */
export interface IsElevatedOptions {
    /**
     * Reuse the result from the first evaluation instead of re-checking.
     * Defaults to `false` so privilege changes (`seteuid`/`setuid`) are never
     * hidden behind a stale cached result.
     */
    cache?: boolean;
}
/**
 * Returns whether elevation detection is available in the current runtime.
 *
 * Probing is lazy: nothing loads at import time. On Windows the probe opens
 * the native backend once and caches only the availability verdict.
 *
 * @returns `true` when {@linkcode isElevated} can evaluate the current process.
 */
export declare function isAvailable(): boolean;
/** @deprecated Use {@linkcode isAvailable}. */
export declare function isElevatedAvailable(): boolean;
/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param options Either `{ cache }` or the legacy positional boolean
 *   (`isElevated(false)`). Caching defaults to `false` so privilege changes
 *   are never masked by a stale result.
 * @returns Whether the process has elevated privileges.
 * @throws {ElevationError} With `.code` `"VAEL_UNSUPPORTED_PLATFORM"`,
 *   `"VAEL_UNSUPPORTED_RUNTIME"`, or `"VAEL_WIN32_SYSTEM"` when elevation
 *   cannot be determined (including txiki.js Windows, where
 *   {@linkcode isElevatedAsync} must be used instead).
 * @example
 * import { isElevated } from "@neotales/is-elevated";
 *
 * if (isElevated()) {
 *   console.log("The process is elevated.");
 * }
 */
export declare function isElevated(options?: boolean | IsElevatedOptions): boolean;
/**
 * Asynchronously reports whether the current process is elevated.
 *
 * Identical to {@linkcode isElevated} except under txiki.js, where `tjs:ffi`
 * can only be loaded asynchronously.
 *
 * @param options See {@linkcode isElevated}.
 * @returns Promise resolving to whether the process is elevated.
 */
export declare function isElevatedAsync(options?: boolean | IsElevatedOptions): Promise<boolean>;
