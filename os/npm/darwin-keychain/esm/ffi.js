/**
 * Native macOS Keychain API. Internal: not a public entrypoint.
 *
 * @module
 * @internal
 */
import { DARWIN, KeychainHandle as KeychainHandleValue } from "./types.js";
import { backend as bunBackend } from "./ffi_bun.js";
import { backend as denoBackend, Keychain as denoKeychain } from "./ffi_deno.js";
import { backend as nodeBackend } from "./ffi_node.js";
import { KeychainError } from "./errors.js";
export { KeychainError } from "./errors.js";
let unavailableReason = DARWIN
    ? "macOS Keychain backend is unavailable in this runtime."
    : "macOS Keychain is only available on macOS.";
function unavailable() {
    throw new KeychainError(DARWIN ? "VAEL_DARWIN_SYSTEM" : "VAEL_UNSUPPORTED_PLATFORM", unavailableReason);
}
const unavailableBackend = {
    getSecretBytes() {
        return unavailable();
    },
    saveSecretBytes() {
        unavailable();
    },
    removeSecret() {
        return unavailable();
    },
    listSecrets() {
        return unavailable();
    },
};
let backend = unavailableBackend;
let runtime = "node";
let backendLoaded = false;
let backendPromise;
function vaelGetter() {
    const vael = globalThis.Vael;
    return typeof vael?.getBuiltInModule === "function"
        ? (specifier) => vael.getBuiltInModule(specifier)
        : undefined;
}
function hasNodeFfiHost() {
    // Same guard as linux-libsecret: under VaelJS or workerd the node:module
    // shim is not a usable createRequire, and FFI selection must not probe it.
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
const unavailableKeychain = {
    SecKeychainFindGenericPassword() {
        return unavailable();
    },
    SecKeychainAddGenericPassword() {
        return unavailable();
    },
    SecKeychainItemModifyAttributesAndData() {
        unavailable();
    },
    SecKeychainItemDelete() {
        unavailable();
    },
    SecKeychainSearchCreateFromAttributes() {
        return unavailable();
    },
    SecKeychainSearchCopyNext() {
        return unavailable();
    },
    SecKeychainItemCopyAttributesAndData() {
        return unavailable();
    },
    CFRelease() {
        unavailable();
    },
};
function itemPointer(handle) {
    if (handle.runtime !== runtime)
        throw new TypeError("Keychain handle belongs to a different runtime.");
    const pointer = handle.valueOf();
    if (!pointer || typeof pointer !== "object" || !("service" in pointer) || !("account" in pointer))
        throw new TypeError("Invalid Keychain item handle.");
    return pointer;
}
function searchPointer(handle) {
    if (handle.runtime !== runtime)
        throw new TypeError("Keychain handle belongs to a different runtime.");
    const pointer = handle.valueOf();
    if (!pointer || typeof pointer !== "object" || !("records" in pointer) || !("index" in pointer))
        throw new TypeError("Invalid Keychain search handle.");
    return pointer;
}
const portableKeychain = {
    SecKeychainFindGenericPassword(service, account) {
        const secret = getDarwinBackendSync().getSecretBytes(service, account);
        return secret === null
            ? null
            : { item: new KeychainHandleValue(runtime, { service, account }), secret };
    },
    SecKeychainAddGenericPassword(service, account, secret) {
        getDarwinBackendSync().saveSecretBytes(service, account, secret);
        return new KeychainHandleValue(runtime, { service, account });
    },
    SecKeychainItemModifyAttributesAndData(item, secret) {
        const pointer = itemPointer(item);
        getDarwinBackendSync().saveSecretBytes(pointer.service, pointer.account, secret);
    },
    SecKeychainItemDelete(item) {
        const pointer = itemPointer(item);
        if (!getDarwinBackendSync().removeSecret(pointer.service, pointer.account))
            throw new Error("SecKeychainItemDelete could not find the item.");
    },
    SecKeychainSearchCreateFromAttributes(service) {
        const resolved = getDarwinBackendSync();
        if (resolved.listSecrets === undefined)
            throw new Error("Keychain enumeration is unavailable in this runtime.");
        return new KeychainHandleValue(runtime, { records: resolved.listSecrets(service), index: 0 });
    },
    SecKeychainSearchCopyNext(search) {
        const pointer = searchPointer(search);
        const record = pointer.records[pointer.index++];
        return record === undefined
            ? null
            : new KeychainHandleValue(runtime, { service: record.service, account: record.account });
    },
    SecKeychainItemCopyAttributesAndData(item, service) {
        const pointer = itemPointer(item);
        if (pointer.service !== service)
            throw new RangeError("Item handle does not belong to the requested service.");
        const secret = getDarwinBackendSync().getSecretBytes(service, pointer.account);
        return secret === null ? null : { service, account: pointer.account, secret };
    },
    CFRelease(handle) {
        if (handle.runtime !== runtime)
            throw new TypeError("Keychain handle belongs to a different runtime.");
    },
};
/**
 * Security.framework-style operations using opaque handles.
 *
 * Backend selection is lazy (first call); under Deno the native handle API is
 * used, elsewhere a portable adapter over the byte backend.
 */
export const Keychain = new Proxy({}, {
    get(_target, prop) {
        const resolved = currentKeychainApi();
        const value = resolved[prop];
        return typeof value === "function" ? value.bind(resolved) : value;
    },
});
let denoKeychainActive = false;
function currentKeychainApi() {
    getDarwinBackendSync();
    return denoKeychainActive ? denoKeychain : portableKeychain;
}
/**
 * Loads (once) and returns the synchronous macOS Keychain backend.
 *
 * @throws {KeychainError} When no synchronous backend is available (including
 *   txiki.js, which is async-only, and VaelJS, where the vault uses the
 *   guarded `vael:darwin/keychain` module instead).
 * @internal
 */
export function getDarwinBackendSync() {
    if (backendLoaded)
        return backend;
    if (vaelGetter() !== undefined) {
        throw new KeychainError("VAEL_UNSUPPORTED_RUNTIME", "Under VaelJS use the guarded vael:darwin/keychain module (vault layer); FFI backends are not loaded and process.getBuiltinModule is never consulted.");
    }
    if (!DARWIN)
        unavailable();
    try {
        if ("Deno" in globalThis) {
            backend = denoBackend;
            runtime = "deno";
            denoKeychainActive = true;
        }
        else if ("Bun" in globalThis) {
            backend = bunBackend;
            runtime = "bun";
        }
        else if ("tjs" in globalThis) {
            throw new KeychainError("VAEL_UNSUPPORTED_RUNTIME", "txiki.js FFI is async-only: use the async vault API instead of the *Sync methods.");
        }
        else if (hasNodeFfiHost()) {
            backend = nodeBackend;
            runtime = "node";
        }
        else {
            throw new KeychainError("VAEL_UNSUPPORTED_RUNTIME", "No Keychain FFI backend for this runtime. Use Deno with --allow-ffi, Bun, or Node.js >= 26 with --experimental-ffi.");
        }
        backendLoaded = true;
        return backend;
    }
    catch (error) {
        if (error instanceof KeychainError)
            throw error;
        unavailableReason = error instanceof Error ? error.message : String(error);
        throw new KeychainError("VAEL_DARWIN_SYSTEM", unavailableReason, { cause: error });
    }
}
/**
 * Loads (once) and returns the macOS Keychain backend, importing the txiki.js
 * backend dynamically under txiki.js.
 *
 * @internal
 */
export async function getDarwinBackendAsync() {
    if (backendLoaded)
        return backend;
    backendPromise ??= (async () => {
        if ("tjs" in globalThis && vaelGetter() === undefined && DARWIN) {
            const ffi = await import("./ffi_txiki.js");
            await ffi.loadTxikiBackendAsync();
            ffi.open();
            backend = ffi.backend;
            runtime = "tjs";
            backendLoaded = true;
            return backend;
        }
        return getDarwinBackendSync();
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
 * Reports whether the native Keychain backend loaded successfully.
 *
 * Probing is lazy: it loads the backend once and performs one read-only
 * lookup of a probe item, so missing FFI permission reports `false`.
 */
export function isDarwinKeychainAvailable() {
    try {
        const resolved = getDarwinBackendSync();
        resolved.getSecretBytes("__neotales_probe__", "__neotales_probe__");
        return true;
    }
    catch {
        return false;
    }
}
/**
 * Returns the reason the Keychain backend could not load.
 *
 * @returns An error carrying the load or platform reason.
 */
export function darwinKeychainUnavailableError() {
    return new KeychainError(DARWIN ? "VAEL_DARWIN_SYSTEM" : "VAEL_UNSUPPORTED_PLATFORM", unavailableReason);
}
/**
 * Byte-oriented native generic-password operations.
 */
export const DarwinKeychain = {
    getSecretBytes(service, account) {
        return getDarwinBackendSync().getSecretBytes(service, account);
    },
    saveSecretBytes(service, account, secret) {
        getDarwinBackendSync().saveSecretBytes(service, account, secret);
    },
    removeSecret(service, account) {
        return getDarwinBackendSync().removeSecret(service, account);
    },
    listSecrets(service) {
        const resolved = getDarwinBackendSync();
        if (resolved.listSecrets === undefined)
            throw new Error("Keychain enumeration is unavailable in this runtime.");
        return resolved.listSecrets(service ?? "");
    },
};
export { DARWIN, KeychainHandle, } from "./types.js";
