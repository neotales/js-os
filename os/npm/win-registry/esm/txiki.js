/**
 * Windows Registry helpers pre-bound to the txiki.js FFI backend. `tjs:ffi` is async-only, so the backend loads lazily inside the async driver loader (zero top-level await); sync operations stay unsupported.
 *
 * @module @neotales/win-registry/txiki
 */
import "./_dnt.polyfills.js";
import { RegistryError } from "./registry_error.js";
import { createRegistryApi } from "./registry_core.js";
let txikiDriverPromise;
const api = createRegistryApi({
    isAvailable: () => false,
    getDriverSync: () => {
        throw new RegistryError("txiki.js FFI is async-only: use the async registry helpers instead of the *Sync operations.", { code: "VAEL_UNSUPPORTED_RUNTIME" });
    },
    getDriverAsync: async () => {
        txikiDriverPromise ??= (async () => {
            const mod = await import("./ffi_txiki.js");
            await mod.loadTxikiBackendAsync();
            mod.open();
            return mod.backend;
        })();
        try {
            return await txikiDriverPromise;
        }
        catch (error) {
            txikiDriverPromise = undefined;
            throw error;
        }
    },
});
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
export { RegistryError } from "./registry_error.js";
export { EXECUTE, Rights, Types, parseRegistryPath, } from "./types.js";
export { HKEY_CLASSES_ROOT, HKEY_CURRENT_CONFIG, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, HKEY_PERFORMANCE_DATA, HKEY_USERS, } from "./types.js";
