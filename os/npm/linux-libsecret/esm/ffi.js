/**
 * Native Linux libsecret API. Internal: not a public entrypoint.
 *
 * @module
 * @internal
 */
import { LINUX } from "./types.js";
import { backend as bunBackend } from "./ffi_bun.js";
import { backend as denoBackend } from "./ffi_deno.js";
import { backend as nodeBackend } from "./ffi_node.js";
import { LibsecretError } from "./errors.js";
let unavailableCode = LINUX ? "VAEL_LINUX_UNAVAILABLE" : "VAEL_UNSUPPORTED_PLATFORM";
let unavailableReason = LINUX
    ? "Linux libsecret is unavailable in this runtime."
    : "Linux libsecret is only available on Linux.";
function unavailable() {
    throw new LibsecretError(unavailableCode, unavailableReason);
}
const unavailableBindings = {
    runtime: "node",
    secretSchemaNew() {
        return unavailable();
    },
    secretPasswordLookupSync() {
        return unavailable();
    },
    secretPasswordStoreSync() {
        return unavailable();
    },
    secretPasswordClearSync() {
        return unavailable();
    },
    secretPasswordFree() {
        unavailable();
    },
};
function gioUnavailable() {
    throw new LibsecretError("VAEL_LINUX_UNAVAILABLE", "GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
}
const unavailableGio = {
    cancellableNew() {
        return gioUnavailable();
    },
    cancellableCancel() {
        gioUnavailable();
    },
    cancellableRelease() {
        gioUnavailable();
    },
};
let backend = unavailableBindings;
let backendLoaded = false;
let backendPromise;
/**
 * Typed camelCase wrappers for the native libsecret functions.
 *
 * Native `GError**` outputs are represented by caller-created `LibsecretErrorHandle`
 * values. C string arguments and returned password text are JavaScript strings.
 * The binding is selected lazily on first use (zero top-level await); when no
 * backend is available its methods throw a coded {@linkcode LibsecretError}.
 *
 * @example
 * ```ts
 * import { isLinuxKeyringAvailable, Libsecret } from "./ffi.ts";
 *
 * if (isLinuxKeyringAvailable()) {
 *   const schema = Libsecret.secretSchemaNew(
 *     "org.example.Secret",
 *     0,
 *     "service",
 *     0,
 *     "account",
 *     0,
 *     null,
 *   );
 * }
 * ```
 */
export let Libsecret = unavailableBindings;
/**
 * Typed optional GIO wrappers for creating, cancelling, and releasing `GCancellable` values.
 * Methods throw when GIO is unavailable; use `isGioAvailable` before calling them.
 */
export let Gio = unavailableGio;
function vaelGetter() {
    const vael = globalThis.Vael;
    return typeof vael?.getBuiltInModule === "function"
        ? (specifier) => vael.getBuiltInModule(specifier)
        : undefined;
}
function hasNodeFfiHost() {
    // Vael's Node compatibility shim may expose node:module without supporting
    // createRequire for user scripts. Native FFI selection is not implemented.
    if (vaelGetter() !== undefined)
        return false;
    // workerd exposes a `process` compatibility shim whose node:module export is
    // not a usable createRequire. It has no libsecret backend either.
    if (typeof globalThis.WebSocketPair === "function") {
        return false;
    }
    const process = globalThis.process;
    if (typeof process?.getBuiltinModule !== "function")
        return false;
    try {
        return typeof process.getBuiltinModule("node:module")?.createRequire === "function";
    }
    catch {
        return false;
    }
}
function selectSyncBackend(forced) {
    if ("Deno" in globalThis)
        return denoBackend;
    if ("Bun" in globalThis)
        return bunBackend;
    if (hasNodeFfiHost())
        return nodeBackend;
    void forced;
    throw new LibsecretError("VAEL_UNSUPPORTED_RUNTIME", "No libsecret FFI backend for this runtime. Use Deno with --allow-ffi, Bun, or Node.js >= 26 with --experimental-ffi.");
}
/**
 * Loads (once) and returns the synchronous libsecret bindings.
 *
 * Under VaelJS only the guarded `vael:linux/libsecret` module is consulted by
 * the vault layer; this bindings loader is for the FFI runtimes. txiki.js is
 * async-only and requires {@linkcode getLibsecretBindingsAsync}.
 *
 * @throws {LibsecretError} When no synchronous backend is available.
 * @internal
 */
export function getLibsecretBindingsSync(forcedRuntime) {
    if (backendLoaded)
        return backend;
    if (!LINUX) {
        if (vaelGetter() !== undefined) {
            throw new LibsecretError("VAEL_UNSUPPORTED_RUNTIME", "vael:linux/libsecret was denied by the VaelJS capability accessor; refusing to fall back to process.getBuiltinModule.");
        }
        unavailable();
    }
    if (vaelGetter() !== undefined) {
        // VaelJS: the vault uses the native module directly. The FFI bindings
        // surface stays unavailable rather than bypassing the sandbox.
        throw new LibsecretError("VAEL_UNSUPPORTED_RUNTIME", "Under VaelJS use the guarded vael:linux/libsecret module (vault layer); FFI bindings are not loaded.");
    }
    try {
        backend = forcedRuntime === "txiki"
            ? unavailableBindings
            : selectSyncBackend(forcedRuntime);
        if (forcedRuntime === undefined || forcedRuntime === backend.runtime) {
            // Probe the lazy factories now so isAvailable reflects real loadability.
            backend.secretSchemaNew("org.freedesktop.Secret.Generic", 0, "service", 0, "account", 0, null);
        }
        Libsecret = backend;
        Gio = backend.gio ?? unavailableGio;
        backendLoaded = true;
        return backend;
    }
    catch (error) {
        if (error instanceof LibsecretError)
            throw error;
        unavailableReason = error instanceof Error ? error.message : String(error);
        unavailableCode = "VAEL_LINUX_UNAVAILABLE";
        throw new LibsecretError(unavailableCode, unavailableReason, { cause: error });
    }
}
/**
 * Loads (once) and returns the libsecret bindings, importing the txiki.js
 * backend dynamically when running under txiki.js.
 *
 * @internal
 */
export async function getLibsecretBindingsAsync() {
    if (backendLoaded)
        return backend;
    backendPromise ??= (async () => {
        if ("tjs" in globalThis && vaelGetter() === undefined) {
            const ffi = await import("./ffi_txiki.js");
            await ffi.loadTxikiBackendAsync();
            ffi.open();
            backend = ffi.backend;
            Libsecret = backend;
            Gio = backend.gio ?? unavailableGio;
            backendLoaded = true;
            return backend;
        }
        return getLibsecretBindingsSync();
    })();
    try {
        return await backendPromise;
    }
    catch (error) {
        backendPromise = undefined;
        throw error;
    }
}
/** Returns records through the optional runtime enumeration capability. @internal */
export function listSecretRecords(service) {
    const resolved = getLibsecretBindingsSync();
    if (resolved.listSecretRecords === undefined) {
        throw new LibsecretError("VAEL_LINUX_UNAVAILABLE", "Linux keyring enumeration is unavailable in this runtime.");
    }
    return resolved.listSecretRecords(service);
}
/**
 * Reports whether the native Linux keyring backend loaded successfully.
 *
 * Probing is lazy (first call), never at import time.
 *
 * @returns `true` when libsecret can be used in the current runtime.
 */
export function isLinuxKeyringAvailable() {
    try {
        getLibsecretBindingsSync();
        return true;
    }
    catch {
        return false;
    }
}
/**
 * Returns the reason the libsecret backend could not load.
 *
 * @returns An error carrying the load or platform reason.
 */
export function linuxLibsecretUnavailableError() {
    return new LibsecretError(unavailableCode, unavailableReason);
}
/**
 * Reports whether optional GIO cancellation support loaded successfully.
 *
 * @returns `true` when `GCancellable` operations are available in the current runtime.
 */
export function isGioAvailable() {
    try {
        getLibsecretBindingsSync();
    }
    catch {
        return false;
    }
    return Gio !== unavailableGio;
}
export { GCancellableHandle, LibsecretErrorHandle, LINUX, SecretPasswordHandle, SecretSchemaHandle, } from "./types.js";
export { LibsecretError } from "./errors.js";
