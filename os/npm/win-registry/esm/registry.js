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
 * import { createKey } from "@neotales/win-registry/registry";
 *
 * const { key, created } = await createKey("HKCU", "Software\\MyApp");
 * console.log(created, key.path);
 * key.close();
 * ```
 */
export const createKey = api.createKey;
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
 * import { createKeySync } from "@neotales/win-registry/registry";
 *
 * const { key, created } = createKeySync("HKCU", "Software\\MyApp");
 * console.log(created, key.path);
 * key.close();
 * ```
 */
export const createKeySync = api.createKeySync;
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
 * import { deleteKey } from "@neotales/win-registry/registry";
 *
 * console.log(await deleteKey("HKCU", "Software\\MyApp"));
 * ```
 */
export const deleteKey = api.deleteKey;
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
 * import { deleteKeySync } from "@neotales/win-registry/registry";
 *
 * console.log(deleteKeySync("HKCU", "Software\\MyApp"));
 * ```
 */
export const deleteKeySync = api.deleteKeySync;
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
 * import { deleteTree } from "@neotales/win-registry/registry";
 *
 * console.log(await deleteTree("HKCU", "Software\\MyApp"));
 * ```
 */
export const deleteTree = api.deleteTree;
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
 * import { deleteTreeSync } from "@neotales/win-registry/registry";
 *
 * console.log(deleteTreeSync("HKCU", "Software\\MyApp"));
 * ```
 */
export const deleteTreeSync = api.deleteTreeSync;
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
 * import { deleteValue } from "@neotales/win-registry/registry";
 *
 * console.log(await deleteValue("HKCU", "Software\\MyApp", "Theme"));
 * ```
 */
export const deleteValue = api.deleteValue;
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
 * import { deleteValueSync } from "@neotales/win-registry/registry";
 *
 * console.log(deleteValueSync("HKCU", "Software\\MyApp", "Theme"));
 * ```
 */
export const deleteValueSync = api.deleteValueSync;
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
 * import { getValue } from "@neotales/win-registry/registry";
 *
 * console.log(await getValue("HKCU", "Software\\MyApp", "Theme"));
 * ```
 */
export const getValue = api.getValue;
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
 * import { getValueSync } from "@neotales/win-registry/registry";
 *
 * console.log(getValueSync("HKCU", "Software\\MyApp", "Theme"));
 * ```
 */
export const getValueSync = api.getValueSync;
/**
 * Reports whether a Windows Registry backend is available in the current runtime.
 *
 * @returns `true` when registry operations are supported on the current runtime (alias of {@linkcode isRegistryAvailable}).
 * @example
 * ```ts
 * import { isAvailable } from "@neotales/win-registry/registry";
 *
 * if (isAvailable()) {
 *   console.log("Registry operations are supported.");
 * }
 * ```
 */
export const isAvailable = api.isAvailable;
/**
 * Reports whether a Windows Registry backend is available in the current runtime.
 *
 * @returns `true` when registry operations are supported on the current runtime.
 * @example
 * ```ts
 * import { isRegistryAvailable } from "@neotales/win-registry/registry";
 *
 * if (isRegistryAvailable()) {
 *   console.log("Registry operations are supported.");
 * }
 * ```
 */
export const isRegistryAvailable = api.isRegistryAvailable;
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
 * import { listKeys } from "@neotales/win-registry/registry";
 *
 * console.log(await listKeys("HKCU", "Software"));
 * ```
 */
export const listKeys = api.listKeys;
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
 * import { listKeysSync } from "@neotales/win-registry/registry";
 *
 * console.log(listKeysSync("HKCU", "Software"));
 * ```
 */
export const listKeysSync = api.listKeysSync;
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
 * import { listValues } from "@neotales/win-registry/registry";
 *
 * console.log(await listValues("HKCU", "Software\\MyApp"));
 * ```
 */
export const listValues = api.listValues;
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
 * import { listValuesSync } from "@neotales/win-registry/registry";
 *
 * console.log(listValuesSync("HKCU", "Software\\MyApp"));
 * ```
 */
export const listValuesSync = api.listValuesSync;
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
 * import { openKey } from "@neotales/win-registry/registry";
 *
 * using key = await openKey("HKCU", "Software\\MyApp");
 * console.log(key.path);
 * ```
 */
export const openKey = api.openKey;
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
 * import { openKeySync } from "@neotales/win-registry/registry";
 *
 * using key = openKeySync("HKCU", "Software\\MyApp");
 * console.log(key.path);
 * ```
 */
export const openKeySync = api.openKeySync;
/**
 * Windows Registry API facade bound to this entrypoint's backend.
 *
 * Exposes the predefined root keys (`HKCR`, `HKCU`, `HKLM`, `HKU`, `HKPD`, `HKCC`) plus the `openKey`, `createKey`, and `deleteKey` operations. Root key properties return fresh handles each time and never need closing.
 *
 * @throws {RegistryError} From `openKey`/`createKey`/`deleteKey` with a `VAEL_WIN32_*` code on backend failures, and {TypeError} when a path argument is not a string or contains NUL.
 * @example
 * ```ts
 * import { Registry } from "@neotales/win-registry/registry";
 *
 * using key = Registry.openKey("HKCU\\Software");
 * console.log(key.getSubKeyNames());
 * ```
 */
export const Registry = api.Registry;
export { RegistryKey } from "./registry_core.js";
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
 * import { setValue } from "@neotales/win-registry/registry";
 *
 * await setValue("HKCU", "Software\\MyApp", "Theme", { type: "sz", value: "dark" });
 * ```
 */
export const setValue = api.setValue;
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
 * import { setValueSync } from "@neotales/win-registry/registry";
 *
 * setValueSync("HKCU", "Software\\MyApp", "Theme", { type: "sz", value: "dark" });
 * ```
 */
export const setValueSync = api.setValueSync;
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
 * import { statKey } from "@neotales/win-registry/registry";
 *
 * console.log(await statKey("HKCU", "Software\\MyApp"));
 * ```
 */
export const statKey = api.statKey;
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
 * import { statKeySync } from "@neotales/win-registry/registry";
 *
 * console.log(statKeySync("HKCU", "Software\\MyApp"));
 * ```
 */
export const statKeySync = api.statKeySync;
