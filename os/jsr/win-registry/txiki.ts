/**
 * Windows Registry helpers pre-bound to the txiki.js FFI backend. `tjs:ffi` is async-only, so the backend loads lazily inside the async driver loader (zero top-level await); sync operations stay unsupported.
 *
 * @module @neotales/win-registry/txiki
 */

import { RegistryError } from "./registry_error.ts";
import type { RegistryBackend } from "./types.ts";
import { createRegistryApi, type RegistryCoreApi } from "./registry_core.ts";

let txikiDriverPromise: Promise<RegistryBackend> | undefined;

const api: RegistryCoreApi = createRegistryApi({
  isAvailable: (): boolean => false,
  getDriverSync: (): RegistryBackend => {
    throw new RegistryError(
      "txiki.js FFI is async-only: use the async registry helpers instead of the *Sync operations.",
      { code: "VAEL_UNSUPPORTED_RUNTIME" },
    );
  },
  getDriverAsync: async (): Promise<RegistryBackend> => {
    txikiDriverPromise ??= (async (): Promise<RegistryBackend> => {
      const mod = await import("./ffi_txiki.ts") as {
        backend: RegistryBackend;
        open(): void;
        loadTxikiBackendAsync(): Promise<unknown>;
      };
      await mod.loadTxikiBackendAsync();
      mod.open();
      return mod.backend;
    })();
    try {
      return await txikiDriverPromise;
    } catch (error) {
      txikiDriverPromise = undefined;
      throw error;
    }
  },
});

export const createKey: typeof api.createKey = api.createKey;
export const createKeySync: typeof api.createKeySync = api.createKeySync;
export const deleteKey: typeof api.deleteKey = api.deleteKey;
export const deleteKeySync: typeof api.deleteKeySync = api.deleteKeySync;
export const deleteTree: typeof api.deleteTree = api.deleteTree;
export const deleteTreeSync: typeof api.deleteTreeSync = api.deleteTreeSync;
export const deleteValue: typeof api.deleteValue = api.deleteValue;
export const deleteValueSync: typeof api.deleteValueSync = api.deleteValueSync;
export const getValue: typeof api.getValue = api.getValue;
export const getValueSync: typeof api.getValueSync = api.getValueSync;
export const isAvailable: typeof api.isAvailable = api.isAvailable;
export const isRegistryAvailable: typeof api.isRegistryAvailable = api.isRegistryAvailable;
export const listKeys: typeof api.listKeys = api.listKeys;
export const listKeysSync: typeof api.listKeysSync = api.listKeysSync;
export const listValues: typeof api.listValues = api.listValues;
export const listValuesSync: typeof api.listValuesSync = api.listValuesSync;
export const openKey: typeof api.openKey = api.openKey;
export const openKeySync: typeof api.openKeySync = api.openKeySync;
export const Registry: typeof api.Registry = api.Registry;
export const RegistryKey: typeof api.RegistryKey = api.RegistryKey;
export const setValue: typeof api.setValue = api.setValue;
export const setValueSync: typeof api.setValueSync = api.setValueSync;
export const statKey: typeof api.statKey = api.statKey;
export const statKeySync: typeof api.statKeySync = api.statKeySync;
export { RegistryError } from "./registry_error.ts";
export type { CreateKeyResult, OpenKeyOptions, RegistryOptions } from "./registry_core.ts";
export {
  EXECUTE,
  type Key,
  type KeyInfo,
  type KeyStat,
  type NamedRegValue,
  type RegistryBackend,
  type RegValue,
  Rights,
  type RootKeyName,
  Types,
  parseRegistryPath,
} from "./types.ts";
export {
  HKEY_CLASSES_ROOT,
  HKEY_CURRENT_CONFIG,
  HKEY_CURRENT_USER,
  HKEY_LOCAL_MACHINE,
  HKEY_PERFORMANCE_DATA,
  HKEY_USERS,
} from "./types.ts";
