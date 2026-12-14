/**
 * Keeps JavaScript buffer owners alive across a synchronous native call.
 *
 * FFI backends pass pointers into `Uint8Array` storage. The array itself must
 * remain strongly reachable until the native function returns, even when the
 * pointer was stored in another buffer. `retainAlive` reads every owner after
 * the call and never stores them: no reference survives the function, so no
 * buffer (least of all secret bytes) is pinned on the heap.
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
/**
 * Overwrites a secret buffer with zeroes.
 *
 * Use in a `finally` block after the native call so a plaintext copy created
 * only for the call cannot outlive it.
 *
 * @param secret The buffer holding secret bytes.
 */
export declare function wipeSecret(secret: Uint8Array): void;
