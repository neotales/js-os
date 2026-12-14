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
import { type RegistryCoreApi } from "./registry_core.js";
export { RegistryError } from "./registry_error.js";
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
export type { CreateKeyResult, OpenKeyOptions, RegistryOptions } from "./registry_core.js";
