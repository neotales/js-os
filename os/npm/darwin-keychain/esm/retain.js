/**
 * Keeps JavaScript buffer owners alive across a synchronous native call.
 *
 * FFI backends pass pointers into `Uint8Array` storage. The array itself must
 * remain strongly reachable until the native function returns, even when the
 * pointer was stored in another buffer. Passing the owners through these
 * helpers makes that lifetime explicit: `retainAlive` performs a post-call
 * read of every owner (via a module sink) that optimizing engines cannot
 * dead-code-eliminate.
 *
 * @module
 * @internal
 */
let sink = [];
/**
 * Observably touches every owner after a native call has returned.
 *
 * @param owners Buffers whose storage the native call read.
 */
export function retainAlive(owners) {
    sink = owners;
    let total = 0;
    for (const owner of sink) {
        if (owner instanceof Uint8Array)
            total += owner.byteLength;
        else if (Array.isArray(owner))
            total += owner.length;
        else if (owner && typeof owner === "object")
            total += 1;
    }
    if (total < 0)
        throw new Error("unreachable");
}
/**
 * Runs a native call while retaining every owner.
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
