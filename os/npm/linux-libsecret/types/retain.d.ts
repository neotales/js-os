/**
 * Keeps JavaScript buffer owners alive across a synchronous native call.
 *
 * FFI backends pass pointers into `Uint8Array` storage. The array must stay
 * strongly reachable until the native function returns, even when only the
 * raw pointer was forwarded. `retainAlive` performs a post-call read of the
 * owners (assigning them to a module sink and summing their lengths), which
 * optimizing engines cannot dead-code-eliminate.
 *
 * @module
 * @internal
 */
/**
 * Observably touches every owner after a native call.
 *
 * @param owners Buffers whose storage the native call read.
 */
export declare function retainAlive(owners: readonly unknown[]): void;
/**
 * Runs a native call while retaining every owner.
 *
 * @param owners Buffers whose storage the native call reads.
 * @param fn Native call.
 * @returns The native call result.
 */
export declare function retaining<T>(owners: readonly unknown[], fn: () => T): T;
