import { equal, ok } from "@neotales/assert";
import { test, testAsync } from "@neotales/test";
import {
  dwordFromBytes,
  fileTimeToUnixMs,
  qwordFromBytes,
  writeU32,
  writeU64,
} from "./binary.ts";
import {
  getValue,
  getValueSync,
  isAvailable,
  parseRegistryPath,
  RegistryError,
  RegistryKey,
} from "./mod.ts";

test("win-registry::parseRegistryPath returns root and subkey fields", () => {
  const parsed = parseRegistryPath("HKEY_LOCAL_MACHINE\\Software\\Vael");
  equal(parsed.root, "HKLM");
  equal(parsed.subkey, "Software\\Vael");
  equal(parsed.subKey, "Software\\Vael");
  equal(parsed.hkey, 0x80000002n);
  equal(parseRegistryPath("HKCU").root, "HKCU");
  equal(parseRegistryPath("HKCU").subkey, "");
});

test("win-registry::parseRegistryPath rejects NUL and unknown roots with codes", () => {
  let nulCode: string | undefined;
  try {
    parseRegistryPath("HKCU\\Bad\0Name");
  } catch (error) {
    nulCode = (error as { code?: string }).code ?? (error instanceof TypeError ? "TypeError" : "?");
  }
  equal(nulCode, "TypeError");

  let unknownCode: string | undefined;
  try {
    parseRegistryPath("NOPE\\Software");
  } catch (error) {
    unknownCode = error instanceof RegistryError ? error.code : undefined;
  }
  equal(unknownCode, "VAEL_WIN32_INVALID_ARGUMENT");
});

test("win-registry::REG_DWORD decoding is unsigned (((>>> 0)))", () => {
  const bytes = new Uint8Array(4);
  writeU32(bytes, 0xffffffff);
  equal(dwordFromBytes(bytes), 4294967295);
  writeU32(bytes, 0x80000000);
  equal(dwordFromBytes(bytes), 2147483648);
  equal(dwordFromBytes(new Uint8Array([0, 0, 0, 1]), true), 1);
  let threw = false;
  try {
    dwordFromBytes(new Uint8Array([1, 2]));
  } catch (error) {
    threw = error instanceof RangeError;
  }
  ok(threw);
});

test("win-registry::REG_QWORD decoding is unsigned", () => {
  const bytes = new Uint8Array(8);
  writeU64(bytes, 0xffffffffffffffffn);
  equal(qwordFromBytes(bytes), 0xffffffffffffffffn);
  writeU64(bytes, 0x8000000000000000n);
  equal(qwordFromBytes(bytes), 0x8000000000000000n);
});

test("win-registry::FILETIME converts to Unix milliseconds", () => {
  // 2020-01-01T00:00:00Z in FILETIME ticks.
  const ticks = (1577836800 + 11644473600) * 10000000;
  equal(fileTimeToUnixMs(ticks), 1577836800000);
  equal(fileTimeToUnixMs(0), null);
});

test("win-registry::manual key close is idempotent without a backend", () => {
  const key = new RegistryKey(0x1234n, "HKCU\\Software\\Example");
  equal(key.closed, false);
  key.close();
  equal(key.closed, true);
  key.close();
  key[Symbol.dispose]();
  equal(key.closed, true);
});

test("win-registry::setInt32/setInt64 bounds are enforced before any backend call", () => {
  const key = new RegistryKey(0x1234n, "HKCU\\Software\\Example");
  const rangeError = (fn: () => unknown) => {
    try {
      fn();
      return false;
    } catch (error) {
      return error instanceof RangeError;
    }
  };
  ok(rangeError(() => key.setInt32("v", -1)));
  ok(rangeError(() => key.setInt32("v", 0x100000000)));
  ok(rangeError(() => key.setInt32("v", 1.5)));
  ok(rangeError(() => key.setInt64("v", -1n)));
  ok(rangeError(() => key.setInt64("v", 0x10000000000000000n)));
});

test("win-registry::NUL in value names is rejected with TypeError", () => {
  const key = new RegistryKey(0x1234n, "HKCU\\Software\\Example");
  let threw = false;
  try {
    key.getValue("bad\0name");
  } catch (error) {
    threw = error instanceof TypeError;
  }
  ok(threw);
});

testAsync("win-registry::top-level getValue returns null / coded errors off-Windows", async (t) => {
  if (isAvailable()) {
    t.skip("registry backend is available on this host");
    return;
  }
  let syncCode: string | undefined;
  try {
    getValueSync("HKCU", "Software\\Example", "Missing");
  } catch (error) {
    syncCode = error instanceof RegistryError ? error.code : undefined;
  }
  equal(syncCode, "VAEL_UNSUPPORTED_PLATFORM");

  let asyncCode: string | undefined;
  try {
    await getValue("HKCU", "Software\\Example", "Missing");
  } catch (error) {
    asyncCode = error instanceof RegistryError ? error.code : undefined;
  }
  equal(asyncCode, "VAEL_UNSUPPORTED_PLATFORM");
});
