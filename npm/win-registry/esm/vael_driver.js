/**
 * Vael native driver adapter for the Windows Registry.
 *
 * Resolves the guarded `vael:win32/registry` module once via
 * `Vael.getBuiltInModule` (never a static `vael:*` import) and adapts its
 * object-key API to the bigint-handle `RegistryBackend` contract.
 * Capability denial is final (H-9): no `process.getBuiltinModule` or
 * host FFI fallback is ever consulted.
 *
 * @module @neotales/win-registry/vael
 * @internal
 */
import { ERROR_FILE_NOT_FOUND, HKEY_CLASSES_ROOT, HKEY_CURRENT_CONFIG, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, HKEY_PERFORMANCE_DATA, HKEY_USERS, } from "./types.js";
import { RegistryError } from "./registry_error.js";
import { rawToRegValue, regValueToRaw, rootNameForHkey, wrapDriver } from "./registry_core.js";
function createVaelDriver(mod) {
    const entries = new Map();
    let nextFake = 0x100000000n;
    function store(key, root, subkey) {
        const handle = nextFake++;
        entries.set(handle, { key, root, subkey });
        return handle;
    }
    function entry(hkey) {
        const found = entries.get(hkey);
        if (!found)
            throw new RegistryError("Unknown registry key handle.", { code: "VAEL_WIN32_INVALID_ARGUMENT" });
        return found;
    }
    function resolve(hkey, subKey) {
        const predefined = new Set([HKEY_CLASSES_ROOT, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, HKEY_USERS, HKEY_PERFORMANCE_DATA, HKEY_CURRENT_CONFIG]);
        if (predefined.has(hkey))
            return { root: rootNameForHkey(hkey), full: subKey };
        const parent = entry(hkey);
        return { root: parent.root, full: parent.subkey ? `${parent.subkey}\\${subKey}` : subKey };
    }
    return {
        openKey(hkey, subKey, access) {
            const { root, full } = resolve(hkey, subKey);
            return store(mod.openKeySync(root, full, { rights: access }), root, full);
        },
        createKey(hkey, subKey, access) {
            const { root, full } = resolve(hkey, subKey);
            const result = mod.createKeySync(root, full, { rights: access });
            return { handle: store(result.key, root, full), created: result.created };
        },
        closeKey(hkey) {
            const found = entries.get(hkey);
            if (!found)
                return;
            entries.delete(hkey);
            found.key.close();
        },
        deleteKey(hkey, subKey) {
            const { root, full } = resolve(hkey, subKey);
            return mod.deleteKeySync(root, full) ? 0 : ERROR_FILE_NOT_FOUND;
        },
        deleteValue(hkey, valueName) {
            return entry(hkey).key.deleteValueSync(valueName) ? 0 : ERROR_FILE_NOT_FOUND;
        },
        queryInfoKey(hkey) {
            const stat = entry(hkey).key.statSync();
            return {
                subKeyCount: stat.subkeyCount,
                maxSubKeyLength: stat.maxSubkeyLen,
                valueCount: stat.valueCount,
                maxValueNameLength: stat.maxValueNameLen,
                maxValueLength: stat.maxValueLen,
                lastWriteTime: 0,
            };
        },
        enumKeyNames(hkey, index) {
            return entry(hkey).key.listKeysSync()[index] ?? null;
        },
        enumValueNames(hkey, index) {
            return entry(hkey).key.listValuesSync()[index]?.name ?? null;
        },
        queryValue(hkey, valueName) {
            const value = entry(hkey).key.getValueSync(valueName);
            return value === null ? null : regValueToRaw(value);
        },
        setValue(hkey, valueName, type, data) {
            entry(hkey).key.setValueSync(valueName, rawToRegValue(type, data));
        },
    };
}
let cachedGetter;
let getterProbed = false;
function getVaelGetter() {
    if (!getterProbed) {
        getterProbed = true;
        const vael = globalThis.Vael;
        cachedGetter = typeof vael?.getBuiltInModule === "function"
            ? (specifier) => vael.getBuiltInModule(specifier)
            : undefined;
    }
    return cachedGetter;
}
/** Reports whether the Vael capability accessor is present in this host. */
export function hasVaelAccessor() {
    return getVaelGetter() !== undefined;
}
let cachedModule;
function vaelModule() {
    if (cachedModule !== undefined)
        return cachedModule;
    const getter = getVaelGetter();
    if (getter === undefined) {
        throw new RegistryError("vael:win32/registry requires the VaelJS runtime (Vael.getBuiltInModule is unavailable).", { code: "VAEL_UNSUPPORTED_RUNTIME" });
    }
    const mod = getter("vael:win32/registry");
    if (mod && typeof mod.openKeySync === "function") {
        cachedModule = mod;
        return mod;
    }
    throw new RegistryError("vael:win32/registry was denied by the VaelJS capability accessor.", { code: "VAEL_UNSUPPORTED_RUNTIME" });
}
let cachedDriver;
/** Returns the Vael-backed registry driver, resolving the module once. */
export function createVaelRegistryDriver() {
    cachedDriver ??= wrapDriver(createVaelDriver(vaelModule()));
    return cachedDriver;
}
/** Reports whether the guarded Vael registry module is present and available. */
export function isVaelRegistryAvailable() {
    if (getVaelGetter() === undefined)
        return false;
    try {
        const mod = vaelModule();
        return typeof mod.isAvailable !== "function" || mod.isAvailable();
    }
    catch {
        return false;
    }
}
