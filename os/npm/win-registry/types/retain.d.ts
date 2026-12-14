/**
 * Keeps JavaScript buffer owners alive across a synchronous native call.
 *
 * FFI backends pass pointers into `Uint8Array` storage. The array must stay
 * strongly reachable until the native function returns, even when only the
 * raw pointer (or a runtime-managed view) was forwarded. `retainAlive` reads
 * every owner after the call and never stores them: no reference survives the
 * function, so nothing (least of all secret bytes) is pinned on the heap.
 *
 * @module
 * @internal
 */
/**
 * Observably touches every owner after a native call has returned.
 *
 * Reads each `Uint8Array` owner's length and its first and last byte into a
 * local accumulator, so an optimizing engine cannot drop the post-call reads
 * and collect a buffer whose pointer the call already used. The accumulator is
 * local; no module-level reference is created, so nothing survives the call.
 *
 * @param owners Buffers whose storage the native call read.
 */
export declare function retainAlive(owners: readonly unknown[]): void;
/**
 * Runs a native call while retaining every owner for the call's duration.
 *
 * The owners are read in `finally` after `fn` returns, which keeps them
 * strongly reachable across the native call without storing them anywhere.
 *
 * @param owners Buffers whose storage the native call reads.
 * @param fn Native call.
 * @returns The native call result.
 */
export declare function retaining<T>(owners: readonly unknown[], fn: () => T): T;
