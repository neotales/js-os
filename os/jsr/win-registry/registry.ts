/**
 * Registry key implementation and facade.
 *
 * @module
 */

import type { Key, KeyInfo, NamedRegValue, RegistryBackend, RegValue, RootKeyName } from "./types.ts";
import { RegistryError } from "./registry_error.ts";
import { dwordFromBytes, fileTimeToUnixMs, qwordFromBytes, readU32, writeU32, writeU64 } from "./binary.ts";
import { backend as bunBackend, open as bunOpen } from "./bun_ffi.ts";
import { backend as denoBackend, open as denoOpen } from "./ffi_deno.ts";
import { backend as nodeBackend, open as nodeOpen } from "./ffi_node.ts";
import {
  assertRegistryName,
  ERROR_ACCESS_DENIED,
  ERROR_FILE_NOT_FOUND,
  HKEY_CLASSES_ROOT,
  HKEY_CURRENT_CONFIG,
  HKEY_CURRENT_USER,
  HKEY_LOCAL_MACHINE,
  HKEY_PERFORMANCE_DATA,
  HKEY_USERS,
  multiStringToWide,
  parseRegistryPath,
  Rights,
  stringToWide,
  Types,
  wideToMultiString,
  wideToString,
} from "./types.ts";

export { RegistryError } from "./registry_error.ts";

let isSupported = false;
let driver: RegistryBackend = undefined as unknown as RegistryBackend;

const unsupportedDriver: RegistryBackend = {
  openKey(_hkey: bigint, _subKey: string, _access: number): bigint {
    RegistryError.throwUnsupported();
  },
  createKey(
    _hkey: bigint,
    _subKey: string,
    _access: number,
  ): { handle: bigint; created: boolean } {
    RegistryError.throwUnsupported();
  },
  deleteKey(_hkey: bigint, _subKey: string): number {
    RegistryError.throwUnsupported();
  },
  deleteValue(_hkey: bigint, _value: string): number {
    RegistryError.throwUnsupported();
  },
  enumKeyNames(_hkey: bigint, _index: number, _bufSize: number): string | null {
    RegistryError.throwUnsupported();
  },
  enumValueNames(
    _hkey: bigint,
    _index: number,
    _bufSize: number,
  ): string | null {
    RegistryError.throwUnsupported();
  },
  queryValue(
    _hkey: bigint,
    _value: string,
  ): { data: Uint8Array; type: number } | null {
    RegistryError.throwUnsupported();
  },
  queryInfoKey(_hkey: bigint): {
    subKeyCount: number;
    maxSubKeyLength: number;
    valueCount: number;
    maxValueNameLength: number;
    maxValueLength: number;
    lastWriteTime: number;
  } {
    RegistryError.throwUnsupported();
  },
  closeKey(_hkey: bigint): void {
    RegistryError.throwUnsupported();
  },
  setValue(
    _hkey: bigint,
    _value: string,
    _type: number,
    _data: Uint8Array,
  ): void {
    RegistryError.throwUnsupported();
  },
};
driver = unsupportedDriver;


/** Extra runtime globals used to detect the host JavaScript runtime. */
interface RuntimeGlobal {
  /** Defined when running under Deno or Ende. */
  Deno?: unknown;
  /** Defined when running under Bun. */
  Bun?: unknown;
  /** Defined when running under txiki.js. */
  tjs?: unknown;
  /** Node.js-compatible process global, present under Node, Bun, and Deno. */
  process?: { platform?: string };
  /** Navigator data used by txiki.js to report the host platform. */
  navigator?: { userAgentData?: { platform?: string } };
}

const globalRuntime = globalThis as typeof globalThis & RuntimeGlobal;

/**
 * Detects the current JavaScript runtime.
 *
 * @returns `"deno"`, `"bun"`, `"tjs"`, or `"node"` when the runtime is
 * recognized, otherwise `null`.
 */
function detectRuntime(): "deno" | "bun" | "tjs" | "node" | null {
  if (typeof globalRuntime.Deno !== "undefined") return "deno";
  if (typeof globalRuntime.Bun !== "undefined") return "bun";
  if (typeof globalRuntime.tjs !== "undefined") return "tjs";
  if (typeof globalRuntime.process !== "undefined") return "node";
  return null;
}

// Lazy driver selection: zero top-level await and no eager dlopen. The
// first registry operation (or isRegistryAvailable) selects the backend:
// guarded `vael:win32/registry` first under VaelJS, then Deno/Bun/Node FFI.
// txiki.js `tjs:ffi` is async-only; sync operations there stay unsupported
// and the async top-level helpers load the txiki backend on demand.

function vaelGetter(): ((specifier: string) => unknown) | undefined {
  const vael = (globalThis as { Vael?: { getBuiltInModule?: (s: string) => unknown } }).Vael;
  return typeof vael?.getBuiltInModule === "function"
    ? (specifier) => vael.getBuiltInModule!(specifier)
    : undefined;
}

function rootNameForHkey(hkey: bigint): RootKeyName {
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

function hkeyForRootName(name: RootKeyName): bigint {
  switch (name) {
    case "HKCR": return HKEY_CLASSES_ROOT;
    case "HKCU": return HKEY_CURRENT_USER;
    case "HKLM": return HKEY_LOCAL_MACHINE;
    case "HKU": return HKEY_USERS;
    case "HKPD": return HKEY_PERFORMANCE_DATA;
    case "HKCC": return HKEY_CURRENT_CONFIG;
  }
}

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

function regValueToRaw(value: RegValue): { type: number; data: Uint8Array } {
  switch (value.type) {
    case "sz": return { type: Types.SZ, data: stringToWide(value.value) };
    case "expand-sz": return { type: Types.EXPAND_SZ, data: stringToWide(value.value) };
    case "multi-sz": return { type: Types.MULTI_SZ, data: multiStringToWide(value.value) };
    case "binary": return { type: Types.BINARY, data: value.value };
    case "dword": {
      if (!Number.isInteger(value.value) || value.value < 0 || value.value > 0xffffffff) throw new RangeError("dword value must be an integer in 0..0xFFFFFFFF");
      const data = new Uint8Array(4); writeU32(data, value.value); return { type: Types.DWORD, data };
    }
    case "qword": {
      if (typeof value.value !== "bigint" || value.value < 0n || value.value > 0xffffffffffffffffn) throw new RangeError("qword value must be a bigint in 0n..0xFFFFFFFFFFFFFFFFn");
      const data = new Uint8Array(8); writeU64(data, value.value); return { type: Types.QWORD, data };
    }
  }
}

function rawToRegValue(type: number, data: Uint8Array): RegValue {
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

function wrapVaelRegistryError(error: unknown): RegistryError {
  if (error instanceof RegistryError) return error;
  const code = (error as { code?: unknown })?.code;
  const message = error instanceof Error ? error.message : String(error);
  return new RegistryError(message, {
    code: typeof code === "string" ? code : "VAEL_WIN32_SYSTEM",
    cause: error instanceof Error ? error : undefined,
  });
}

function wrapDriver(driver: RegistryBackend): RegistryBackend {
  const wrap = <T,>(fn: () => T): T => {
    try {
      return fn();
    } catch (error) {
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

/** Adapts `vael:win32/registry` (object keys) to the bigint-handle backend contract. */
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
const runtime = detectRuntime();

const isWindowsPlatform = (runtime === "deno" && typeof Deno !== "undefined" && Deno.build.os === "windows") ||
  (runtime === "tjs" &&
    globalRuntime.navigator?.userAgentData?.platform === "Windows") ||
  ((runtime === "bun" || runtime === "node") &&
    globalRuntime.process?.platform === "win32") ||
  vaelGetter() !== undefined;

let driverProbed = false;

function ensureDriver(): void {
  if (driverProbed) return;
  driverProbed = true;
  const getter = vaelGetter();
  if (getter !== undefined) {
    // Under VaelJS only the guarded native module is used; denial (undefined)
    // never falls back to process.getBuiltinModule or Deno aliases.
    const mod = getter("vael:win32/registry") as VaelRegistryModule | undefined;
    if (mod && typeof mod.openKeySync === "function") {
      let available = true;
      try {
        available = typeof mod.isAvailable !== "function" || mod.isAvailable();
      } catch {
        available = false;
      }
      if (available) {
        driver = wrapDriver(createVaelDriver(mod));
        isSupported = true;
      }
    }
    return;
  }
  if (!isWindowsPlatform) return;
  try {
    if (runtime === "deno") { denoOpen(); driver = denoBackend; }
    else if (runtime === "bun") { bunOpen(); driver = bunBackend; }
    else if (runtime === "node") { nodeOpen(); driver = nodeBackend; }
    else return; // txiki: async-only backend, loaded by async helpers
    isSupported = true;
  } catch {
    driver = unsupportedDriver;
    isSupported = false;
  }
}

function drv(): RegistryBackend {
  ensureDriver();
  return driver;
}

async function ensureDriverAsync(): Promise<RegistryBackend> {
  ensureDriver();
  if (isSupported) return driver;
  if (runtime === "tjs") {
    const mod = await import("./ffi_txiki.ts") as {
      backend: RegistryBackend;
      open(): void;
      loadTxikiBackendAsync(): Promise<unknown>;
    };
    await mod.loadTxikiBackendAsync();
    mod.open();
    driver = mod.backend;
    isSupported = true;
  }
  return driver;
}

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
export function isRegistryAvailable(): boolean {
  ensureDriver();
  return isSupported;
}

/** Alias of {@linkcode isRegistryAvailable} matching `vael:win32/registry`. */
export function isAvailable(): boolean {
  return isRegistryAvailable();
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
export class RegistryKey implements Key {
  #handle: bigint;
  #path: string;
  #created: boolean;
  #closed = false;

  /**
   * Creates a {@linkcode RegistryKey} from a native handle.
   *
   * @param handle The native registry key handle.
   * @param path The full registry path of the key.
   * @param created Whether the key was newly created rather than opened.
   */
  constructor(handle: bigint, path: string, created = false) {
    this.#handle = handle;
    this.#path = path;
    this.#created = created;
  }

  /**
   * The full registry path of this key.
   *
   * @returns The full registry path, for example `"HKCU\\Software\\MyApp"`.
   */
  get path(): string {
    return this.#path;
  }

  /**
   * Whether this key was newly created rather than opened.
   *
   * @returns `true` when the key was created by {@linkcode RegistryKey.createKey}.
   */
  get created(): boolean {
    return this.#created;
  }

  /**
   * Whether this key has been closed.
   *
   * @returns `true` after {@linkcode close} on an owned key. Predefined root
   * keys are never closed because closing them is a no-op.
   */
  get closed(): boolean {
    return this.#closed;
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
  isNull(): boolean {
    return !isSupported || this.#handle === 0n;
  }

  /**
   * Returns the underlying native handle for use with lower-level APIs.
   *
   * @returns The native registry key handle.
   */
  unwrap(): bigint {
    if (!isSupported) RegistryError.throwUnsupported();
    return this.#handle;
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
  close(): void {
    if (this.#closed || this.#isPredefined()) return;
    this.#closed = true;
    if (!isSupported && driver === unsupportedDriver) return;
    try {
      drv().closeKey(this.#handle);
    } catch {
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
  [Symbol.dispose](): void {
    this.close();
  }

  #isPredefined(): boolean {
    return (
      this.#handle === HKEY_CLASSES_ROOT ||
      this.#handle === HKEY_CURRENT_USER ||
      this.#handle === HKEY_LOCAL_MACHINE ||
      this.#handle === HKEY_USERS ||
      this.#handle === HKEY_PERFORMANCE_DATA ||
      this.#handle === HKEY_CURRENT_CONFIG
    );
  }

  #ensureOpen(): void {
    if (this.#closed) {
      throw new RegistryError("Registry key has been closed.");
    }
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
   */
  openKey(path: string, access: number = Rights.READ): Key {
    this.#ensureOpen();
    assertRegistryName("subkey path", path);
    const handle = drv().openKey(this.#handle, path, access);
    return new RegistryKey(
      handle,
      this.#path ? `${this.#path}\\${path}` : path,
    );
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
   */
  createKey(path: string, access: number = Rights.ALL_ACCESS): Key {
    this.#ensureOpen();
    assertRegistryName("subkey path", path);
    const result = drv().createKey(this.#handle, path, access);
    return new RegistryKey(
      result.handle,
      this.#path ? `${this.#path}\\${path}` : path,
      result.created,
    );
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
   */
  deleteKey(name: string): boolean {
    this.#ensureOpen();
    assertRegistryName("subkey name", name);
    return deleteStatusToBoolean("RegDeleteKeyW", drv().deleteKey(this.#handle, name));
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
   */
  deleteValue(name: string): boolean {
    this.#ensureOpen();
    assertRegistryName("value name", name);
    return deleteStatusToBoolean("RegDeleteValueW", drv().deleteValue(this.#handle, name));
  }

  /**
   * Deletes a child key and all of its descendants recursively.
   *
   * @param name The name of the child key to delete.
   * @returns `true` when a key tree was deleted, `false` when absent.
   * @throws {RegistryError} With `.code` `"VAEL_WIN32_ACCESS_DENIED"` /
   *   `"VAEL_WIN32_SYSTEM"` on any non-not-found failure (never swallowed).
   */
  deleteTree(name: string): boolean {
    this.#ensureOpen();
    assertRegistryName("subkey name", name);
    let child: Key;
    try {
      child = this.openKey(name, Rights.ALL_ACCESS);
    } catch (error) {
      if (error instanceof RegistryError && error.code === "VAEL_WIN32_NOT_FOUND") return false;
      throw error;
    }
    try {
      for (const sub of child.getSubKeyNames()) child.deleteTree(sub);
    } finally {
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
   */
  stat(): KeyInfo {
    this.#ensureOpen();
    const info = drv().queryInfoKey(this.#handle);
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
   */
  getSubKeyNames(n?: number): string[] {
    this.#ensureOpen();
    const info = drv().queryInfoKey(this.#handle);
    const names: string[] = [];
    const limit = n ?? info.subKeyCount;
    // Bound the per-name allocation: a hostile/corrupt max length must not
    // force an unbounded buffer allocation.
    const bufSize = Math.min(info.maxSubKeyLength, 65536);

    for (let i = 0; i < limit; i++) {
      const name = drv().enumKeyNames(this.#handle, i, bufSize);
      if (name === null) break;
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
   */
  getValueNames(n?: number): string[] {
    this.#ensureOpen();
    const info = drv().queryInfoKey(this.#handle);
    const names: string[] = [];
    const limit = n ?? info.valueCount;
    const bufSize = Math.min(info.maxValueNameLength, 65536);

    for (let i = 0; i < limit; i++) {
      const name = drv().enumValueNames(this.#handle, i, bufSize);
      if (name === null) break;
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
  getValue(
    name: string,
    buffer?: Uint8Array,
  ): { data: Uint8Array; type: number } | null {
    this.#ensureOpen();
    assertRegistryName("value name", name);
    const result = drv().queryValue(this.#handle, name);
    if (!result) return null;

    if (buffer && buffer.length >= result.data.length) {
      buffer.set(result.data);
      return {
        data: buffer.subarray(0, result.data.length),
        type: result.type,
      };
    }

    return result;
  }

  #requireValue(name: string): { data: Uint8Array; type: number } {
    const result = this.getValue(name);
    if (!result) {
      throw new RegistryError(
        `Registry value "${name}" not found under "${this.#path}".`,
        { code: "VAEL_WIN32_NOT_FOUND", status: ERROR_FILE_NOT_FOUND },
      );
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
  getString(name: string): string {
    const { data, type } = this.#requireValue(name);
    if (type !== Types.SZ && type !== Types.EXPAND_SZ) {
      throw new RegistryError(
        `Expected SZ or EXPAND_SZ but got type ${type} for "${name}".`,
      );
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
  getMultiString(name: string): string[] {
    const { data, type } = this.#requireValue(name);
    if (type !== Types.MULTI_SZ) {
      throw new RegistryError(
        `Expected MULTI_SZ but got type ${type} for "${name}".`,
      );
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
  getInt32(name: string): number {
    const { data, type } = this.#requireValue(name);
    if (type !== Types.DWORD && type !== Types.DWORD_BIG_ENDIAN) {
      throw new RegistryError(
        `Expected DWORD but got type ${type} for "${name}".`,
      );
    }
    // Unsigned REG_DWORD: dwordFromBytes applies `>>> 0` and rejects
    // payloads shorter than four bytes.
    return dwordFromBytes(data, type === Types.DWORD_BIG_ENDIAN);
  }

  /** Unsigned alias of {@linkcode getInt32} (`REG_DWORD` is unsigned). */
  getUint32(name: string): number {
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
  getInt64(name: string): bigint {
    const { data, type } = this.#requireValue(name);
    if (type !== Types.QWORD) {
      throw new RegistryError(
        `Expected QWORD but got type ${type} for "${name}".`,
      );
    }
    // REG_QWORD is unsigned: getBigUint64 semantics, never signed BigInt64.
    return qwordFromBytes(data);
  }

  /** Unsigned alias of {@linkcode getInt64} (`REG_QWORD` is unsigned). */
  getUint64(name: string): bigint {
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
  getBinary(name: string): Uint8Array {
    const { data, type } = this.#requireValue(name);
    if (type !== Types.BINARY) {
      throw new RegistryError(
        `Expected BINARY but got type ${type} for "${name}".`,
      );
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
   */
  setValue(name: string, data: Uint8Array, type: number): void {
    this.#ensureOpen();
    assertRegistryName("value name", name);
    drv().setValue(this.#handle, name, type, data);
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
   */
  setString(name: string, value: string): void {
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
   */
  setExpandString(name: string, value: string): void {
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
   */
  setMultiString(name: string, value: string[]): void {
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
   */
  setBinary(name: string, data: Uint8Array): void {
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
   */
  setInt32(name: string, value: number): void {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
      throw new RangeError("REG_DWORD value must be an integer in 0..0xFFFFFFFF");
    }
    const buf = new Uint8Array(4);
    writeU32(buf, value);
    this.setValue(name, buf, Types.DWORD);
  }

  /** Unsigned alias of {@linkcode setInt32}. */
  setUint32(name: string, value: number): void {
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
   */
  setInt64(name: string, value: bigint): void {
    if (typeof value !== "bigint" || value < 0n || value > 0xffffffffffffffffn) {
      throw new RangeError("REG_QWORD value must be a bigint in 0n..0xFFFFFFFFFFFFFFFFn");
    }
    const buf = new Uint8Array(8);
    writeU64(buf, value);
    this.setValue(name, buf, Types.QWORD);
  }

  /** Unsigned alias of {@linkcode setInt64}. */
  setUint64(name: string, value: bigint): void {
    this.setInt64(name, value);
  }
}

function predefinedKey(hkey: bigint, name: string): Key {
  return new RegistryKey(hkey, name);
}

/**
 * Opens an existing registry key.
 *
 * @param path Registry path to open.
 * @param access Requested access rights. Defaults to `Rights.READ`.
 * @returns The opened registry key.
 *
 * @example Usage
 * ```ts
 * import { Registry } from "@neotales/win-registry";
 *
 * using key = Registry.openKey("HKCU\\Software\\MyApp");
 * console.log(key.getString("Theme"));
 * ```
 */
function openRegistryKey(path: string, access?: number): Key;
/**
 * Opens a child key relative to an existing key.
 *
 * @param key Parent key.
 * @param path Relative child path.
 * @param access Requested access rights. Defaults to `Rights.READ`.
 * @returns The opened registry key.
 *
 * @example Usage
 * ```ts
 * import { Registry } from "@neotales/win-registry";
 *
 * using software = Registry.openKey("HKCU\\Software");
 * using myApp = Registry.openKey(software, "MyApp");
 * ```
 */
function openRegistryKey(key: Key, path: string, access?: number): Key;
function openRegistryKey(
  arg1: Key | string,
  arg2?: string | number,
  arg3?: number,
): Key {
  if (typeof arg1 === "string") {
    const { hkey, subKey } = parseRegistryPath(arg1);
    const access = (arg2 as number | undefined) ?? Rights.READ;
    return new RegistryKey(drv().openKey(hkey, subKey, access), arg1);
  }

  return arg1.openKey(arg2 as string, arg3 ?? Rights.READ);
}

/**
 * Creates a registry key if needed and opens it.
 *
 * @param path Registry path to create.
 * @param access Requested access rights. Defaults to `Rights.ALL_ACCESS`.
 * @returns The created or opened registry key.
 *
 * @example Usage
 * ```ts
 * import { Registry } from "@neotales/win-registry";
 *
 * using key = Registry.createKey("HKCU\\Software\\MyApp");
 * key.setString("Theme", "dark");
 * ```
 */
function createRegistryKey(path: string, access?: number): Key;
/**
 * Creates a child registry key relative to an existing key.
 *
 * @param key Parent key.
 * @param path Relative child path.
 * @param access Requested access rights. Defaults to `Rights.ALL_ACCESS`.
 * @returns The created or opened registry key.
 *
 * @example Usage
 * ```ts
 * import { Registry } from "@neotales/win-registry";
 *
 * using software = Registry.openKey("HKCU\\Software", Rights.ALL_ACCESS);
 * using myApp = Registry.createKey(software, "MyApp");
 * console.log(myApp.created);
 * ```
 */
function createRegistryKey(key: Key, path: string, access?: number): Key;
function createRegistryKey(
  arg1: Key | string,
  arg2?: string | number,
  arg3?: number,
): Key {
  if (typeof arg1 === "string") {
    const { hkey, subKey } = parseRegistryPath(arg1);
    const access = (arg2 as number | undefined) ?? Rights.ALL_ACCESS;
    const result = drv().createKey(hkey, subKey, access);
    return new RegistryKey(result.handle, arg1, result.created);
  }

  return arg1.createKey(arg2 as string, arg3 ?? Rights.ALL_ACCESS);
}

/**
 * Deletes a registry key.
 *
 * @param path Registry path to delete.
 *
 * @example Usage
 * ```ts
 * import { Registry } from "@neotales/win-registry";
 *
 * Registry.deleteKey("HKCU\\Software\\MyApp");
 * ```
 */
function deleteRegistryKey(path: string): void;
/**
 * Deletes a child key relative to an existing key.
 *
 * @param key Parent key.
 * @param path Relative child path.
 *
 * @example Usage
 * ```ts
 * import { Registry } from "@neotales/win-registry";
 *
 * using software = Registry.openKey("HKCU\\Software");
 * Registry.deleteKey(software, "MyApp");
 * ```
 */
function deleteRegistryKey(key: Key, path: string): void;
function deleteRegistryKey(arg1: Key | string, arg2?: string): void {
  if (typeof arg1 === "string") {
    const { hkey, subKey } = parseRegistryPath(arg1);
    // false only for ERROR_FILE_NOT_FOUND; access-denied and every other
    // failure throw with an aligned VAEL_WIN32_* code (never swallowed).
    deleteStatusToBoolean("RegDeleteKeyW", drv().deleteKey(hkey, subKey));
    return;
  }

  const parent = arg1;
  const path = arg2 as string;
  parent.deleteKey(path);
}

/**
 * Maps a Win32 delete status to a boolean, throwing coded errors for every
 * status other than success and `ERROR_FILE_NOT_FOUND`.
 *
 * @internal
 */
function deleteStatusToBoolean(operation: string, status: number): boolean {
  if (status === 0) return true;
  if (status === ERROR_FILE_NOT_FOUND) return false;
  throw status === ERROR_ACCESS_DENIED
    ? new RegistryError(`${operation} failed with error code ${status}`, {
      code: "VAEL_WIN32_ACCESS_DENIED",
      status,
    })
    : RegistryError.fromStatus(operation, status);
}

type RegistryApi = {
  readonly HKCR: Key;
  readonly HKCU: Key;
  readonly HKLM: Key;
  readonly HKU: Key;
  readonly HKPD: Key;
  readonly HKCC: Key;
  openKey: typeof openRegistryKey;
  createKey: typeof createRegistryKey;
  deleteKey: typeof deleteRegistryKey;
};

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
export const Registry: RegistryApi = {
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
  get HKCR(): Key {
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
  get HKCU(): Key {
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
  get HKLM(): Key {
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
  get HKU(): Key {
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
  get HKPD(): Key {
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
  get HKCC(): Key {
    return predefinedKey(HKEY_CURRENT_CONFIG, "HKEY_CURRENT_CONFIG");
  },
  openKey: openRegistryKey,
  createKey: createRegistryKey,
  deleteKey: deleteRegistryKey,
} as const;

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

function resolveRights(rights: OpenKeyOptions["rights"], view: RegistryOptions["view"]): number {
  let mask = typeof rights === "number"
    ? rights
    : rights === "write"
    ? Rights.WRITE
    : rights === "all-access"
    ? Rights.ALL_ACCESS
    : Rights.READ;
  if (view === "64") mask |= Rights.WOW64_64KEY;
  if (view === "32") mask |= Rights.WOW64_32KEY;
  return mask >>> 0;
}

function rootKey(root: RootKeyName): RegistryKey {
  return new RegistryKey(hkeyForRootName(root), root);
}

function withOpenedKey<T>(
  root: RootKeyName,
  subkey: string,
  access: number,
  fn: (key: RegistryKey) => T,
): T {
  assertRegistryName("subkey", subkey);
  const key = new RegistryKey(drv().openKey(hkeyForRootName(root), subkey, access), `${root}\\${subkey}`);
  try {
    return fn(key);
  } finally {
    key.close();
  }
}

/** Synchronously reads a typed registry value, or `null` when key or value is absent. */
export function getValueSync(
  root: RootKeyName,
  subkey: string,
  name?: string | null,
  options?: RegistryOptions,
): RegValue | null {
  ensureDriver();
  const access = resolveRights(undefined, options?.view);
  try {
    return withOpenedKey(root, subkey, access, (key) => {
      const result = key.getValue(name ?? "");
      return result === null ? null : rawToRegValue(result.type, result.data);
    });
  } catch (error) {
    if (error instanceof RegistryError && error.code === "VAEL_WIN32_NOT_FOUND") return null;
    throw error;
  }
}

/** Asynchronously reads a typed registry value, or `null` when absent. */
export async function getValue(
  root: RootKeyName,
  subkey: string,
  name?: string | null,
  options?: RegistryOptions,
): Promise<RegValue | null> {
  await ensureDriverAsync();
  return getValueSync(root, subkey, name, options);
}

/** Synchronously creates/opens `subkey` and writes a typed registry value. */
export function setValueSync(
  root: RootKeyName,
  subkey: string,
  name: string | null | undefined,
  value: RegValue,
  options?: RegistryOptions,
): void {
  ensureDriver();
  assertRegistryName("subkey", subkey);
  const { type, data } = regValueToRaw(value);
  const result = drv().createKey(hkeyForRootName(root), subkey, resolveRights("write", options?.view));
  const key = new RegistryKey(result.handle, `${root}\\${subkey}`, result.created);
  try {
    key.setValue(name ?? "", data, type);
  } finally {
    key.close();
  }
}

/** Asynchronously creates/opens `subkey` and writes a typed value. */
export async function setValue(
  root: RootKeyName,
  subkey: string,
  name: string | null | undefined,
  value: RegValue,
  options?: RegistryOptions,
): Promise<void> {
  await ensureDriverAsync();
  setValueSync(root, subkey, name, value, options);
}

/** Synchronously deletes a named value. Returns `false` only when absent. */
export function deleteValueSync(
  root: RootKeyName,
  subkey: string,
  name?: string | null,
  options?: RegistryOptions,
): boolean {
  ensureDriver();
  try {
    return withOpenedKey(root, subkey, resolveRights("write", options?.view), (key) =>
      key.deleteValue(name ?? ""));
  } catch (error) {
    if (error instanceof RegistryError && error.code === "VAEL_WIN32_NOT_FOUND") return false;
    throw error;
  }
}

/** Asynchronously deletes a named value. */
export async function deleteValue(
  root: RootKeyName,
  subkey: string,
  name?: string | null,
  options?: RegistryOptions,
): Promise<boolean> {
  await ensureDriverAsync();
  return deleteValueSync(root, subkey, name, options);
}

/** Synchronously deletes an empty registry subkey. */
export function deleteKeySync(root: RootKeyName, subkey: string, options?: RegistryOptions): boolean {
  ensureDriver();
  void options;
  assertRegistryName("subkey", subkey);
  return deleteStatusToBoolean("RegDeleteKeyW", drv().deleteKey(hkeyForRootName(root), subkey));
}

/** Asynchronously deletes an empty registry subkey. */
export async function deleteKey(
  root: RootKeyName,
  subkey: string,
  options?: RegistryOptions,
): Promise<boolean> {
  await ensureDriverAsync();
  return deleteKeySync(root, subkey, options);
}

/** Synchronously deletes a registry subkey and all descendants recursively. */
export function deleteTreeSync(root: RootKeyName, subkey: string, options?: RegistryOptions): boolean {
  ensureDriver();
  void options;
  assertRegistryName("subkey", subkey);
  if (subkey === "") {
    throw new RegistryError("Cannot delete a predefined registry root.", { code: "VAEL_WIN32_INVALID_ARGUMENT" });
  }
  return rootKey(root).deleteTree(subkey);
}

/** Asynchronously deletes a registry subkey tree recursively. */
export async function deleteTree(
  root: RootKeyName,
  subkey: string,
  options?: RegistryOptions,
): Promise<boolean> {
  await ensureDriverAsync();
  return deleteTreeSync(root, subkey, options);
}

/** Synchronously lists immediate subkey names under `subkey`. */
export function listKeysSync(root: RootKeyName, subkey: string, options?: RegistryOptions): string[] {
  ensureDriver();
  return withOpenedKey(root, subkey, resolveRights(undefined, options?.view), (key) => key.getSubKeyNames());
}

/** Asynchronously lists immediate subkey names. */
export async function listKeys(
  root: RootKeyName,
  subkey: string,
  options?: RegistryOptions,
): Promise<string[]> {
  await ensureDriverAsync();
  return listKeysSync(root, subkey, options);
}

/** Synchronously enumerates all values attached to `subkey`. */
export function listValuesSync(
  root: RootKeyName,
  subkey: string,
  options?: RegistryOptions,
): NamedRegValue[] {
  ensureDriver();
  return withOpenedKey(root, subkey, resolveRights(undefined, options?.view), (key) => {
    const out: NamedRegValue[] = [];
    for (const name of key.getValueNames()) {
      const result = key.getValue(name);
      if (result !== null) out.push({ name, data: rawToRegValue(result.type, result.data) });
    }
    return out;
  });
}

/** Asynchronously enumerates all values attached to `subkey`. */
export async function listValues(
  root: RootKeyName,
  subkey: string,
  options?: RegistryOptions,
): Promise<NamedRegValue[]> {
  await ensureDriverAsync();
  return listValuesSync(root, subkey, options);
}

/** Synchronously queries subkey/value counts and metadata for `subkey`. */
export function statKeySync(
  root: RootKeyName,
  subkey: string,
  options?: RegistryOptions,
): import("./types.ts").KeyStat {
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
export async function statKey(
  root: RootKeyName,
  subkey: string,
  options?: RegistryOptions,
): Promise<import("./types.ts").KeyStat> {
  await ensureDriverAsync();
  return statKeySync(root, subkey, options);
}

/** Synchronously opens an existing registry key (`RegistryKey`). */
export function openKeySync(root: RootKeyName, subkey: string, options?: OpenKeyOptions): RegistryKey {
  ensureDriver();
  assertRegistryName("subkey", subkey);
  const handle = drv().openKey(hkeyForRootName(root), subkey, resolveRights(options?.rights, options?.view));
  return new RegistryKey(handle, `${root}\\${subkey}`);
}

/** Asynchronously opens an existing registry key. */
export async function openKey(
  root: RootKeyName,
  subkey: string,
  options?: OpenKeyOptions,
): Promise<RegistryKey> {
  await ensureDriverAsync();
  return openKeySync(root, subkey, options);
}

/** Result of `createKey` / `createKeySync`. */
export interface CreateKeyResult {
  key: RegistryKey;
  created: boolean;
}

/** Synchronously creates or opens a registry key. */
export function createKeySync(root: RootKeyName, subkey: string, options?: OpenKeyOptions): CreateKeyResult {
  ensureDriver();
  assertRegistryName("subkey", subkey);
  const result = drv().createKey(
    hkeyForRootName(root),
    subkey,
    resolveRights(options?.rights ?? "all-access", options?.view),
  );
  return {
    key: new RegistryKey(result.handle, `${root}\\${subkey}`, result.created),
    created: result.created,
  };
}

/** Asynchronously creates or opens a registry key. */
export async function createKey(
  root: RootKeyName,
  subkey: string,
  options?: OpenKeyOptions,
): Promise<CreateKeyResult> {
  await ensureDriverAsync();
  return createKeySync(root, subkey, options);
}
