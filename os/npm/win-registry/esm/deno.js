/**
 * Windows Registry helpers pre-bound to the Deno FFI backend. Imports only the pure registry core and the Deno backend.
 *
 * @module @neotales/win-registry/deno
 */
import "./_dnt.polyfills.js";
import { backend, open as denoOpen } from "./ffi_deno.js";
import { createRegistryApi } from "./registry_core.js";
const api = createRegistryApi({
    isAvailable: () => {
        try {
            denoOpen();
            return true;
        }
        catch {
            return false;
        }
    },
    getDriverSync: () => { denoOpen(); return backend; },
    getDriverAsync: async () => { denoOpen(); return backend; },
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
