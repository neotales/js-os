/**
 * Elevation detection pre-bound to the Deno (`Deno.dlopen` on Windows, `Deno.euid`/`uid` on Unix) backend.
 *
 * Imports only the pure core and the Deno backend; no other runtime's FFI glue is loaded.
 *
 * @module @neotales/is-elevated/deno
 */
import "./_dnt.polyfills.js";
import { evalIsProcessElevated as evalDeno } from "./ffi_deno.js";
import { elevationError } from "./errors.js";
import { createElevationApi } from "./core.js";
const resolver = {
    isAvailable: () => {
        if (typeof Deno === "undefined")
            return false;
        try {
            evalDeno(false);
            return true;
        }
        catch {
            return false;
        }
    },
    evaluate: () => {
        if (typeof Deno === "undefined") {
            throw elevationError("VAEL_UNSUPPORTED_RUNTIME", "The Deno elevation backend requires the Deno runtime.");
        }
        return evalDeno(false);
    },
    evaluateAsync: async () => resolver.evaluate(),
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
