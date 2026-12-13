/**
 * Windows elevation through koffi, used when node:ffi is not available.
 *
 * koffi is loaded lazily on first use through
 * `process.getBuiltinModule("node:module")` (no static `node:*` import, so
 * importing this module in a browser or bundler never fails).
 *
 * @module @neotales/is-elevated/ffi_koffi
 * @internal
 */
/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param cache - Whether to reuse the result from the first evaluation.
 * @returns Whether the process has elevated privileges.
 */
export declare function evalIsProcessElevated(cache?: boolean): boolean;
