/**
 * Elevation detection pre-bound to the Bun (`bun:ffi` on Windows, `process.geteuid`/`getuid` on Unix) backend.
 *
 * Imports only the pure core and the Bun backend; no other runtime's FFI glue is loaded.
 *
 * @module @neotales/is-elevated/bun
 */
import "./_dnt.polyfills.js";
import { evalIsProcessElevated as evalBun } from "./ffi_bun.js";
import { elevationError } from "./errors.js";
let boundEvaluator;
let evaluatorBound = false;
function bindEvaluator() {
    if (evaluatorBound)
        return boundEvaluator;
    evaluatorBound = true;
    const proc = globalThis.process;
    if (proc?.platform === "win32") {
        boundEvaluator = () => evalBun(false);
    }
    else if (typeof proc?.geteuid === "function") {
        const f = proc.geteuid;
        boundEvaluator = () => f.call(proc) === 0;
    }
    else if (typeof proc?.getuid === "function") {
        const f = proc.getuid;
        boundEvaluator = () => f.call(proc) === 0;
    }
    return boundEvaluator;
}
function isWindowsHost() {
    return globalThis.process?.platform === "win32";
}
import { createElevationApi } from "./core.js";
const resolver = {
    isAvailable: () => {
        if (isWindowsHost()) {
            try {
                evalBun(false);
                return true;
            }
            catch {
                return false;
            }
        }
        return bindEvaluator() !== undefined;
    },
    evaluate: () => {
        const evaluator = bindEvaluator();
        if (evaluator === undefined) {
            throw elevationError(isWindowsHost() ? "VAEL_UNSUPPORTED_RUNTIME" : "VAEL_UNSUPPORTED_PLATFORM", "Unable to determine elevation via the Bun backend on this host.");
        }
        return evaluator();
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
