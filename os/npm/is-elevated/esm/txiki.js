/**
 * Elevation detection pre-bound to the txiki.js backend.
 *
 * `tjs:ffi` is async-only, so the Windows backend loads lazily inside `isElevatedAsync` (zero top-level await); Unix uses `tjs.geteuid`/`getuid` when present.
 *
 * @module @neotales/is-elevated/txiki
 */
import "./_dnt.polyfills.js";
import { elevationError } from "./errors.js";
function tjsHost() {
    return globalThis.tjs;
}
function isWindowsHost() {
    const g = globalThis;
    if (g.process?.platform === "win32")
        return true;
    return g.navigator?.userAgentData?.platform === "Windows";
}
let boundUnixEvaluator;
let unixBound = false;
function bindUnix() {
    if (unixBound)
        return boundUnixEvaluator;
    unixBound = true;
    const tjs = tjsHost();
    if (typeof tjs?.geteuid === "function") {
        const f = tjs.geteuid;
        boundUnixEvaluator = () => f.call(tjs) === 0;
    }
    else if (typeof tjs?.getuid === "function") {
        const f = tjs.getuid;
        boundUnixEvaluator = () => f.call(tjs) === 0;
    }
    // Unix also answers through the process host when txiki exposes one.
    if (boundUnixEvaluator === undefined) {
        const proc = globalThis.process;
        if (typeof proc?.geteuid === "function") {
            const f = proc.geteuid;
            boundUnixEvaluator = () => f.call(proc) === 0;
        }
        else if (typeof proc?.getuid === "function") {
            const f = proc.getuid;
            boundUnixEvaluator = () => f.call(proc) === 0;
        }
    }
    return boundUnixEvaluator;
}
let txikiModulePromise;
import { createElevationApi } from "./core.js";
const resolver = {
    isAvailable: () => {
        if (isWindowsHost())
            return false; // sync unavailable; async works
        return bindUnix() !== undefined;
    },
    evaluate: () => {
        if (isWindowsHost()) {
            throw elevationError("VAEL_UNSUPPORTED_RUNTIME", "txiki.js FFI is async-only: use isElevatedAsync() instead of isElevated() on Windows under txiki.js.");
        }
        const evaluator = bindUnix();
        if (evaluator === undefined) {
            throw elevationError("VAEL_UNSUPPORTED_PLATFORM", "Unable to determine elevation: txiki.js exposes no effective-UID source on this host.");
        }
        return evaluator();
    },
    evaluateAsync: async () => {
        if (!isWindowsHost())
            return resolver.evaluate();
        txikiModulePromise ??= (async () => {
            const mod = await import("./ffi_txiki.js");
            await mod.loadTxikiFfiAsync();
            return mod;
        })();
        const mod = await txikiModulePromise;
        return mod.evalIsProcessElevated(false);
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
