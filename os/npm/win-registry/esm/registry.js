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
import { createRegistryApi } from "./registry_core.js";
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
const api = createRegistryApi(provider);
export const createKey = api.createKey;
export const createKeySync = api.createKeySync;
export const deleteKey = api.deleteKey;
export const deleteKeySync = api.deleteKeySync;
export const deleteTree = api.deleteTree;
export const deleteTreeSync = api.deleteTreeSync;
export const deleteValue = api.deleteValue;
export const deleteValueSync = api.deleteValueSync;
export const getValue = api.getValue;
export const getValueSync = api.getValueSync;
export const isAvailable = api.isAvailable;
export const isRegistryAvailable = api.isRegistryAvailable;
export const listKeys = api.listKeys;
export const listKeysSync = api.listKeysSync;
export const listValues = api.listValues;
export const listValuesSync = api.listValuesSync;
export const openKey = api.openKey;
export const openKeySync = api.openKeySync;
export const Registry = api.Registry;
export const RegistryKey = api.RegistryKey;
export const setValue = api.setValue;
export const setValueSync = api.setValueSync;
export const statKey = api.statKey;
export const statKeySync = api.statKeySync;
