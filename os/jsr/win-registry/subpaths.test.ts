import { equal, ok } from "@neotales/assert";
import { test } from "@neotales/test";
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
