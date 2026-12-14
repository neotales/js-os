/**
 * Pure shared Windows Registry implementation (driver injected by each runtime subpath).
 *
 * @module
 */
import type { Key, KeyInfo, KeyStat, NamedRegValue, RegistryBackend, RegValue, RootKeyName } from "./types.js";
export { RegistryError } from "./registry_error.js";
export declare function rootNameForHkey(hkey: bigint): RootKeyName;
export declare function regValueToRaw(value: RegValue): {
    type: number;
    data: Uint8Array;
};
export declare function rawToRegValue(type: number, data: Uint8Array): RegValue;
export declare function wrapDriver(driver: RegistryBackend): RegistryBackend;
/** Adapts `vael:win32/registry` (object keys) to the bigint-handle backend contract. */
/**
 * Lazy driver provider for the pure registry core.
 *
 * Each runtime subpath binds exactly one provider via `createRegistryApi`;
 * the driver is resolved on first use and cached per API instance
 * (bind-once, zero module-global driver state).
 */
export interface RegistryDriverProvider {
    /** Reports whether a driver can be used on this host. */
    isAvailable(): boolean;
    /** Resolves the synchronous driver (throws when sync is unsupported). */
    getDriverSync(): RegistryBackend;
    /** Resolves the driver, loading async-only backends when needed. */
    getDriverAsync(): Promise<RegistryBackend>;
}
/**
 * Per-instance driver context carried by keys created through one
 * `createRegistryApi` instance. Directly constructed `RegistryKey`s have
 * no context and stay unsupported (the pre-existing behaviour).
 *
 * @internal
 */
export interface RegistryKeyDriverContext {
    /** Returns the owning API instance's driver, resolving it on first use. */
    drv(): RegistryBackend;
    /** Whether the owning API instance has resolved a supported driver. */
    isSupported(): boolean;
    /** Whether the owning API instance's driver is still the unsupported stub. */
    isUnsupportedDriver(): boolean;
    /** Creates a key bound to the same per-instance driver context. */
    makeKey(handle: bigint, path: string, created?: boolean): RegistryKey;
}
/**
 * A handle to an opened or created Windows Registry key with convenience
 * helpers for reading and writing values.
 *
 * Keys hold native Windows handles, so prefer `using` (explicit resource
 * management) to release them at the end of the lexical scope. Predefined root
 * keys such as `Registry.HKCU` do not need closing.
 *
 * @example Usage
 * ```ts
 * import { Registry } from "@neotales/win-registry";
 *
 * using key = Registry.createKey("HKCU\\Software\\MyApp");
 *
 * key.setString("Theme", "dark");
 * key.setInt32("LaunchCount", 3);
 *
 * console.log(key.getString("Theme"));
 * ```
 */
export declare class RegistryKey implements Key {
    #private;
    /**
     * Implements explicit resource management so keys work with `using`.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software");
     * // key.close() is called automatically at the end of the scope.
     * ```
     */
    [Symbol.dispose]: () => void;
    /**
     * Creates a {@linkcode RegistryKey} from a native handle.
     *
     * @param handle The native registry key handle.
     * @param path The full registry path of the key.
     * @param created Whether the key was newly created rather than opened.
    * @example
    * ```ts
    * import { RegistryKey } from "@neotales/win-registry";
    *
    * const key = new RegistryKey(0n, "HKCU\\Software\\MyApp");
    * console.log(key.path);
    * ```
     */
    constructor(handle: bigint, path: string, created?: boolean);
    /**
     * The full registry path of this key.
     *
     * @returns The full registry path, for example `"HKCU\\Software\\MyApp"`.
     */
    get path(): string;
    /**
     * Whether this key was newly created rather than opened.
     *
     * @returns `true` when the key was created by {@linkcode RegistryKey.createKey}.
     */
    get created(): boolean;
    /**
     * Whether this key has been closed.
     *
     * @returns `true` after {@linkcode close} on an owned key. Predefined root
     * keys are never closed because closing them is a no-op.
     */
    get closed(): boolean;
    /**
     * Checks whether the underlying native handle is null.
     *
     * @returns `true` when the key does not reference a valid native handle.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software");
     * console.log(key.isNull());
     * ```
     */
    isNull(): boolean;
    /**
     * Returns the underlying native handle for use with lower-level APIs.
     *
     * @returns The native registry key handle.
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
    * @example
    * ```ts
    * import { Registry } from "@neotales/win-registry";
    *
    * using key = Registry.openKey("HKCU\\Software\\MyApp");
    * console.log(key.unwrap());
    * ```
     */
    unwrap(): bigint;
    /**
     * Closes the key and releases its native handle. Closing predefined root
     * keys is a no-op. Using a closed key throws {@linkcode RegistryError}.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * const key = Registry.openKey("HKCU\\Software");
     * try {
     *   console.log(key.getValueNames());
     * } finally {
     *   key.close();
     * }
     * ```
     */
    close(): void;
    /**
     * Opens a child key relative to this key.
     *
     * @param path The relative child key path.
     * @param access The requested access rights. Defaults to `Rights.READ`.
     * @returns The opened child key.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using software = Registry.openKey("HKCU\\Software");
     * using myApp = software.openKey("MyApp");
     *
     * console.log(myApp.getString("Theme"));
     * ```
    * @throws {TypeError} When `path`/`name` is not a string or contains a NUL character.
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    openKey(path: string, access?: number): Key;
    /**
     * Creates a child key relative to this key, or opens it when it already
     * exists.
     *
     * @param path The relative child key path.
     * @param access The requested access rights. Defaults to `Rights.ALL_ACCESS`.
     * @returns The created or opened child key.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using software = Registry.openKey("HKCU\\Software", Rights.ALL_ACCESS);
     * using myApp = software.createKey("MyApp");
     *
     * console.log(myApp.created);
     * ```
    * @throws {TypeError} When `path`/`name` is not a string or contains a NUL character.
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    createKey(path: string, access?: number): Key;
    /**
     * Deletes a child key of this key.
     *
     * @param name The name of the child key to delete.
     * @returns `true` on success, `false` when the deletion failed.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using software = Registry.openKey("HKCU\\Software");
     * console.log(software.deleteKey("MyApp"));
     * ```
    * @throws {TypeError} When `path`/`name` is not a string or contains a NUL character.
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    deleteKey(name: string): boolean;
    /**
     * Deletes a value from this key.
     *
     * @param name The name of the value to delete.
     * @returns `true` on success, `false` when the deletion failed.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software\\MyApp");
     * console.log(key.deleteValue("Theme"));
     * ```
    * @throws {TypeError} When `path`/`name` is not a string or contains a NUL character.
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    deleteValue(name: string): boolean;
    /**
     * Deletes a child key and all of its descendants recursively.
     *
     * @param name The name of the child key to delete.
     * @returns `true` when a key tree was deleted, `false` when absent.
     * @throws {RegistryError} With `.code` `"VAEL_WIN32_ACCESS_DENIED"` /
     *   `"VAEL_WIN32_SYSTEM"` on any non-not-found failure (never swallowed).
    * @example
    * ```ts
    * import { Registry } from "@neotales/win-registry";
    *
    * using key = Registry.openKey("HKCU\\Software\\MyApp");
    * console.log(key.deleteTree("MyApp"));
    * ```
     */
    deleteTree(name: string): boolean;
    /**
     * Returns summary information about this key, such as subkey and value
     * counts and the last write time.
     *
     * @returns Key statistics as a {@linkcode KeyInfo} object.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software\\MyApp");
     * const info = key.stat();
     * console.log(info.subKeyCount, info.valueCount);
     * ```
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    stat(): KeyInfo;
    /**
     * Enumerates the names of all subkeys of this key.
     *
     * @param n Optional maximum number of names to return.
     * @returns An array of subkey names.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software");
     * console.log(key.getSubKeyNames());
     * ```
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    getSubKeyNames(n?: number): string[];
    /**
     * Enumerates the names of all values stored under this key.
     *
     * @param n Optional maximum number of names to return.
     * @returns An array of value names.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software\\MyApp");
     * console.log(key.getValueNames());
     * ```
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    getValueNames(n?: number): string[];
    /**
     * Reads a raw value together with its registry type.
     *
     * @param name The name of the value to read.
     * @param buffer Optional buffer to receive the data instead of allocating a
     * new one. Must be at least as large as the stored value.
     * @returns The raw value data and its {@linkcode Types} constant.
     * @throws {RegistryError} If the value does not exist.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software\\MyApp");
     * const { data, type } = key.getValue("LaunchCount");
     * console.log(type, data.byteLength);
     * ```
     */
    getValue(name: string, buffer?: Uint8Array): {
        data: Uint8Array;
        type: number;
    } | null;
    /**
     * Reads a `REG_SZ` or `REG_EXPAND_SZ` value as a string.
     *
     * @param name The name of the value to read.
     * @returns The decoded string value.
     * @throws {RegistryError} If the value is missing or not a string type.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion");
     * console.log(key.getString("ProductName"));
     * ```
     */
    getString(name: string): string;
    /**
     * Reads a `REG_MULTI_SZ` value as an array of strings.
     *
     * @param name The name of the value to read.
     * @returns The decoded string list.
     * @throws {RegistryError} If the value is missing or not `REG_MULTI_SZ`.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software\\MyApp");
     * console.log(key.getMultiString("RecentFiles"));
     * ```
     */
    getMultiString(name: string): string[];
    /**
     * Reads a `REG_DWORD` (32-bit) value as a number.
     *
     * A DWORD is an unsigned 32-bit integer stored in exactly four bytes. It maps
     * to JavaScript's `number` type via {@linkcode RegistryKey.setInt32}.
     *
     * @param name The name of the value to read.
     * @returns The 32-bit value.
     * @throws {RegistryError} If the value is missing or not a DWORD type.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software\\MyApp");
     * console.log(key.getInt32("LaunchCount"));
     * ```
     */
    getInt32(name: string): number;
    /**
   * Unsigned alias of {@linkcode getInt32} (`REG_DWORD` is unsigned).
   *
   * @param name The name of the value to read.
   * @returns The unsigned 32-bit value.
   * @throws {TypeError} When `name`/`path` is not a string or contains a NUL character.
   * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
   * @example
   * ```ts
   * import { Registry } from "@neotales/win-registry";
   *
   * using key = Registry.openKey("HKCU\\Software\\MyApp");
   * console.log(key.getUint32("LaunchCount"));
   * ```
     */
    getUint32(name: string): number;
    /**
     * Reads a `REG_QWORD` (64-bit) value as a bigint.
     *
     * A QWORD is an unsigned 64-bit integer stored in exactly eight bytes. It is
     * too large for `number`, so it maps to JavaScript's `bigint` type via
     * {@linkcode RegistryKey.setInt64}.
     *
     * @param name The name of the value to read.
     * @returns The 64-bit value.
     * @throws {RegistryError} If the value is missing or not `REG_QWORD`.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software\\MyApp");
     * console.log(key.getInt64("Timestamp"));
     * ```
     */
    getInt64(name: string): bigint;
    /**
   * Unsigned alias of {@linkcode getInt64} (`REG_QWORD` is unsigned).
   *
   * @param name The name of the value to read.
   * @returns The unsigned 64-bit value.
   * @throws {TypeError} When `name`/`path` is not a string or contains a NUL character.
   * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
   * @example
   * ```ts
   * import { Registry } from "@neotales/win-registry";
   *
   * using key = Registry.openKey("HKCU\\Software\\MyApp");
   * console.log(key.getUint64("Timestamp"));
   * ```
     */
    getUint64(name: string): bigint;
    /**
     * Reads a `REG_BINARY` value as a byte array.
     *
     * @param name The name of the value to read.
     * @returns The raw bytes of the value.
     * @throws {RegistryError} If the value is missing or not `REG_BINARY`.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software\\MyApp");
     * console.log(key.getBinary("State"));
     * ```
     */
    getBinary(name: string): Uint8Array;
    /**
     * Writes raw value data with an explicit {@linkcode Types} constant. Prefer
     * the typed helpers such as {@linkcode RegistryKey.setString} and
     * {@linkcode RegistryKey.setInt32} when the type is known.
     *
     * @param name The name of the value to write.
     * @param data The encoded value data.
     * @param type The registry value type.
     *
     * @example Usage
     * ```ts
     * import { Registry, Types } from "@neotales/win-registry";
     *
     * using key = Registry.createKey("HKCU\\Software\\MyApp");
     * key.setValue("Flag", new Uint8Array([1, 0, 0, 0]), Types.DWORD);
     * ```
    * @throws {TypeError} When `name`/`path` is not a string or contains a NUL character.
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    setValue(name: string, data: Uint8Array, type: number): void;
    /**
     * Writes a string as a `REG_SZ` value.
     *
     * @param name The name of the value to write.
     * @param value The string value.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.createKey("HKCU\\Software\\MyApp");
     * key.setString("Theme", "dark");
     * ```
    * @throws {TypeError} When `name`/`path` is not a string or contains a NUL character.
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    setString(name: string, value: string): void;
    /**
     * Writes a string containing environment-variable references such as
     * `%USERPROFILE%` as a `REG_EXPAND_SZ` value.
     *
     * @param name The name of the value to write.
     * @param value The unexpanded string value.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.createKey("HKCU\\Software\\MyApp");
     * key.setExpandString("Logs", "%USERPROFILE%\\AppData\\Local\\MyApp\\logs");
     * ```
    * @throws {TypeError} When `name`/`path` is not a string or contains a NUL character.
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    setExpandString(name: string, value: string): void;
    /**
     * Writes an array of strings as a `REG_MULTI_SZ` value.
     *
     * @param name The name of the value to write.
     * @param value The list of strings.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.createKey("HKCU\\Software\\MyApp");
     * key.setMultiString("RecentFiles", ["a.txt", "b.txt"]);
     * ```
    * @throws {TypeError} When `name`/`path` is not a string or contains a NUL character.
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    setMultiString(name: string, value: string[]): void;
    /**
     * Writes raw bytes as a `REG_BINARY` value.
     *
     * @param name The name of the value to write.
     * @param data The bytes to write.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.createKey("HKCU\\Software\\MyApp");
     * key.setBinary("State", new Uint8Array([1, 2, 3, 4]));
     * ```
    * @throws {TypeError} When `name`/`path` is not a string or contains a NUL character.
    * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
     */
    setBinary(name: string, data: Uint8Array): void;
    /**
     * Writes a 32-bit integer as a `REG_DWORD` value.
     *
     * A DWORD is an unsigned 32-bit integer stored in exactly four bytes and maps
     * to JavaScript's `number` type. Read it back with
     * {@linkcode RegistryKey.getInt32}.
     *
     * @param name The name of the value to write.
     * @param value The 32-bit integer value.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.createKey("HKCU\\Software\\MyApp");
     * key.setInt32("LaunchCount", 3); // REG_DWORD
     * ```
    * @throws {RangeError} When `value` is not an integer in `0..0xFFFFFFFF`.
     */
    setInt32(name: string, value: number): void;
    /**
   * Unsigned alias of {@linkcode setInt32}.
   *
   * @param name The name of the value to write.
   * @param value The unsigned 32-bit integer value.
   * @throws {RangeError} When `value` is not an integer in `0..0xFFFFFFFF`.
   * @throws {TypeError} When `name`/`path` is not a string or contains a NUL character.
   * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
   * @example
   * ```ts
   * import { Registry } from "@neotales/win-registry";
   *
   * using key = Registry.openKey("HKCU\\Software\\MyApp");
   * key.setUint32("LaunchCount", 3);
   * ```
     */
    setUint32(name: string, value: number): void;
    /**
     * Writes a 64-bit integer as a `REG_QWORD` value.
     *
     * A QWORD is an unsigned 64-bit integer stored in exactly eight bytes. It
     * exceeds `Number.MAX_SAFE_INTEGER`, so it maps to JavaScript's `bigint`
     * type. Read it back with {@linkcode RegistryKey.getInt64}.
     *
     * @param name The name of the value to write.
     * @param value The 64-bit integer value.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.createKey("HKCU\\Software\\MyApp");
     * key.setInt64("Timestamp", 9007199254740993n); // REG_QWORD
     * ```
    * @throws {RangeError} When `value` is not a bigint in `0n..0xFFFFFFFFFFFFFFFFn`.
     */
    setInt64(name: string, value: bigint): void;
    /**
   * Unsigned alias of {@linkcode setInt64}.
   *
   * @param name The name of the value to write.
   * @param value The unsigned 64-bit integer value.
   * @throws {RangeError} When `value` is outside `0n..0xFFFFFFFFFFFFFFFFn`.
   * @throws {TypeError} When `name`/`path` is not a string or contains a NUL character.
   * @throws {RegistryError} With a `VAEL_WIN32_*` code when the key is closed or the native call fails.
   * @example
   * ```ts
   * import { Registry } from "@neotales/win-registry";
   *
   * using key = Registry.openKey("HKCU\\Software\\MyApp");
   * key.setUint64("Timestamp", 9007199254740993n);
   * ```
     */
    setUint64(name: string, value: bigint): void;
}
/** Options accepted by the top-level `vael:win32/registry`-style helpers. */
export interface RegistryOptions {
    /** WOW64 registry view selector. */
    view?: "default" | "64" | "32";
}
/** Options accepted by top-level `openKey` / `createKey`. */
export interface OpenKeyOptions extends RegistryOptions {
    /** Access rights preset or numeric mask. Defaults to read access. */
    rights?: "read" | "write" | "all-access" | number;
}
/** Result of `createKey` / `createKeySync`. */
export interface CreateKeyResult {
    /** The opened or created key. */
    key: RegistryKey;
    /** Whether the key was newly created (rather than already existing). */
    created: boolean;
}
type RegistryApi = {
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
};
/** Public registry API returned by {@linkcode createRegistryApi}. */
export interface RegistryCoreApi {
    createKey: (root: RootKeyName, subkey: string, options?: OpenKeyOptions) => Promise<CreateKeyResult>;
    createKeySync: (root: RootKeyName, subkey: string, options?: OpenKeyOptions) => CreateKeyResult;
    deleteKey: (root: RootKeyName, subkey: string, options?: RegistryOptions) => Promise<boolean>;
    deleteKeySync: (root: RootKeyName, subkey: string, options?: RegistryOptions) => boolean;
    deleteTree: (root: RootKeyName, subkey: string, options?: RegistryOptions) => Promise<boolean>;
    deleteTreeSync: (root: RootKeyName, subkey: string, options?: RegistryOptions) => boolean;
    deleteValue: (root: RootKeyName, subkey: string, name?: string | null, options?: RegistryOptions) => Promise<boolean>;
    deleteValueSync: (root: RootKeyName, subkey: string, name?: string | null, options?: RegistryOptions) => boolean;
    getValue: (root: RootKeyName, subkey: string, name?: string | null, options?: RegistryOptions) => Promise<RegValue | null>;
    getValueSync: (root: RootKeyName, subkey: string, name?: string | null, options?: RegistryOptions) => RegValue | null;
    isAvailable: () => boolean;
    isRegistryAvailable: () => boolean;
    listKeys: (root: RootKeyName, subkey: string, options?: RegistryOptions) => Promise<string[]>;
    listKeysSync: (root: RootKeyName, subkey: string, options?: RegistryOptions) => string[];
    listValues: (root: RootKeyName, subkey: string, options?: RegistryOptions) => Promise<NamedRegValue[]>;
    listValuesSync: (root: RootKeyName, subkey: string, options?: RegistryOptions) => NamedRegValue[];
    openKey: (root: RootKeyName, subkey: string, options?: OpenKeyOptions) => Promise<RegistryKey>;
    openKeySync: (root: RootKeyName, subkey: string, options?: OpenKeyOptions) => RegistryKey;
    Registry: RegistryApi;
    RegistryKey: typeof RegistryKey;
    setValue: (root: RootKeyName, subkey: string, name: string | null | undefined, value: RegValue, options?: RegistryOptions) => Promise<void>;
    setValueSync: (root: RootKeyName, subkey: string, name: string | null | undefined, value: RegValue, options?: RegistryOptions) => void;
    statKey: (root: RootKeyName, subkey: string, options?: RegistryOptions) => Promise<KeyStat>;
    statKeySync: (root: RootKeyName, subkey: string, options?: RegistryOptions) => KeyStat;
}
/**
 * Creates the registry API bound to a lazy driver provider.
 *
 * Each call creates fully isolated per-instance state: `isSupported`,
 * `driver`, and `driverProbed` live in this closure, every returned
 * function closes over its own provider, and every key handed out
 * (`openKey`, `createKey`, `Registry.*`) is registered with this
 * instance's driver context. Importing several
 * runtime subpaths in one process therefore never cross-talks: the
 * first subpath imported cannot poison the others.
 *
 * @internal
 */
export declare function createRegistryApi(provider: RegistryDriverProvider): RegistryCoreApi;
