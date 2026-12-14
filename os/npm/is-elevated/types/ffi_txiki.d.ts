/**
 * Windows elevation through txiki.js `tjs:ffi`.
 *
 * This module is only imported (dynamically, from an async call) under
 * txiki.js; its top-level loader runs at that point, never at package import
 * time in other runtimes.
 *
 * @module
 * @internal
 */
interface TxikiLibrary {
    symbols: Record<string, (...args: unknown[]) => unknown>;
    close(): void;
}
interface TxikiFfi {
    dlopen(name: string, symbols: Record<string, {
        args?: string[];
        returns?: string;
    }>): TxikiLibrary;
    createPointer?(value: bigint): unknown;
}
/**
 * Loads `tjs:ffi` exactly once. Zero top-level await: this module is inert
 * until called from an async context.
 */
export declare function loadTxikiFfiAsync(): Promise<TxikiFfi>;
/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param cache - Whether to reuse the result from the first evaluation.
 * @returns Whether the process has elevated privileges.
 */
export declare function evalIsProcessElevated(cache?: boolean): boolean;
export {};
