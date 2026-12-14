/**
 * Detects whether the current process is running with elevated privileges.
 *
 * Zero top-level await: importing this module never loads FFI, opens native
 * libraries, or stalls on any runtime. Backends resolve lazily on first call
 * through synchronous host primitives (`Vael.getBuiltInModule`,
 * `process.getBuiltinModule`, `Deno.dlopen`). txiki.js `tjs:ffi` is
 * async-only, so use {@linkcode isElevatedAsync} there.
 *
 * Bind-once dispatch: the active evaluator function is resolved and cached
 * on first use, so repeated uncached calls do not re-run the
 * `windows()`/`vaelGetter()`/`unixUid()` detection chains. The boolean
 * verdict itself is never cached unless `{ cache: true }` is passed.
 *
 * @module @neotales/is-elevated
 */
import "./_dnt.polyfills.js";
import { type IsElevatedOptions } from "./core.js";
export { ElevationError } from "./errors.js";
export type { IsElevatedOptions } from "./core.js";
/**
 * Reports whether elevation detection is available in the current runtime.
 *
 * Probing is lazy: nothing loads at import time. On Windows the probe opens the native backend once and caches only the availability verdict.
 *
 * @returns `true` when {@linkcode isElevated} can evaluate the current process.
 * @example
 * ```ts
 * import { isAvailable } from "@neotales/is-elevated";
 *
 * if (isAvailable()) {
 *   console.log("Elevation detection is available.");
 * }
 * ```
 */
export declare const isAvailable: () => boolean;
/**
 * Reports whether elevation detection is available in the current runtime.
 *
 * @deprecated Use {@linkcode isAvailable}.
 *
 * @returns `true` when elevation detection is available.
 * @example
 * ```ts
 * import { isElevatedAvailable } from "@neotales/is-elevated";
 *
 * console.log(isElevatedAvailable());
 * ```
 */
export declare const isElevatedAvailable: () => boolean;
/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param options Either `{ cache }` or the legacy positional boolean (`isElevated(false)`). Caching defaults to `false` so privilege changes are never masked.
 * @returns Whether the process has elevated privileges.
 * @throws {TypeError} When `options` is neither a boolean nor an options object.
 * @throws {ElevationError} With `.code` `"VAEL_UNSUPPORTED_PLATFORM"`, `"VAEL_UNSUPPORTED_RUNTIME"`, or `"VAEL_WIN32_SYSTEM"` when elevation cannot be determined.
 * @example
 * ```ts
 * import { isElevated } from "@neotales/is-elevated";
 *
 * if (isElevated()) {
 *   console.log("The process is elevated.");
 * }
 * ```
 */
export declare const isElevated: (options?: boolean | IsElevatedOptions) => boolean;
/**
 * Asynchronously reports whether the current process is elevated.
 *
 * Identical to {@linkcode isElevated} except under txiki.js, where `tjs:ffi` can only be loaded asynchronously.
 *
 * @param options Either `{ cache }` or the legacy positional boolean.
 * @returns Promise resolving to whether the process is elevated.
 * @throws {TypeError} When `options` is neither a boolean nor an options object.
 * @throws {ElevationError} With `.code` `"VAEL_UNSUPPORTED_PLATFORM"`, `"VAEL_UNSUPPORTED_RUNTIME"`, or `"VAEL_WIN32_SYSTEM"` when elevation cannot be determined.
 * @example
 * ```ts
 * import { isElevatedAsync } from "@neotales/is-elevated";
 *
 * if (await isElevatedAsync()) {
 *   console.log("The process is elevated.");
 * }
 * ```
 */
export declare const isElevatedAsync: (options?: boolean | IsElevatedOptions) => Promise<boolean>;
