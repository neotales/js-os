/**
 * Elevation detection pre-bound to the guarded `vael:os/user` native module.
 *
 * @module @neotales/is-elevated/vael
 */
import "./_dnt.polyfills.js";
import { ElevationError } from "./errors.js";
import { vaelElevationMethod } from "./vael_runtime.js";
export { ElevationError } from "./errors.js";
function vaelGetter() {
    const vael = globalThis.Vael;
    return typeof vael?.getBuiltInModule === "function"
        ? (specifier) => vael.getBuiltInModule(specifier)
        : undefined;
}
function method() {
    const found = vaelElevationMethod(vaelGetter());
    if (found === undefined) {
        throw new ElevationError("VAEL_UNSUPPORTED_RUNTIME", "vael:os/user is unavailable or was denied by the VaelJS capability accessor.");
    }
    return found;
}
/** Reports whether `vael:os/user` elevation detection is available. */
export function isAvailable() {
    return vaelElevationMethod(vaelGetter()) !== undefined;
}
/** Reports whether the current process is elevated, via `vael:os/user` only. */
export function isElevated() {
    return method()();
}
/** Asynchronously reports elevation (identical under the Vael backend). */
export async function isElevatedAsync() {
    return isElevated();
}
