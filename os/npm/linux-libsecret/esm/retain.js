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
let sink = [];
/**
 * Observably touches every owner after a native call.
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
