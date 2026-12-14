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
export function retainAlive(owners) {
    let total = 0;
    for (const owner of owners) {
        if (owner instanceof Uint8Array) {
            total += owner.byteLength;
            if (owner.byteLength > 0)
                total += owner[0] + owner[owner.byteLength - 1];
        }
        else if (Array.isArray(owner)) {
            total += owner.length;
        }
    }
    if (total < 0)
        throw new Error("unreachable");
}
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
export function retaining(owners, fn) {
    try {
        return fn();
    }
    finally {
        retainAlive(owners);
    }
}
/**
 * Overwrites a secret buffer with zeroes.
 *
 * Use in a `finally` block after the native call so a plaintext copy created
 * only for the call cannot outlive it.
 *
 * @param secret The buffer holding secret bytes.
 */
export function wipeSecret(secret) {
    secret.fill(0);
}
