/**
 * Native Windows Credential Manager API. Internal: not a public entrypoint.
 *
 * @module
 * @internal
 */
import { WINDOWS } from "./types.js";
import { backend as bunBackend } from "./ffi_bun.js";
import { backend as denoBackend } from "./ffi_deno.js";
import { backend as nodeBackend } from "./ffi_node.js";
import { WinCredError } from "./errors.js";
export { WinCredError } from "./errors.js";
let unavailableReason = WINDOWS
    ? "Windows Credential API backend is unavailable in this runtime."
    : "Windows Credential API is only available on Windows for the Node.js, Deno, Bun, and txiki.js runtimes.";
function unavailable() {
    throw new WinCredError(WINDOWS ? "VAEL_WIN32_SYSTEM" : "VAEL_UNSUPPORTED_PLATFORM", unavailableReason);
}
const unavailableWinCred = {
    write() {
        unavailable();
    },
    read() {
        return unavailable();
    },
    delete() {
        return unavailable();
    },
    enumerate() {
        return unavailable();
    },
};
let WinCred = unavailableWinCred;
let backendLoaded = false;
let backendPromise;
function vaelGetter() {
    const vael = globalThis.Vael;
    return typeof vael?.getBuiltInModule === "function"
        ? (specifier) => vael.getBuiltInModule(specifier)
        : undefined;
}
function hasNodeFfiHost() {
    if (vaelGetter() !== undefined)
        return false;
    if (typeof globalThis.WebSocketPair === "function")
        return false;
    const proc = globalThis.process;
    if (typeof proc?.getBuiltinModule !== "function")
        return false;
    try {
        return typeof proc.getBuiltinModule("node:module")?.createRequire === "function";
    }
    catch {
        return false;
    }
}
/**
 * Loads (once) and returns the synchronous Credential Manager backend.
 *
 * @throws {WinCredError} When no synchronous backend is available. Under
 *   VaelJS the vault uses the guarded `vael:win32/cred` module instead and
 *   `process.getBuiltinModule` is never consulted.
 * @internal
 */
export function getWinCredBackendSync() {
    if (backendLoaded)
        return WinCred;
    if (vaelGetter() !== undefined) {
        throw new WinCredError("VAEL_UNSUPPORTED_RUNTIME", "Under VaelJS use the guarded vael:win32/cred module (vault layer); FFI backends are not loaded.");
    }
    if (!WINDOWS)
        unavailable();
    try {
        if ("Deno" in globalThis)
            WinCred = denoBackend;
        else if ("Bun" in globalThis)
            WinCred = bunBackend;
        else if ("tjs" in globalThis) {
            throw new WinCredError("VAEL_UNSUPPORTED_RUNTIME", "txiki.js FFI is async-only: use the async vault API instead of the *Sync methods.");
        }
        else if (hasNodeFfiHost())
            WinCred = nodeBackend;
        else {
            throw new WinCredError("VAEL_UNSUPPORTED_RUNTIME", "No Credential Manager FFI backend for this runtime. Use Deno with --allow-ffi, Bun, or Node.js >= 26 with --experimental-ffi.");
        }
        backendLoaded = true;
        return WinCred;
    }
    catch (error) {
        if (error instanceof WinCredError)
            throw error;
        unavailableReason = error instanceof Error ? error.message : String(error);
        throw new WinCredError("VAEL_WIN32_SYSTEM", unavailableReason, { cause: error });
    }
}
/**
 * Loads (once) and returns the Credential Manager backend, importing the
 * txiki.js backend dynamically under txiki.js.
 *
 * @internal
 */
export async function getWinCredBackendAsync() {
    if (backendLoaded)
        return WinCred;
    backendPromise ??= (async () => {
        if ("tjs" in globalThis && vaelGetter() === undefined && WINDOWS) {
            const ffi = await import("./ffi_txiki.js");
            await ffi.loadTxikiBackendAsync();
            ffi.open();
            WinCred = ffi.backend;
            backendLoaded = true;
            return WinCred;
        }
        return getWinCredBackendSync();
    })();
    try {
        return await backendPromise;
    }
    catch (error) {
        backendPromise = undefined;
        throw error;
    }
}
/**
 * Reports whether the native backend loaded successfully.
 *
 * Probing is lazy (first call) and performs one read-only probe lookup.
 */
export function isWinCredAvailable() {
    try {
        const resolved = getWinCredBackendSync();
        resolved.read("__neotales_probe__", 1);
        return true;
    }
    catch {
        return false;
    }
}
/**
 * Returns the reason a Credential Manager backend could not load.
 *
 * @returns An error carrying the load or platform reason.
 */
export function winCredUnavailableError() {
    return new WinCredError(WINDOWS ? "VAEL_WIN32_SYSTEM" : "VAEL_UNSUPPORTED_PLATFORM", unavailableReason);
}
/** Raw Windows Credential Manager operations that throw when unavailable. */
export { WinCred };
export { CredEnumerateFlags, CredPersist, CredType, CredWriteFlags, } from "./types.js";
