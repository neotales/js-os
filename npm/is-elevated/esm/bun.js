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
/**
 * Reports whether elevation detection is available in the current runtime.
 *
 * Probing is lazy: nothing loads at import time. On Windows the probe opens the native backend once and caches only the availability verdict.
 *
 * @returns `true` when {@linkcode isElevated} can evaluate the current process.
 * @example
 * ```ts
 * import { isAvailable } from "@neotales/is-elevated/bun";
 *
 * if (isAvailable()) {
 *   console.log("Elevation detection is available.");
 * }
 * ```
 */
export const isAvailable = api.isAvailable;
/**
 * Reports whether elevation detection is available in the current runtime.
 *
 * @deprecated Use {@linkcode isAvailable}.
 *
 * @returns `true` when elevation detection is available.
 * @example
 * ```ts
 * import { isElevatedAvailable } from "@neotales/is-elevated/bun";
 *
 * console.log(isElevatedAvailable());
 * ```
 */
export const isElevatedAvailable = api.isElevatedAvailable;
/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param options Either `{ cache }` or the legacy positional boolean (`isElevated(false)`). Caching defaults to `false` so privilege changes are never masked.
 * @returns Whether the process has elevated privileges.
 * @throws {TypeError} When `options` is neither a boolean nor an options object.
 * @throws {ElevationError} With `.code` `"VAEL_UNSUPPORTED_PLATFORM"`, `"VAEL_UNSUPPORTED_RUNTIME"`, or `"VAEL_WIN32_SYSTEM"` when elevation cannot be determined.
 * @example
 * ```ts
 * import { isElevated } from "@neotales/is-elevated/bun";
 *
 * if (isElevated()) {
 *   console.log("The process is elevated.");
 * }
 * ```
 */
export const isElevated = api.isElevated;
/**
 * Asynchronously reports whether the current process is elevated.
 *
 * Identical to {@linkcode isElevated} except under txiki.js, where `tjs:ffi` can only be loaded asynchronously.
 *
 * @param options Either `{ cache }` or the legacy positional boolean.
 * @returns Promise resolving to whether the process is elevated.
 * @throws {TypeError} When `options` is neither a boolean nor an options object.
 * @throws {ElevationError} With `.code` `"VAEL_UNSUPPORTED_PLATFORM"`, `"VAEL_UNSUPPORTED_RUNTIME"`, or `"VAEL_WIN32_SYSTEM"` when elevation cannot be determined.
 * @example
 * ```ts
 * import { isElevatedAsync } from "@neotales/is-elevated/bun";
 *
 * if (await isElevatedAsync()) {
 *   console.log("The process is elevated.");
 * }
 * ```
 */
export const isElevatedAsync = api.isElevatedAsync;
export { ElevationError } from "./errors.js";
