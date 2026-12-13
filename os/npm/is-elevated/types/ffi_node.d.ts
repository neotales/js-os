/**
 * Implements native Windows elevation detection through Node.js FFI.
 *
 * `node:ffi` is resolved lazily (no static `node:*` import, so browsers and
 * bundlers never fail resolving this module) and native libraries open on
 * first use only.
 *
 * @module @neotales/is-elevated/ffi_node
 * @internal
 */
/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param cache - Whether to reuse the result from the first evaluation.
 * @returns Whether the process has elevated privileges.
 */
export declare function evalIsProcessElevated(cache?: boolean): boolean;
