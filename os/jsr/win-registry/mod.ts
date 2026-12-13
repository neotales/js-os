/**
 * Windows Registry helpers.
 *
 * Two surfaces are exported:
 * - The legacy object facade (`Registry.openKey(...)` returning a sync
 *   `RegistryKey` with typed getters), retained for existing callers.
 * - Async-first top-level helpers matching `vael:win32/registry`
 *   (`getValue`/`getValueSync`, `openKey`/`openKeySync`, `deleteTree`, …)
 *   returning discriminated `RegValue`s and `null` for missing values.
 *
 * @example Usage
 * ```ts
 * import { getValue, Registry } from "@neotales/win-registry";
 *
 * const key = Registry.createKey("HKCU\\Software\\MyApp");
 * key.setString("Theme", "dark");
 * console.log(await getValue("HKCU", "Software\\MyApp", "Theme"));
 * ```
 *
 * @module
 */

export {
  createKey,
  createKeySync,
  deleteKey,
  deleteKeySync,
  deleteTree,
  deleteTreeSync,
  deleteValue,
  deleteValueSync,
  getValue,
  getValueSync,
  isAvailable,
  isRegistryAvailable,
  listKeys,
  listKeysSync,
  listValues,
  listValuesSync,
  openKey,
  openKeySync,
  Registry,
  RegistryError,
  RegistryKey,
  setValue,
  setValueSync,
  statKey,
  statKeySync,
  type CreateKeyResult,
  type OpenKeyOptions,
  type RegistryOptions,
} from "./registry.ts";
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
