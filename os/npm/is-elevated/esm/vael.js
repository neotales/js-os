/**
 * Elevation detection pre-bound to the guarded `vael:os/user` backend.
 *
 * Capability denial is final (H-9): `process.getBuiltinModule` is never consulted.
 *
 * @module @neotales/is-elevated/vael
 */
import "./_dnt.polyfills.js";
import { ElevationError } from "./errors.js";
import { vaelElevationMethod } from "./vael_runtime.js";
import { createElevationApi } from "./core.js";
let cachedGetter;
let getterProbed = false;
function vaelGetter() {
    if (!getterProbed) {
        getterProbed = true;
        const vael = globalThis.Vael;
        cachedGetter = typeof vael?.getBuiltInModule === "function"
            ? (specifier) => vael.getBuiltInModule(specifier)
            : undefined;
    }
    return cachedGetter;
}
let cachedMethod;
let methodProbed = false;
function boundMethod() {
    if (!methodProbed) {
        methodProbed = true;
        cachedMethod = vaelElevationMethod(vaelGetter());
    }
    return cachedMethod;
}
const resolver = {
    isAvailable: () => boundMethod() !== undefined,
    evaluate: () => {
        const method = boundMethod();
        if (method === undefined) {
            throw new ElevationError("VAEL_UNSUPPORTED_RUNTIME", "vael:os/user is unavailable or was denied by the VaelJS capability accessor.");
        }
        return method();
    },
    evaluateAsync: async () => {
        const method = boundMethod();
        if (method === undefined) {
            throw new ElevationError("VAEL_UNSUPPORTED_RUNTIME", "vael:os/user is unavailable or was denied by the VaelJS capability accessor.");
        }
        return method();
    },
};
const api = createElevationApi(resolver);
/** Reports whether elevation detection is available via this backend. */
export const isAvailable = api.isAvailable;
/** @deprecated Use {@linkcode isAvailable}. */
export const isElevatedAvailable = api.isElevatedAvailable;
/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param options Either `{ cache }` or the legacy positional boolean.
 * @returns Whether the process has elevated privileges.
 */
export const isElevated = api.isElevated;
/**
 * Asynchronously reports whether the current process is elevated.
 *
 * @param options See {@linkcode isElevated}.
 * @returns Promise resolving to whether the process is elevated.
 */
export const isElevatedAsync = api.isElevatedAsync;
export { ElevationError } from "./errors.js";
