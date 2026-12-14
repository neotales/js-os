/**
 * Windows Registry helpers pre-bound to the txiki.js FFI backend. `tjs:ffi` is async-only, so the backend loads lazily inside the async driver loader (zero top-level await); sync operations stay unsupported.
 *
 * @module @neotales/win-registry/txiki
 */

import { RegistryError } from "./registry_error.ts";
import type { Key, KeyStat, NamedRegValue, RegValue, RegistryBackend, RootKeyName } from "./types.ts";
import { createRegistryApi, type RegistryCoreApi, type CreateKeyResult, type OpenKeyOptions, type RegistryOptions, type RegistryKey } from "./registry_core.ts";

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

/**
 * Asynchronously creates or opens a registry key and returns a handle to it.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional access rights preset and registry view.
 * @returns The opened key plus whether it was newly created.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { createKey } from "@neotales/win-registry/txiki";
 *
 * const { key, created } = await createKey("HKCU", "Software\\MyApp");
 * console.log(created, key.path);
 * key.close();
 * ```
 */
export const createKey: (root: RootKeyName, subkey: string, options?: OpenKeyOptions) => Promise<CreateKeyResult> = api.createKey;

/**
 * Synchronously creates or opens a registry key and returns a handle to it.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional access rights preset and registry view.
 * @returns The opened key plus whether it was newly created.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { createKeySync } from "@neotales/win-registry/txiki";
 *
 * const { key, created } = createKeySync("HKCU", "Software\\MyApp");
 * console.log(created, key.path);
 * key.close();
 * ```
 */
export const createKeySync: (root: RootKeyName, subkey: string, options?: OpenKeyOptions) => CreateKeyResult = api.createKeySync;

/**
 * Asynchronously deletes an empty registry subkey.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns `true` when a key was deleted, `false` when absent.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { deleteKey } from "@neotales/win-registry/txiki";
 *
 * console.log(await deleteKey("HKCU", "Software\\MyApp"));
 * ```
 */
export const deleteKey: (root: RootKeyName, subkey: string, options?: RegistryOptions) => Promise<boolean> = api.deleteKey;

/**
 * Synchronously deletes an empty registry subkey.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns `true` when a key was deleted, `false` when absent.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { deleteKeySync } from "@neotales/win-registry/txiki";
 *
 * console.log(deleteKeySync("HKCU", "Software\\MyApp"));
 * ```
 */
export const deleteKeySync: (root: RootKeyName, subkey: string, options?: RegistryOptions) => boolean= api.deleteKeySync;

/**
 * Asynchronously deletes a registry subkey and all descendants recursively.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns `true` when a key tree was deleted, `false` when absent.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With `.code` `"VAEL_WIN32_INVALID_ARGUMENT"` for a predefined root, or a `VAEL_WIN32_*` code on backend failures.
 * @example
 * ```ts
 * import { deleteTree } from "@neotales/win-registry/txiki";
 *
 * console.log(await deleteTree("HKCU", "Software\\MyApp"));
 * ```
 */
export const deleteTree: (root: RootKeyName, subkey: string, options?: RegistryOptions) => Promise<boolean> = api.deleteTree;

/**
 * Synchronously deletes a registry subkey and all descendants recursively.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns `true` when a key tree was deleted, `false` when absent.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With `.code` `"VAEL_WIN32_INVALID_ARGUMENT"` for a predefined root, or a `VAEL_WIN32_*` code on backend failures.
 * @example
 * ```ts
 * import { deleteTreeSync } from "@neotales/win-registry/txiki";
 *
 * console.log(deleteTreeSync("HKCU", "Software\\MyApp"));
 * ```
 */
export const deleteTreeSync: (root: RootKeyName, subkey: string, options?: RegistryOptions) => boolean= api.deleteTreeSync;

/**
 * Asynchronously deletes a named value.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param name Value name, or `null`/omitted for the default value.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns `true` when a value was deleted, `false` when absent.
 * @throws {TypeError} When `subkey` or `name` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { deleteValue } from "@neotales/win-registry/txiki";
 *
 * console.log(await deleteValue("HKCU", "Software\\MyApp", "Theme"));
 * ```
 */
export const deleteValue: (root: RootKeyName, subkey: string, name?: string | null, options?: RegistryOptions) => Promise<boolean> = api.deleteValue;

/**
 * Synchronously deletes a named value.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param name Value name, or `null`/omitted for the default value.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns `true` when a value was deleted, `false` when absent.
 * @throws {TypeError} When `subkey` or `name` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { deleteValueSync } from "@neotales/win-registry/txiki";
 *
 * console.log(deleteValueSync("HKCU", "Software\\MyApp", "Theme"));
 * ```
 */
export const deleteValueSync: (root: RootKeyName, subkey: string, name?: string | null, options?: RegistryOptions) => boolean= api.deleteValueSync;

/**
 * Asynchronously reads a typed registry value.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param name Value name, or `null`/omitted for the default value.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns The typed value, or `null` when the key or value is absent.
 * @throws {TypeError} When `subkey` or `name` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { getValue } from "@neotales/win-registry/txiki";
 *
 * console.log(await getValue("HKCU", "Software\\MyApp", "Theme"));
 * ```
 */
export const getValue: (root: RootKeyName, subkey: string, name?: string | null, options?: RegistryOptions) => Promise<RegValue | null> = api.getValue;

/**
 * Synchronously reads a typed registry value.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param name Value name, or `null`/omitted for the default value.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns The typed value, or `null` when the key or value is absent.
 * @throws {TypeError} When `subkey` or `name` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { getValueSync } from "@neotales/win-registry/txiki";
 *
 * console.log(getValueSync("HKCU", "Software\\MyApp", "Theme"));
 * ```
 */
export const getValueSync: (root: RootKeyName, subkey: string, name?: string | null, options?: RegistryOptions) => RegValue | null= api.getValueSync;

/**
 * Reports whether a Windows Registry backend is available in the current runtime.
 *
 * @returns `true` when registry operations are supported on the current runtime (alias of {@linkcode isRegistryAvailable}).
 * @example
 * ```ts
 * import { isAvailable } from "@neotales/win-registry/txiki";
 *
 * if (isAvailable()) {
 *   console.log("Registry operations are supported.");
 * }
 * ```
 */
export const isAvailable: () => boolean = api.isAvailable;

/**
 * Reports whether a Windows Registry backend is available in the current runtime.
 *
 * @returns `true` when registry operations are supported on the current runtime.
 * @example
 * ```ts
 * import { isRegistryAvailable } from "@neotales/win-registry/txiki";
 *
 * if (isRegistryAvailable()) {
 *   console.log("Registry operations are supported.");
 * }
 * ```
 */
export const isRegistryAvailable: () => boolean = api.isRegistryAvailable;

/**
 * Asynchronously lists immediate subkey names under `subkey`.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns The immediate subkey names.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { listKeys } from "@neotales/win-registry/txiki";
 *
 * console.log(await listKeys("HKCU", "Software"));
 * ```
 */
export const listKeys: (root: RootKeyName, subkey: string, options?: RegistryOptions) => Promise<string[]> = api.listKeys;

/**
 * Synchronously lists immediate subkey names under `subkey`.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns The immediate subkey names.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { listKeysSync } from "@neotales/win-registry/txiki";
 *
 * console.log(listKeysSync("HKCU", "Software"));
 * ```
 */
export const listKeysSync: (root: RootKeyName, subkey: string, options?: RegistryOptions) => string[]= api.listKeysSync;

/**
 * Asynchronously enumerates all values attached to `subkey`.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns The named typed values stored under `subkey`.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { listValues } from "@neotales/win-registry/txiki";
 *
 * console.log(await listValues("HKCU", "Software\\MyApp"));
 * ```
 */
export const listValues: (root: RootKeyName, subkey: string, options?: RegistryOptions) => Promise<NamedRegValue[]> = api.listValues;

/**
 * Synchronously enumerates all values attached to `subkey`.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns The named typed values stored under `subkey`.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { listValuesSync } from "@neotales/win-registry/txiki";
 *
 * console.log(listValuesSync("HKCU", "Software\\MyApp"));
 * ```
 */
export const listValuesSync: (root: RootKeyName, subkey: string, options?: RegistryOptions) => NamedRegValue[]= api.listValuesSync;

/**
 * Asynchronously opens an existing registry key.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional access rights preset and registry view.
 * @returns The opened key; close it (or use `using`) when done.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With `.code` `"VAEL_WIN32_NOT_FOUND"` when the key does not exist, or another `VAEL_WIN32_*` code on backend failures.
 * @example
 * ```ts
 * import { openKey } from "@neotales/win-registry/txiki";
 *
 * using key = await openKey("HKCU", "Software\\MyApp");
 * console.log(key.path);
 * ```
 */
export const openKey: (root: RootKeyName, subkey: string, options?: OpenKeyOptions) => Promise<RegistryKey> = api.openKey;

/**
 * Synchronously opens an existing registry key.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional access rights preset and registry view.
 * @returns The opened key; close it (or use `using`) when done.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With `.code` `"VAEL_WIN32_NOT_FOUND"` when the key does not exist, or another `VAEL_WIN32_*` code on backend failures.
 * @example
 * ```ts
 * import { openKeySync } from "@neotales/win-registry/txiki";
 *
 * using key = openKeySync("HKCU", "Software\\MyApp");
 * console.log(key.path);
 * ```
 */
export const openKeySync: (root: RootKeyName, subkey: string, options?: OpenKeyOptions) => RegistryKey = api.openKeySync;

/**
 * Windows Registry API facade bound to this entrypoint's backend.
 *
 * Exposes the predefined root keys (`HKCR`, `HKCU`, `HKLM`, `HKU`, `HKPD`, `HKCC`) plus the `openKey`, `createKey`, and `deleteKey` operations. Root key properties return fresh handles each time and never need closing.
 *
 * @throws {RegistryError} From `openKey`/`createKey`/`deleteKey` with a `VAEL_WIN32_*` code on backend failures, and {TypeError} when a path argument is not a string or contains NUL.
 * @example
 * ```ts
 * import { Registry } from "@neotales/win-registry/txiki";
 *
 * using key = Registry.openKey("HKCU\\Software");
 * console.log(key.getSubKeyNames());
 * ```
 */
export const Registry: {
  readonly HKCR: Key;
  readonly HKCU: Key;
  readonly HKLM: Key;
  readonly HKU: Key;
  readonly HKPD: Key;
  readonly HKCC: Key;
  openKey: {
    (path: string, access?: number): Key;
    (key: Key, path: string, access?: number): Key;
  };
  createKey: {
    (path: string, access?: number): Key;
    (key: Key, path: string, access?: number): Key;
  };
  deleteKey: {
    (path: string): void;
    (key: Key, path: string): void;
  };
} = api.Registry;

export { RegistryKey } from "./registry_core.ts";
/**
 * Asynchronously creates/opens `subkey` and writes a typed registry value.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param name Value name, or `null`/omitted for the default value.
 * @param value The typed value to write (`{ type, value }`).
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @throws {TypeError} When `subkey` or `name` is not a string or contains a NUL character.
 * @throws {RangeError} When a `dword` value is not an integer in `0..0xFFFFFFFF`, or a `qword` value is not a bigint in `0n..0xFFFFFFFFFFFFFFFFn`.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { setValue } from "@neotales/win-registry/txiki";
 *
 * await setValue("HKCU", "Software\\MyApp", "Theme", { type: "sz", value: "dark" });
 * ```
 */
export const setValue: (root: RootKeyName, subkey: string, name: string | null | undefined, value: RegValue, options?: RegistryOptions) => Promise<void> = api.setValue;

/**
 * Synchronously creates/opens `subkey` and writes a typed registry value.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param name Value name, or `null`/omitted for the default value.
 * @param value The typed value to write (`{ type, value }`).
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @throws {TypeError} When `subkey` or `name` is not a string or contains a NUL character.
 * @throws {RangeError} When a `dword` value is not an integer in `0..0xFFFFFFFF`, or a `qword` value is not a bigint in `0n..0xFFFFFFFFFFFFFFFFn`.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { setValueSync } from "@neotales/win-registry/txiki";
 *
 * setValueSync("HKCU", "Software\\MyApp", "Theme", { type: "sz", value: "dark" });
 * ```
 */
export const setValueSync: (root: RootKeyName, subkey: string, name: string | null | undefined, value: RegValue, options?: RegistryOptions) => void= api.setValueSync;

/**
 * Asynchronously queries subkey/value counts and metadata for `subkey`.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns Key statistics for `subkey`.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { statKey } from "@neotales/win-registry/txiki";
 *
 * console.log(await statKey("HKCU", "Software\\MyApp"));
 * ```
 */
export const statKey: (root: RootKeyName, subkey: string, options?: RegistryOptions) => Promise<KeyStat> = api.statKey;

/**
 * Synchronously queries subkey/value counts and metadata for `subkey`.
 *
 * @param root Predefined root hive name (`"HKCU"`, `"HKLM"`, …).
 * @param subkey Subkey path relative to `root`.
 * @param options Optional registry view (`"default"` | `"64"` | `"32"`).
 * @returns Key statistics for `subkey`.
 * @throws {TypeError} When `root` or `subkey` is not a string or contains a NUL character.
 * @throws {RegistryError} With a `VAEL_WIN32_*` code on backend failures (for example `VAEL_WIN32_ACCESS_DENIED`, `VAEL_WIN32_NOT_FOUND`, or `VAEL_UNSUPPORTED_PLATFORM` on non-Windows hosts).
 * @example
 * ```ts
 * import { statKeySync } from "@neotales/win-registry/txiki";
 *
 * console.log(statKeySync("HKCU", "Software\\MyApp"));
 * ```
 */
export const statKeySync: (root: RootKeyName, subkey: string, options?: RegistryOptions) => KeyStat= api.statKeySync;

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
