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

import type { NamedRegValue, RegistryBackend, RegValue, RootKeyName } from "./types.ts";
import {
  ERROR_FILE_NOT_FOUND,
  HKEY_CLASSES_ROOT,
  HKEY_CURRENT_CONFIG,
  HKEY_CURRENT_USER,
  HKEY_LOCAL_MACHINE,
  HKEY_PERFORMANCE_DATA,
  HKEY_USERS,
} from "./types.ts";
import { RegistryError } from "./registry_error.ts";
import { rawToRegValue, regValueToRaw, rootNameForHkey, wrapDriver } from "./registry_core.ts";

interface VaelKeyLike {
  getValueSync(name?: string | null): RegValue | null;
  setValueSync(name: string | null | undefined, value: RegValue): void;
  deleteValueSync(name?: string | null): boolean;
  listKeysSync(): readonly string[];
  listValuesSync(): readonly NamedRegValue[];
  statSync(): { subkeyCount: number; valueCount: number; maxSubkeyLen: number; maxValueNameLen: number; maxValueLen: number; lastWrittenUnixMs: number | null };
  close(): void;
}
interface VaelRegistryModule {
  isAvailable?: () => boolean;
  openKeySync(root: RootKeyName, subkey: string, options?: { rights?: number }): VaelKeyLike;
  createKeySync(root: RootKeyName, subkey: string, options?: { rights?: number }): { key: VaelKeyLike; created: boolean };
  deleteKeySync(root: RootKeyName, subkey: string): boolean;
  deleteValueSync(root: RootKeyName, subkey: string, name?: string | null): boolean;
}

function createVaelDriver(mod: VaelRegistryModule): RegistryBackend {
  interface Entry { key: VaelKeyLike; root: RootKeyName; subkey: string }
  const entries = new Map<bigint, Entry>();
  let nextFake = 0x100000000n;
  function store(key: VaelKeyLike, root: RootKeyName, subkey: string): bigint {
    const handle = nextFake++;
    entries.set(handle, { key, root, subkey });
    return handle;
  }
  function entry(hkey: bigint): Entry {
    const found = entries.get(hkey);
    if (!found) throw new RegistryError("Unknown registry key handle.", { code: "VAEL_WIN32_INVALID_ARGUMENT" });
    return found;
  }
  function resolve(hkey: bigint, subKey: string): { root: RootKeyName; full: string } {
    const predefined = new Set([HKEY_CLASSES_ROOT, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, HKEY_USERS, HKEY_PERFORMANCE_DATA, HKEY_CURRENT_CONFIG]);
    if (predefined.has(hkey)) return { root: rootNameForHkey(hkey), full: subKey };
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
      if (!found) return;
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

let cachedGetter: ((specifier: string) => unknown) | undefined;
let getterProbed = false;

function getVaelGetter(): ((specifier: string) => unknown) | undefined {
  if (!getterProbed) {
    getterProbed = true;
    const vael = (globalThis as { Vael?: { getBuiltInModule?: (s: string) => unknown } }).Vael;
    cachedGetter = typeof vael?.getBuiltInModule === "function"
      ? (specifier) => vael.getBuiltInModule!(specifier)
      : undefined;
  }
  return cachedGetter;
}

/** Reports whether the Vael capability accessor is present in this host. */
export function hasVaelAccessor(): boolean {
  return getVaelGetter() !== undefined;
}

let cachedModule: VaelRegistryModule | undefined;

function vaelModule(): VaelRegistryModule {
  if (cachedModule !== undefined) return cachedModule;
  const getter = getVaelGetter();
  if (getter === undefined) {
    throw new RegistryError(
      "vael:win32/registry requires the VaelJS runtime (Vael.getBuiltInModule is unavailable).",
      { code: "VAEL_UNSUPPORTED_RUNTIME" },
    );
  }
  const mod = getter("vael:win32/registry") as VaelRegistryModule | undefined;
  if (mod && typeof mod.openKeySync === "function") {
    cachedModule = mod;
    return mod;
  }
  throw new RegistryError(
    "vael:win32/registry was denied by the VaelJS capability accessor.",
    { code: "VAEL_UNSUPPORTED_RUNTIME" },
  );
}

let cachedDriver: RegistryBackend | undefined;

/** Returns the Vael-backed registry driver, resolving the module once. */
export function createVaelRegistryDriver(): RegistryBackend {
  cachedDriver ??= wrapDriver(createVaelDriver(vaelModule()));
  return cachedDriver;
}

/** Reports whether the guarded Vael registry module is present and available. */
export function isVaelRegistryAvailable(): boolean {
  if (getVaelGetter() === undefined) return false;
  try {
    const mod = vaelModule();
    return typeof mod.isAvailable !== "function" || mod.isAvailable();
  } catch {
    return false;
  }
}
