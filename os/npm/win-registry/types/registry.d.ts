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
export { RegistryError } from "./registry_error.js";
export { createKey, createKeySync, deleteKey, deleteKeySync, deleteTree, deleteTreeSync, deleteValue, deleteValueSync, getValue, getValueSync, isAvailable, isRegistryAvailable, listKeys, listKeysSync, listValues, listValuesSync, openKey, openKeySync, Registry, RegistryKey, setValue, setValueSync, statKey, statKeySync, type CreateKeyResult, type OpenKeyOptions, type RegistryOptions, } from "./registry_core.js";
