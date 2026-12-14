/**
 * Registry key implementation and facade (universal bind-once entrypoint).
 *
 * The active driver is selected lazily on first use and cached: guarded
 * `vael:win32/registry` first under VaelJS (denial is final, H-9), then
 * the host Deno/Bun/Node FFI backend. txiki.js `tjs:ffi` is async-only;
 * async helpers load it on demand.
 *
 * @module
 */
import "./_dnt.polyfills.js";
import { RegistryError } from "./registry_error.js";
import { backend as bunBackend, open as bunOpen } from "./bun_ffi.js";
import { backend as denoBackend, open as denoOpen } from "./ffi_deno.js";
import { backend as nodeBackend, open as nodeOpen } from "./ffi_node.js";
import { bindRegistryDriverProvider } from "./registry_core.js";
import { createVaelRegistryDriver, hasVaelAccessor, isVaelRegistryAvailable } from "./vael_driver.js";
export { RegistryError } from "./registry_error.js";
const globalRuntime = globalThis;
function detectRuntime() {
    if (typeof globalRuntime.Deno !== "undefined")
        return "deno";
    if (typeof globalRuntime.Bun !== "undefined")
        return "bun";
    if (typeof globalRuntime.tjs !== "undefined")
        return "tjs";
    if (typeof globalRuntime.process !== "undefined")
        return "node";
    return null;
}
function isWindowsPlatform() {
    const runtime = detectRuntime();
    return (runtime === "deno" && globalRuntime.Deno?.build?.os === "windows") ||
        (runtime === "tjs" && globalRuntime.navigator?.userAgentData?.platform === "Windows") ||
        ((runtime === "bun" || runtime === "node") && globalRuntime.process?.platform === "win32") ||
        hasVaelAccessor();
}
function syncDriver() {
    if (hasVaelAccessor())
        return createVaelRegistryDriver();
    if (!isWindowsPlatform())
        RegistryError.throwUnsupported();
    const runtime = detectRuntime();
    if (runtime === "deno") {
        denoOpen();
        return denoBackend;
    }
    if (runtime === "bun") {
        bunOpen();
        return bunBackend;
    }
    if (runtime === "node") {
        nodeOpen();
        return nodeBackend;
    }
    throw new RegistryError("txiki.js FFI is async-only: use the async registry helpers instead of the *Sync operations.", { code: "VAEL_UNSUPPORTED_RUNTIME" });
}
const provider = {
    isAvailable() {
        if (hasVaelAccessor())
            return isVaelRegistryAvailable();
        if (!isWindowsPlatform())
            return false;
        try {
            syncDriver();
            return true;
        }
        catch {
            return false;
        }
    },
    getDriverSync() {
        return syncDriver();
    },
    async getDriverAsync() {
        if (provider.isAvailable())
            return syncDriver();
        if (detectRuntime() === "tjs") {
            const mod = await import("./ffi_txiki.js");
            await mod.loadTxikiBackendAsync();
            mod.open();
            return mod.backend;
        }
        return syncDriver();
    },
};
bindRegistryDriverProvider(provider);
export { createKey, createKeySync, deleteKey, deleteKeySync, deleteTree, deleteTreeSync, deleteValue, deleteValueSync, getValue, getValueSync, isAvailable, isRegistryAvailable, listKeys, listKeysSync, listValues, listValuesSync, openKey, openKeySync, Registry, RegistryKey, setValue, setValueSync, statKey, statKeySync, } from "./registry_core.js";
