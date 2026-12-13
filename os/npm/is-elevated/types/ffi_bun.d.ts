/**
 * Implements native Windows elevation detection through Bun FFI.
 *
 * `bun:ffi` is resolved synchronously through `process.getBuiltinModule` on
 * first use, so importing this module never blocks or loads native code.
 *
 * @module @neotales/is-elevated/ffi_bun
 * @internal
 */
/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param cache - Whether to reuse the result from the first evaluation.
 * @returns Whether the process has elevated privileges.
 */
export declare function evalIsProcessElevated(cache?: boolean): boolean;
