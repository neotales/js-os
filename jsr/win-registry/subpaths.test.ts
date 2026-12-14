import { equal, ok } from "@neotales/assert";
import { test, testAsync } from "@neotales/test";
import { createRegistryApi, type RegistryDriverProvider } from "./registry_core.ts";
import type { RegistryBackend } from "./types.ts";
import { stringToWide, Types } from "./types.ts";
import * as mod from "./mod.ts";
import * as vael from "./vael.ts";
import * as bun from "./bun.ts";
import * as deno from "./deno.ts";
import * as node from "./node.ts";
import * as txiki from "./txiki.ts";

const ALL = { mod, vael, bun, deno, node, txiki } as const;

test("win-registry::subpaths export the exact mod.ts API surface", () => {
  const want = Object.keys(mod).sort().join(",");
  for (const [name, api] of Object.entries(ALL)) {
    equal(Object.keys(api).sort().join(","), want, name);
  }
});

test("win-registry::subpaths expose Registry facade and errors", () => {
  for (const [name, api] of Object.entries(ALL)) {
    equal(typeof api.Registry, "object", name);
    equal(typeof api.RegistryKey, "function", name);
    ok(api.RegistryError.prototype instanceof Error, name);
    equal(typeof api.isAvailable(), "boolean", name);
    equal(api.isAvailable(), api.isRegistryAvailable(), name);
  }
});

test("win-registry::txiki sync helpers stay unsupported without async load", () => {
  equal(txiki.isAvailable(), false);
});

function fakeProvider(label: string, handleBase: bigint): { calls: string[]; provider: RegistryDriverProvider } {
  const calls: string[] = [];
  let next = handleBase;
  const backend: RegistryBackend = {
    openKey(_hkey: bigint, subKey: string, _access: number): bigint {
      calls.push(`${label}:openKey:${subKey}`);
      return next++;
    },
    createKey(_hkey: bigint, subKey: string, _access: number): { handle: bigint; created: boolean } {
      calls.push(`${label}:createKey:${subKey}`);
      return { handle: next++, created: true };
    },
    closeKey(_hkey: bigint): void {
      calls.push(`${label}:closeKey`);
    },
    deleteKey(_hkey: bigint, subKey: string): number {
      calls.push(`${label}:deleteKey:${subKey}`);
      return 0;
    },
    deleteValue(_hkey: bigint, valueName: string): number {
      calls.push(`${label}:deleteValue:${valueName}`);
      return 0;
    },
    enumKeyNames(_hkey: bigint, _index: number, _bufSize: number): string | null {
      calls.push(`${label}:enumKeyNames`);
      return null;
    },
    enumValueNames(_hkey: bigint, _index: number, _bufSize: number): string | null {
      calls.push(`${label}:enumValueNames`);
      return null;
    },
    queryValue(_hkey: bigint, valueName: string): { data: Uint8Array; type: number } | null {
      calls.push(`${label}:queryValue:${valueName}`);
      return { data: stringToWide(label), type: Types.SZ };
    },
    queryInfoKey(_hkey: bigint) {
      calls.push(`${label}:queryInfoKey`);
      return {
        subKeyCount: 0,
        maxSubKeyLength: 0,
        valueCount: 1,
        maxValueNameLength: 10,
        maxValueLength: 10,
        lastWriteTime: 0,
      };
    },
    setValue(_hkey: bigint, valueName: string, _type: number, _data: Uint8Array): void {
      calls.push(`${label}:setValue:${valueName}`);
    },
  };
  const provider: RegistryDriverProvider = {
    isAvailable(): boolean {
      calls.push(`${label}:isAvailable`);
      return true;
    },
    getDriverSync(): RegistryBackend {
      calls.push(`${label}:getDriverSync`);
      return backend;
    },
    async getDriverAsync(): Promise<RegistryBackend> {
      calls.push(`${label}:getDriverAsync`);
      return backend;
    },
  };
  return { calls, provider };
}

function exerciseIsolation(firstLabel: string, secondLabel: string): void {
  const first = fakeProvider(firstLabel, 0x10000n);
  const second = fakeProvider(secondLabel, 0x20000n);
  const apiFirst = createRegistryApi(first.provider);
  const apiSecond = createRegistryApi(second.provider);

  ok(apiFirst !== apiSecond, "apis differ");
  ok(apiFirst.openKeySync !== apiSecond.openKeySync, "openKeySync differs");
  ok(apiFirst.Registry !== apiSecond.Registry, "Registry differs");
  ok(apiFirst.RegistryKey === mod.RegistryKey, "RegistryKey is the shared base class");
  ok(apiSecond.RegistryKey === mod.RegistryKey, "RegistryKey is the shared base class");

  // Probe the second-created API first: it must not poison the first.
  equal(apiSecond.isAvailable(), true);
  ok(second.calls.includes(`${secondLabel}:isAvailable`), "second provider consulted");
  equal(first.calls.length, 0, "first provider untouched by second probe");

  equal(apiFirst.isAvailable(), true);
  ok(first.calls.includes(`${firstLabel}:isAvailable`), "first provider consulted after second");
  equal(apiFirst.isRegistryAvailable(), true);

  // Top-level sync open + key reads/writes stay on their own provider.
  const keyFirst = apiFirst.openKeySync("HKCU", "Software\\First");
  ok(first.calls.includes(`${firstLabel}:openKey:Software\\First`));
  ok(!second.calls.some((c: string) => c.includes(":openKey:")), "second not consulted for first openKey");
  ok(keyFirst instanceof mod.RegistryKey, "keyFirst instanceof exported RegistryKey");
  ok(keyFirst instanceof apiFirst.RegistryKey, "keyFirst instanceof apiFirst.RegistryKey");
  equal(keyFirst.getString("Theme"), firstLabel);
  ok(first.calls.includes(`${firstLabel}:queryValue:Theme`));

  const secondBeforeSet = second.calls.length;
  keyFirst.setString("Theme", "dark");
  ok(first.calls.includes(`${firstLabel}:setValue:Theme`));
  equal(second.calls.length, secondBeforeSet, "second provider untouched by first setValue");

  // Registry facade open on the second API uses only the second provider.
  const keySecond = apiSecond.Registry.openKey("HKCU\\Software\\Second");
  ok(second.calls.includes(`${secondLabel}:openKey:Software\\Second`));
  ok(keySecond instanceof mod.RegistryKey, "keySecond instanceof exported RegistryKey");
  equal(keySecond.getString("Theme"), secondLabel);
  ok(second.calls.includes(`${secondLabel}:queryValue:Theme`));

  const secondBeforeRoot = second.calls.length;
  const rootFirst = apiFirst.Registry.HKCU.openKey("Software\\Root");
  ok(first.calls.includes(`${firstLabel}:openKey:Software\\Root`), "HKCU root key uses first provider");
  equal(second.calls.length, secondBeforeRoot, "second provider untouched by first HKCU root");
  equal(rootFirst.getString("Theme"), firstLabel);

  // Child keys inherit the owning instance's provider.
  const childFirst = keyFirst.openKey("Child");
  equal(childFirst.getString("Theme"), firstLabel);
  ok(first.calls.includes(`${firstLabel}:openKey:Child`));

  // createKey (top-level sync + facade) isolation.
  const createdSecond = apiSecond.createKeySync("HKLM", "Software\\Made");
  ok(second.calls.includes(`${secondLabel}:createKey:Software\\Made`));
  equal(createdSecond.key.getString("Theme"), secondLabel);
}

test("win-registry::createRegistryApi instances are isolated A then B", () => {
  exerciseIsolation("A", "B");
});

test("win-registry::createRegistryApi instances are isolated B then A", () => {
  exerciseIsolation("B", "A");
});

testAsync("win-registry::async helpers stay on their own provider", async () => {
  const a = fakeProvider("A", 0x30000n);
  const b = fakeProvider("B", 0x40000n);
  const apiA = createRegistryApi(a.provider);
  const apiB = createRegistryApi(b.provider);

  const valueB = await apiB.getValue("HKCU", "Software\\Async", "Theme");
  equal(valueB?.type, "sz");
  equal(valueB?.type === "sz" ? valueB.value : "", "B");
  ok(b.calls.includes("B:queryValue:Theme"));
  equal(a.calls.length, 0, "A untouched by B async getValue");

  const openedA = await apiA.openKey("HKCU", "Software\\Async");
  ok(a.calls.includes("A:openKey:Software\\Async"), "A async openKey consulted");
  equal(openedA.getString("Theme"), "A");
});
