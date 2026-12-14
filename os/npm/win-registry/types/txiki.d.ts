/**
 * Windows Registry helpers pre-bound to the txiki.js FFI backend. `tjs:ffi` is async-only, so the backend loads lazily inside the async driver loader (zero top-level await); sync operations stay unsupported.
 *
 * @module @neotales/win-registry/txiki
 */
import "./_dnt.polyfills.js";
import { type RegistryCoreApi } from "./registry_core.js";
declare const api: RegistryCoreApi;
export declare const createKey: typeof api.createKey;
export declare const createKeySync: typeof api.createKeySync;
export declare const deleteKey: typeof api.deleteKey;
export declare const deleteKeySync: typeof api.deleteKeySync;
export declare const deleteTree: typeof api.deleteTree;
export declare const deleteTreeSync: typeof api.deleteTreeSync;
export declare const deleteValue: typeof api.deleteValue;
export declare const deleteValueSync: typeof api.deleteValueSync;
export declare const getValue: typeof api.getValue;
export declare const getValueSync: typeof api.getValueSync;
export declare const isAvailable: typeof api.isAvailable;
export declare const isRegistryAvailable: typeof api.isRegistryAvailable;
export declare const listKeys: typeof api.listKeys;
export declare const listKeysSync: typeof api.listKeysSync;
export declare const listValues: typeof api.listValues;
export declare const listValuesSync: typeof api.listValuesSync;
export declare const openKey: typeof api.openKey;
export declare const openKeySync: typeof api.openKeySync;
export declare const Registry: typeof api.Registry;
export declare const RegistryKey: typeof api.RegistryKey;
export declare const setValue: typeof api.setValue;
export declare const setValueSync: typeof api.setValueSync;
export declare const statKey: typeof api.statKey;
export declare const statKeySync: typeof api.statKeySync;
export { RegistryError } from "./registry_error.js";
export type { CreateKeyResult, OpenKeyOptions, RegistryOptions } from "./registry_core.js";
export { EXECUTE, type Key, type KeyInfo, type KeyStat, type NamedRegValue, type RegistryBackend, type RegValue, Rights, type RootKeyName, Types, parseRegistryPath, } from "./types.js";
export { HKEY_CLASSES_ROOT, HKEY_CURRENT_CONFIG, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, HKEY_PERFORMANCE_DATA, HKEY_USERS, } from "./types.js";
