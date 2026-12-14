/**
 * Pure shared Windows Registry implementation (driver injected by each runtime subpath).
 *
 * @module
 */
var __classPrivateFieldSet = (this && this.__classPrivateFieldSet) || function (receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
};
var __classPrivateFieldGet = (this && this.__classPrivateFieldGet) || function (receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
};
var _RegistryKey_instances, _a, _RegistryKey_handle, _RegistryKey_path, _RegistryKey_created, _RegistryKey_closed, _RegistryKey_context, _RegistryKey_drv, _RegistryKey_supported, _RegistryKey_unsupportedDriver, _RegistryKey_makeKey, _RegistryKey_isPredefined, _RegistryKey_ensureOpen, _RegistryKey_requireValue;
import { RegistryError } from "./registry_error.js";
import { dwordFromBytes, fileTimeToUnixMs, qwordFromBytes, writeU32, writeU64 } from "./binary.js";
import { assertRegistryName, ERROR_ACCESS_DENIED, ERROR_FILE_NOT_FOUND, HKEY_CLASSES_ROOT, HKEY_CURRENT_CONFIG, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, HKEY_PERFORMANCE_DATA, HKEY_USERS, multiStringToWide, parseRegistryPath, Rights, stringToWide, Types, wideToMultiString, wideToString, } from "./types.js";
export { RegistryError } from "./registry_error.js";
const unsupportedDriver = {
    openKey(_hkey, _subKey, _access) {
        RegistryError.throwUnsupported();
    },
    createKey(_hkey, _subKey, _access) {
        RegistryError.throwUnsupported();
    },
    deleteKey(_hkey, _subKey) {
        RegistryError.throwUnsupported();
    },
    deleteValue(_hkey, _value) {
        RegistryError.throwUnsupported();
    },
    enumKeyNames(_hkey, _index, _bufSize) {
        RegistryError.throwUnsupported();
    },
    enumValueNames(_hkey, _index, _bufSize) {
        RegistryError.throwUnsupported();
    },
    queryValue(_hkey, _value) {
        RegistryError.throwUnsupported();
    },
    queryInfoKey(_hkey) {
        RegistryError.throwUnsupported();
    },
    closeKey(_hkey) {
        RegistryError.throwUnsupported();
    },
    setValue(_hkey, _value, _type, _data) {
        RegistryError.throwUnsupported();
    },
};
// Per-key driver contexts, keyed by key instance. Keys handed out by a
// `createRegistryApi` instance are registered here with that instance's own
// context; directly constructed keys have no entry and stay unsupported.
// This replaces the former module-global driver: the map associates each
// key with its owning API instance and holds no shared driver state.
const keyDriverContexts = new WeakMap();
function bindKeyContext(key, ctx) {
    keyDriverContexts.set(key, ctx);
    return key;
}
// Lazy driver selection is per API instance (see `createRegistryApi`):
// zero top-level await and no eager dlopen. The first registry operation
// (or isRegistryAvailable) of an instance selects its backend via that
// instance's provider; there is no module-global driver state.
export function rootNameForHkey(hkey) {
    switch (hkey) {
        case HKEY_CLASSES_ROOT: return "HKCR";
        case HKEY_CURRENT_USER: return "HKCU";
        case HKEY_LOCAL_MACHINE: return "HKLM";
        case HKEY_USERS: return "HKU";
        case HKEY_PERFORMANCE_DATA: return "HKPD";
        case HKEY_CURRENT_CONFIG: return "HKCC";
        default: throw new RegistryError(`Unknown registry root handle: ${hkey}`, { code: "VAEL_WIN32_INVALID_ARGUMENT" });
    }
}
function hkeyForRootName(name) {
    switch (name) {
        case "HKCR": return HKEY_CLASSES_ROOT;
        case "HKCU": return HKEY_CURRENT_USER;
        case "HKLM": return HKEY_LOCAL_MACHINE;
        case "HKU": return HKEY_USERS;
        case "HKPD": return HKEY_PERFORMANCE_DATA;
        case "HKCC": return HKEY_CURRENT_CONFIG;
    }
}
export function regValueToRaw(value) {
    switch (value.type) {
        case "sz": return { type: Types.SZ, data: stringToWide(value.value) };
        case "expand-sz": return { type: Types.EXPAND_SZ, data: stringToWide(value.value) };
        case "multi-sz": return { type: Types.MULTI_SZ, data: multiStringToWide(value.value) };
        case "binary": return { type: Types.BINARY, data: value.value };
        case "dword": {
            if (!Number.isInteger(value.value) || value.value < 0 || value.value > 0xffffffff)
                throw new RangeError("dword value must be an integer in 0..0xFFFFFFFF");
            const data = new Uint8Array(4);
            writeU32(data, value.value);
            return { type: Types.DWORD, data };
        }
        case "qword": {
            if (typeof value.value !== "bigint" || value.value < 0n || value.value > 0xffffffffffffffffn)
                throw new RangeError("qword value must be a bigint in 0n..0xFFFFFFFFFFFFFFFFn");
            const data = new Uint8Array(8);
            writeU64(data, value.value);
            return { type: Types.QWORD, data };
        }
    }
}
export function rawToRegValue(type, data) {
    switch (type) {
        case Types.SZ: return { type: "sz", value: wideToString(data) };
        case Types.EXPAND_SZ: return { type: "expand-sz", value: wideToString(data) };
        case Types.MULTI_SZ: return { type: "multi-sz", value: wideToMultiString(data) };
        case Types.DWORD: return { type: "dword", value: dwordFromBytes(data) };
        case Types.DWORD_BIG_ENDIAN: return { type: "dword", value: dwordFromBytes(data, true) };
        case Types.QWORD: return { type: "qword", value: qwordFromBytes(data) };
        default: return { type: "binary", value: data.slice() };
    }
}
function wrapVaelRegistryError(error) {
    if (error instanceof RegistryError)
        return error;
    const code = error?.code;
    const message = error instanceof Error ? error.message : String(error);
    return new RegistryError(message, {
        code: typeof code === "string" ? code : "VAEL_WIN32_SYSTEM",
        cause: error instanceof Error ? error : undefined,
    });
}
export function wrapDriver(driver) {
    const wrap = (fn) => {
        try {
            return fn();
        }
        catch (error) {
            throw wrapVaelRegistryError(error);
        }
    };
    return {
        openKey: (h, sk, a) => wrap(() => driver.openKey(h, sk, a)),
        createKey: (h, sk, a) => wrap(() => driver.createKey(h, sk, a)),
        closeKey: (h) => wrap(() => driver.closeKey(h)),
        deleteKey: (h, sk) => wrap(() => driver.deleteKey(h, sk)),
        deleteValue: (h, v) => wrap(() => driver.deleteValue(h, v)),
        queryInfoKey: (h) => wrap(() => driver.queryInfoKey(h)),
        enumKeyNames: (h, i, n) => wrap(() => driver.enumKeyNames(h, i, n)),
        enumValueNames: (h, i, n) => wrap(() => driver.enumValueNames(h, i, n)),
        queryValue: (h, v) => wrap(() => driver.queryValue(h, v)),
        setValue: (h, v, t, d) => wrap(() => driver.setValue(h, v, t, d)),
    };
}
/**
 * Maps a Win32 delete status to a boolean, throwing coded errors for every
 * status other than success and `ERROR_FILE_NOT_FOUND`.
 *
 * @internal
 */
function deleteStatusToBoolean(operation, status) {
    if (status === 0)
        return true;
    if (status === ERROR_FILE_NOT_FOUND)
        return false;
    throw status === ERROR_ACCESS_DENIED
        ? new RegistryError(`${operation} failed with error code ${status}`, {
            code: "VAEL_WIN32_ACCESS_DENIED",
            status,
        })
        : RegistryError.fromStatus(operation, status);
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
export class RegistryKey {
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
    constructor(handle, path, created = false) {
        _RegistryKey_instances.add(this);
        _RegistryKey_handle.set(this, void 0);
        _RegistryKey_path.set(this, void 0);
        _RegistryKey_created.set(this, void 0);
        _RegistryKey_closed.set(this, false);
        __classPrivateFieldSet(this, _RegistryKey_handle, handle, "f");
        __classPrivateFieldSet(this, _RegistryKey_path, path, "f");
        __classPrivateFieldSet(this, _RegistryKey_created, created, "f");
    }
    /**
     * The full registry path of this key.
     *
     * @returns The full registry path, for example `"HKCU\\Software\\MyApp"`.
     */
    get path() {
        return __classPrivateFieldGet(this, _RegistryKey_path, "f");
    }
    /**
     * Whether this key was newly created rather than opened.
     *
     * @returns `true` when the key was created by {@linkcode RegistryKey.createKey}.
     */
    get created() {
        return __classPrivateFieldGet(this, _RegistryKey_created, "f");
    }
    /**
     * Whether this key has been closed.
     *
     * @returns `true` after {@linkcode close} on an owned key. Predefined root
     * keys are never closed because closing them is a no-op.
     */
    get closed() {
        return __classPrivateFieldGet(this, _RegistryKey_closed, "f");
    }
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
    isNull() {
        return !__classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_supported).call(this) || __classPrivateFieldGet(this, _RegistryKey_handle, "f") === 0n;
    }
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
    unwrap() {
        if (!__classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_supported).call(this))
            RegistryError.throwUnsupported();
        return __classPrivateFieldGet(this, _RegistryKey_handle, "f");
    }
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
    close() {
        if (__classPrivateFieldGet(this, _RegistryKey_closed, "f") || __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_isPredefined).call(this))
            return;
        __classPrivateFieldSet(this, _RegistryKey_closed, true, "f");
        if (!__classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_supported).call(this) && __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_unsupportedDriver).call(this))
            return;
        try {
            __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).closeKey(__classPrivateFieldGet(this, _RegistryKey_handle, "f"));
        }
        catch {
            // Idempotent cleanup: closing an unsupported or already-released
            // handle must never throw (also keeps [Symbol.dispose] safe).
        }
    }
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
    [(_RegistryKey_handle = new WeakMap(), _RegistryKey_path = new WeakMap(), _RegistryKey_created = new WeakMap(), _RegistryKey_closed = new WeakMap(), _RegistryKey_instances = new WeakSet(), _RegistryKey_context = function _RegistryKey_context() {
        return keyDriverContexts.get(this);
    }, _RegistryKey_drv = function _RegistryKey_drv() {
        const ctx = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_context).call(this);
        return ctx ? ctx.drv() : unsupportedDriver;
    }, _RegistryKey_supported = function _RegistryKey_supported() {
        const ctx = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_context).call(this);
        return ctx ? ctx.isSupported() : false;
    }, _RegistryKey_unsupportedDriver = function _RegistryKey_unsupportedDriver() {
        const ctx = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_context).call(this);
        return ctx ? ctx.isUnsupportedDriver() : true;
    }, _RegistryKey_makeKey = function _RegistryKey_makeKey(handle, path, created = false) {
        const ctx = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_context).call(this);
        return ctx ? ctx.makeKey(handle, path, created) : new _a(handle, path, created);
    }, Symbol.dispose)]() {
        this.close();
    }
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
    openKey(path, access = Rights.READ) {
        __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_ensureOpen).call(this);
        assertRegistryName("subkey path", path);
        const handle = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).openKey(__classPrivateFieldGet(this, _RegistryKey_handle, "f"), path, access);
        return __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_makeKey).call(this, handle, __classPrivateFieldGet(this, _RegistryKey_path, "f") ? `${__classPrivateFieldGet(this, _RegistryKey_path, "f")}\\${path}` : path);
    }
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
    createKey(path, access = Rights.ALL_ACCESS) {
        __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_ensureOpen).call(this);
        assertRegistryName("subkey path", path);
        const result = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).createKey(__classPrivateFieldGet(this, _RegistryKey_handle, "f"), path, access);
        return __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_makeKey).call(this, result.handle, __classPrivateFieldGet(this, _RegistryKey_path, "f") ? `${__classPrivateFieldGet(this, _RegistryKey_path, "f")}\\${path}` : path, result.created);
    }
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
    deleteKey(name) {
        __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_ensureOpen).call(this);
        assertRegistryName("subkey name", name);
        return deleteStatusToBoolean("RegDeleteKeyW", __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).deleteKey(__classPrivateFieldGet(this, _RegistryKey_handle, "f"), name));
    }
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
    deleteValue(name) {
        __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_ensureOpen).call(this);
        assertRegistryName("value name", name);
        return deleteStatusToBoolean("RegDeleteValueW", __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).deleteValue(__classPrivateFieldGet(this, _RegistryKey_handle, "f"), name));
    }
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
    deleteTree(name) {
        __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_ensureOpen).call(this);
        assertRegistryName("subkey name", name);
        let child;
        try {
            child = this.openKey(name, Rights.ALL_ACCESS);
        }
        catch (error) {
            if (error instanceof RegistryError && error.code === "VAEL_WIN32_NOT_FOUND")
                return false;
            throw error;
        }
        try {
            for (const sub of child.getSubKeyNames())
                child.deleteTree(sub);
        }
        finally {
            child.close();
        }
        return this.deleteKey(name);
    }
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
    stat() {
        __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_ensureOpen).call(this);
        const info = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).queryInfoKey(__classPrivateFieldGet(this, _RegistryKey_handle, "f"));
        return {
            subKeyCount: info.subKeyCount,
            maxSubKeyLength: info.maxSubKeyLength,
            valueCount: info.valueCount,
            maxValueNameLength: info.maxValueNameLength,
            maxValueLength: info.maxValueLength,
            lastWriteTime: info.lastWriteTime || undefined,
            lastWrittenUnixMs: fileTimeToUnixMs(info.lastWriteTime),
        };
    }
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
    getSubKeyNames(n) {
        __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_ensureOpen).call(this);
        const info = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).queryInfoKey(__classPrivateFieldGet(this, _RegistryKey_handle, "f"));
        const names = [];
        const limit = n ?? info.subKeyCount;
        // Bound the per-name allocation: a hostile/corrupt max length must not
        // force an unbounded buffer allocation.
        const bufSize = Math.min(info.maxSubKeyLength, 65536);
        for (let i = 0; i < limit; i++) {
            const name = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).enumKeyNames(__classPrivateFieldGet(this, _RegistryKey_handle, "f"), i, bufSize);
            if (name === null)
                break;
            names.push(name);
        }
        return names;
    }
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
    getValueNames(n) {
        __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_ensureOpen).call(this);
        const info = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).queryInfoKey(__classPrivateFieldGet(this, _RegistryKey_handle, "f"));
        const names = [];
        const limit = n ?? info.valueCount;
        const bufSize = Math.min(info.maxValueNameLength, 65536);
        for (let i = 0; i < limit; i++) {
            const name = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).enumValueNames(__classPrivateFieldGet(this, _RegistryKey_handle, "f"), i, bufSize);
            if (name === null)
                break;
            names.push(name);
        }
        return names;
    }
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
    getValue(name, buffer) {
        __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_ensureOpen).call(this);
        assertRegistryName("value name", name);
        const result = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).queryValue(__classPrivateFieldGet(this, _RegistryKey_handle, "f"), name);
        if (!result)
            return null;
        if (buffer && buffer.length >= result.data.length) {
            buffer.set(result.data);
            return {
                data: buffer.subarray(0, result.data.length),
                type: result.type,
            };
        }
        return result;
    }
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
    getString(name) {
        const { data, type } = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_requireValue).call(this, name);
        if (type !== Types.SZ && type !== Types.EXPAND_SZ) {
            throw new RegistryError(`Expected SZ or EXPAND_SZ but got type ${type} for "${name}".`);
        }
        return wideToString(data);
    }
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
    getMultiString(name) {
        const { data, type } = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_requireValue).call(this, name);
        if (type !== Types.MULTI_SZ) {
            throw new RegistryError(`Expected MULTI_SZ but got type ${type} for "${name}".`);
        }
        return wideToMultiString(data);
    }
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
    getInt32(name) {
        const { data, type } = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_requireValue).call(this, name);
        if (type !== Types.DWORD && type !== Types.DWORD_BIG_ENDIAN) {
            throw new RegistryError(`Expected DWORD but got type ${type} for "${name}".`);
        }
        // Unsigned REG_DWORD: dwordFromBytes applies `>>> 0` and rejects
        // payloads shorter than four bytes.
        return dwordFromBytes(data, type === Types.DWORD_BIG_ENDIAN);
    }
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
    getUint32(name) {
        return this.getInt32(name);
    }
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
    getInt64(name) {
        const { data, type } = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_requireValue).call(this, name);
        if (type !== Types.QWORD) {
            throw new RegistryError(`Expected QWORD but got type ${type} for "${name}".`);
        }
        // REG_QWORD is unsigned: getBigUint64 semantics, never signed BigInt64.
        return qwordFromBytes(data);
    }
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
    getUint64(name) {
        return this.getInt64(name);
    }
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
    getBinary(name) {
        const { data, type } = __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_requireValue).call(this, name);
        if (type !== Types.BINARY) {
            throw new RegistryError(`Expected BINARY but got type ${type} for "${name}".`);
        }
        return data;
    }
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
    setValue(name, data, type) {
        __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_ensureOpen).call(this);
        assertRegistryName("value name", name);
        __classPrivateFieldGet(this, _RegistryKey_instances, "m", _RegistryKey_drv).call(this).setValue(__classPrivateFieldGet(this, _RegistryKey_handle, "f"), name, type, data);
    }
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
    setString(name, value) {
        this.setValue(name, stringToWide(value), Types.SZ);
    }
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
    setExpandString(name, value) {
        this.setValue(name, stringToWide(value), Types.EXPAND_SZ);
    }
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
    setMultiString(name, value) {
        this.setValue(name, multiStringToWide(value), Types.MULTI_SZ);
    }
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
    setBinary(name, data) {
        this.setValue(name, data, Types.BINARY);
    }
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
    setInt32(name, value) {
        if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
            throw new RangeError("REG_DWORD value must be an integer in 0..0xFFFFFFFF");
        }
        const buf = new Uint8Array(4);
        writeU32(buf, value);
        this.setValue(name, buf, Types.DWORD);
    }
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
    setUint32(name, value) {
        this.setInt32(name, value);
    }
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
    setInt64(name, value) {
        if (typeof value !== "bigint" || value < 0n || value > 0xffffffffffffffffn) {
            throw new RangeError("REG_QWORD value must be a bigint in 0n..0xFFFFFFFFFFFFFFFFn");
        }
        const buf = new Uint8Array(8);
        writeU64(buf, value);
        this.setValue(name, buf, Types.QWORD);
    }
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
    setUint64(name, value) {
        this.setInt64(name, value);
    }
}
_a = RegistryKey, _RegistryKey_isPredefined = function _RegistryKey_isPredefined() {
    return (__classPrivateFieldGet(this, _RegistryKey_handle, "f") === HKEY_CLASSES_ROOT ||
        __classPrivateFieldGet(this, _RegistryKey_handle, "f") === HKEY_CURRENT_USER ||
        __classPrivateFieldGet(this, _RegistryKey_handle, "f") === HKEY_LOCAL_MACHINE ||
        __classPrivateFieldGet(this, _RegistryKey_handle, "f") === HKEY_USERS ||
        __classPrivateFieldGet(this, _RegistryKey_handle, "f") === HKEY_PERFORMANCE_DATA ||
        __classPrivateFieldGet(this, _RegistryKey_handle, "f") === HKEY_CURRENT_CONFIG);
}, _RegistryKey_ensureOpen = function _RegistryKey_ensureOpen() {
    if (__classPrivateFieldGet(this, _RegistryKey_closed, "f")) {
        throw new RegistryError("Registry key has been closed.");
    }
}, _RegistryKey_requireValue = function _RegistryKey_requireValue(name) {
    const result = this.getValue(name);
    if (!result) {
        throw new RegistryError(`Registry value "${name}" not found under "${__classPrivateFieldGet(this, _RegistryKey_path, "f")}".`, { code: "VAEL_WIN32_NOT_FOUND", status: ERROR_FILE_NOT_FOUND });
    }
    return result;
};
function resolveRights(rights, view) {
    let mask = typeof rights === "number"
        ? rights
        : rights === "write"
            ? Rights.WRITE
            : rights === "all-access"
                ? Rights.ALL_ACCESS
                : Rights.READ;
    if (view === "64")
        mask |= Rights.WOW64_64KEY;
    if (view === "32")
        mask |= Rights.WOW64_32KEY;
    return mask >>> 0;
}
;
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
export function createRegistryApi(provider) {
    let isSupported = false;
    let driver = unsupportedDriver;
    let driverProbed = false;
    function ensureDriver() {
        if (driverProbed)
            return;
        driverProbed = true;
        try {
            if (provider.isAvailable()) {
                driver = provider.getDriverSync();
                isSupported = true;
            }
        }
        catch {
            driver = unsupportedDriver;
            isSupported = false;
        }
    }
    function drv() {
        ensureDriver();
        return driver;
    }
    async function ensureDriverAsync() {
        ensureDriver();
        if (isSupported)
            return driver;
        try {
            driver = await provider.getDriverAsync();
            isSupported = true;
        }
        catch {
            // Keep the unsupported driver; sync operations throw coded errors.
        }
        return driver;
    }
    const driverContext = {
        drv: () => drv(),
        isSupported: () => isSupported,
        isUnsupportedDriver: () => driver === unsupportedDriver,
        makeKey: (handle, path, created = false) => bindKeyContext(new RegistryKey(handle, path, created), driverContext),
    };
    /**
     * Returns whether a Windows Registry backend is available in the current
     * runtime.
     *
     * @returns `true` when registry operations are supported on the current runtime.
     *
     * @example Usage
     * ```ts
     * import { isRegistryAvailable } from "@neotales/win-registry";
     *
     * if (isRegistryAvailable()) {
     *   console.log("Registry operations are supported.");
     * }
     * ```
     */
    function isRegistryAvailable() {
        ensureDriver();
        return isSupported;
    }
    /** Alias of {@linkcode isRegistryAvailable} matching `vael:win32/registry`. */
    function isAvailable() {
        return isRegistryAvailable();
    }
    function predefinedKey(hkey, name) {
        return bindKeyContext(new RegistryKey(hkey, name), driverContext);
    }
    function openRegistryKey(arg1, arg2, arg3) {
        if (typeof arg1 === "string") {
            const { hkey, subKey } = parseRegistryPath(arg1);
            const access = arg2 ?? Rights.READ;
            return bindKeyContext(new RegistryKey(drv().openKey(hkey, subKey, access), arg1), driverContext);
        }
        return arg1.openKey(arg2, arg3 ?? Rights.READ);
    }
    function createRegistryKey(arg1, arg2, arg3) {
        if (typeof arg1 === "string") {
            const { hkey, subKey } = parseRegistryPath(arg1);
            const access = arg2 ?? Rights.ALL_ACCESS;
            const result = drv().createKey(hkey, subKey, access);
            return bindKeyContext(new RegistryKey(result.handle, arg1, result.created), driverContext);
        }
        return arg1.createKey(arg2, arg3 ?? Rights.ALL_ACCESS);
    }
    function deleteRegistryKey(arg1, arg2) {
        if (typeof arg1 === "string") {
            const { hkey, subKey } = parseRegistryPath(arg1);
            // false only for ERROR_FILE_NOT_FOUND; access-denied and every other
            // failure throw with an aligned VAEL_WIN32_* code (never swallowed).
            deleteStatusToBoolean("RegDeleteKeyW", drv().deleteKey(hkey, subKey));
            return;
        }
        const parent = arg1;
        const path = arg2;
        parent.deleteKey(path);
    }
    /**
     * Windows Registry API facade.
     *
     * Exposes the predefined root keys (`HKCR`, `HKCU`, `HKLM`, `HKU`, `HKPD`,
     * `HKCC`) plus the `openKey`, `createKey`, and `deleteKey` operations. Root key
     * properties return fresh handles each time and never need closing.
     *
     * @example Usage
     * ```ts
     * import { Registry } from "@neotales/win-registry";
     *
     * using key = Registry.openKey("HKCU\\Software");
     * console.log(key.getSubKeyNames());
     * ```
     */
    const Registry = {
        /** Returns the predefined `HKEY_CLASSES_ROOT` key.
         *
         * @returns A handle to `HKEY_CLASSES_ROOT`.
         *
         * @example Usage
         * ```ts
         * import { Registry } from "@neotales/win-registry";
         *
         * console.log(Registry.HKCR.path);
         * ```
         */
        get HKCR() {
            return predefinedKey(HKEY_CLASSES_ROOT, "HKEY_CLASSES_ROOT");
        },
        /** Returns the predefined `HKEY_CURRENT_USER` key, the settings for the current user.
         *
         * @returns A handle to `HKEY_CURRENT_USER`.
         *
         * @example Usage
         * ```ts
         * import { Registry } from "@neotales/win-registry";
         *
         * using myApp = Registry.HKCU.openKey("Software\\MyApp", Rights.ALL_ACCESS);
         * myApp.setString("Theme", "dark");
         * ```
         */
        get HKCU() {
            return predefinedKey(HKEY_CURRENT_USER, "HKEY_CURRENT_USER");
        },
        /** Returns the predefined `HKEY_LOCAL_MACHINE` key, the machine-wide settings.
         *
         * @returns A handle to `HKEY_LOCAL_MACHINE`.
         *
         * @example Usage
         * ```ts
         * import { Registry } from "@neotales/win-registry";
         *
         * using cv = Registry.HKLM.openKey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion");
         * console.log(cv.getString("ProductName"));
         * ```
         */
        get HKLM() {
            return predefinedKey(HKEY_LOCAL_MACHINE, "HKEY_LOCAL_MACHINE");
        },
        /** Returns the predefined `HKEY_USERS` key, which contains all loaded user hives.
         *
         * @returns A handle to `HKEY_USERS`.
         *
         * @example Usage
         * ```ts
         * import { Registry } from "@neotales/win-registry";
         *
         * console.log(Registry.HKU.path);
         * ```
         */
        get HKU() {
            return predefinedKey(HKEY_USERS, "HKEY_USERS");
        },
        /** Returns the predefined `HKEY_PERFORMANCE_DATA` key.
         *
         * @returns A handle to `HKEY_PERFORMANCE_DATA`.
         *
         * @example Usage
         * ```ts
         * import { Registry } from "@neotales/win-registry";
         *
         * console.log(Registry.HKPD.path);
         * ```
         */
        get HKPD() {
            return predefinedKey(HKEY_PERFORMANCE_DATA, "HKEY_PERFORMANCE_DATA");
        },
        /** Returns the predefined `HKEY_CURRENT_CONFIG` key.
         *
         * @returns A handle to `HKEY_CURRENT_CONFIG`.
         *
         * @example Usage
         * ```ts
         * import { Registry } from "@neotales/win-registry";
         *
         * console.log(Registry.HKCC.path);
         * ```
         */
        get HKCC() {
            return predefinedKey(HKEY_CURRENT_CONFIG, "HKEY_CURRENT_CONFIG");
        },
        openKey: openRegistryKey,
        createKey: createRegistryKey,
        deleteKey: deleteRegistryKey,
    };
    function rootKey(root) {
        return bindKeyContext(new RegistryKey(hkeyForRootName(root), root), driverContext);
    }
    function withOpenedKey(root, subkey, access, fn) {
        assertRegistryName("subkey", subkey);
        const key = bindKeyContext(new RegistryKey(drv().openKey(hkeyForRootName(root), subkey, access), `${root}\\${subkey}`), driverContext);
        try {
            return fn(key);
        }
        finally {
            key.close();
        }
    }
    /** Synchronously reads a typed registry value, or `null` when key or value is absent. */
    function getValueSync(root, subkey, name, options) {
        ensureDriver();
        const access = resolveRights(undefined, options?.view);
        try {
            return withOpenedKey(root, subkey, access, (key) => {
                const result = key.getValue(name ?? "");
                return result === null ? null : rawToRegValue(result.type, result.data);
            });
        }
        catch (error) {
            if (error instanceof RegistryError && error.code === "VAEL_WIN32_NOT_FOUND")
                return null;
            throw error;
        }
    }
    /** Asynchronously reads a typed registry value, or `null` when absent. */
    async function getValue(root, subkey, name, options) {
        await ensureDriverAsync();
        return getValueSync(root, subkey, name, options);
    }
    /** Synchronously creates/opens `subkey` and writes a typed registry value. */
    function setValueSync(root, subkey, name, value, options) {
        ensureDriver();
        assertRegistryName("subkey", subkey);
        const { type, data } = regValueToRaw(value);
        const result = drv().createKey(hkeyForRootName(root), subkey, resolveRights("write", options?.view));
        const key = bindKeyContext(new RegistryKey(result.handle, `${root}\\${subkey}`, result.created), driverContext);
        try {
            key.setValue(name ?? "", data, type);
        }
        finally {
            key.close();
        }
    }
    /** Asynchronously creates/opens `subkey` and writes a typed value. */
    async function setValue(root, subkey, name, value, options) {
        await ensureDriverAsync();
        setValueSync(root, subkey, name, value, options);
    }
    /** Synchronously deletes a named value. Returns `false` only when absent. */
    function deleteValueSync(root, subkey, name, options) {
        ensureDriver();
        try {
            return withOpenedKey(root, subkey, resolveRights("write", options?.view), (key) => key.deleteValue(name ?? ""));
        }
        catch (error) {
            if (error instanceof RegistryError && error.code === "VAEL_WIN32_NOT_FOUND")
                return false;
            throw error;
        }
    }
    /** Asynchronously deletes a named value. */
    async function deleteValue(root, subkey, name, options) {
        await ensureDriverAsync();
        return deleteValueSync(root, subkey, name, options);
    }
    /** Synchronously deletes an empty registry subkey. */
    function deleteKeySync(root, subkey, options) {
        ensureDriver();
        void options;
        assertRegistryName("subkey", subkey);
        return deleteStatusToBoolean("RegDeleteKeyW", drv().deleteKey(hkeyForRootName(root), subkey));
    }
    /** Asynchronously deletes an empty registry subkey. */
    async function deleteKey(root, subkey, options) {
        await ensureDriverAsync();
        return deleteKeySync(root, subkey, options);
    }
    /** Synchronously deletes a registry subkey and all descendants recursively. */
    function deleteTreeSync(root, subkey, options) {
        ensureDriver();
        void options;
        assertRegistryName("subkey", subkey);
        if (subkey === "") {
            throw new RegistryError("Cannot delete a predefined registry root.", { code: "VAEL_WIN32_INVALID_ARGUMENT" });
        }
        return rootKey(root).deleteTree(subkey);
    }
    /** Asynchronously deletes a registry subkey tree recursively. */
    async function deleteTree(root, subkey, options) {
        await ensureDriverAsync();
        return deleteTreeSync(root, subkey, options);
    }
    /** Synchronously lists immediate subkey names under `subkey`. */
    function listKeysSync(root, subkey, options) {
        ensureDriver();
        return withOpenedKey(root, subkey, resolveRights(undefined, options?.view), (key) => key.getSubKeyNames());
    }
    /** Asynchronously lists immediate subkey names. */
    async function listKeys(root, subkey, options) {
        await ensureDriverAsync();
        return listKeysSync(root, subkey, options);
    }
    /** Synchronously enumerates all values attached to `subkey`. */
    function listValuesSync(root, subkey, options) {
        ensureDriver();
        return withOpenedKey(root, subkey, resolveRights(undefined, options?.view), (key) => {
            const out = [];
            for (const name of key.getValueNames()) {
                const result = key.getValue(name);
                if (result !== null)
                    out.push({ name, data: rawToRegValue(result.type, result.data) });
            }
            return out;
        });
    }
    /** Asynchronously enumerates all values attached to `subkey`. */
    async function listValues(root, subkey, options) {
        await ensureDriverAsync();
        return listValuesSync(root, subkey, options);
    }
    /** Synchronously queries subkey/value counts and metadata for `subkey`. */
    function statKeySync(root, subkey, options) {
        ensureDriver();
        return withOpenedKey(root, subkey, resolveRights(undefined, options?.view), (key) => {
            const info = key.stat();
            return {
                subkeyCount: info.subKeyCount,
                valueCount: info.valueCount,
                maxSubkeyLen: info.maxSubKeyLength,
                maxValueNameLen: info.maxValueNameLength,
                maxValueLen: info.maxValueLength,
                lastWrittenUnixMs: info.lastWrittenUnixMs ?? null,
            };
        });
    }
    /** Asynchronously queries key statistics. */
    async function statKey(root, subkey, options) {
        await ensureDriverAsync();
        return statKeySync(root, subkey, options);
    }
    /** Synchronously opens an existing registry key (`RegistryKey`). */
    function openKeySync(root, subkey, options) {
        ensureDriver();
        assertRegistryName("subkey", subkey);
        const handle = drv().openKey(hkeyForRootName(root), subkey, resolveRights(options?.rights, options?.view));
        return bindKeyContext(new RegistryKey(handle, `${root}\\${subkey}`), driverContext);
    }
    /** Asynchronously opens an existing registry key. */
    async function openKey(root, subkey, options) {
        await ensureDriverAsync();
        return openKeySync(root, subkey, options);
    }
    /** Synchronously creates or opens a registry key. */
    function createKeySync(root, subkey, options) {
        ensureDriver();
        assertRegistryName("subkey", subkey);
        const result = drv().createKey(hkeyForRootName(root), subkey, resolveRights(options?.rights ?? "all-access", options?.view));
        return {
            key: bindKeyContext(new RegistryKey(result.handle, `${root}\\${subkey}`, result.created), driverContext),
            created: result.created,
        };
    }
    /** Asynchronously creates or opens a registry key. */
    async function createKey(root, subkey, options) {
        await ensureDriverAsync();
        return createKeySync(root, subkey, options);
    }
    return {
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
        RegistryKey,
        setValue,
        setValueSync,
        statKey,
        statKeySync,
    };
}
