import { equal, ok } from "@neotales/assert";
import { test } from "@neotales/test";
import * as mod from "./mod.ts";
import * as vael from "./vael.ts";
import * as bun from "./bun.ts";
import * as deno from "./deno.ts";
import * as node from "./node.ts";
import * as txiki from "./txiki.ts";

const ALL = { mod, vael, bun, deno, node, txiki } as const;

test("is-elevated::subpaths export the exact mod.ts API surface", () => {
  const want = Object.keys(mod).sort().join(",");
  for (const [name, api] of Object.entries(ALL)) {
    equal(Object.keys(api).sort().join(","), want, name);
  }
});

test("is-elevated::every subpath reports boolean availability", () => {
  for (const [, api] of Object.entries(ALL)) {
    equal(typeof api.isAvailable(), "boolean");
    equal(typeof api.isElevatedAvailable(), "boolean");
    equal(api.isElevatedAvailable(), api.isAvailable());
  }
});

test("is-elevated::vael subpath throws a coded error when denied", (t) => {
  if (vael.isAvailable()) {
    equal(typeof vael.isElevated(), "boolean");
    return;
  }
  let code: string | undefined;
  try {
    vael.isElevated();
  } catch (error) {
    code = (error as { code?: string }).code;
    ok(error instanceof mod.ElevationError);
  }
  equal(code, "VAEL_UNSUPPORTED_RUNTIME");
});

test("is-elevated::node and bun subpaths agree with the uid on Unix", (t) => {
  const proc = (globalThis as { process?: { platform?: string; geteuid?: () => number } }).process;
  if (proc?.platform === "win32" || typeof proc?.geteuid !== "function") {
    t.skip("no Unix uid source via process");
    return;
  }
  const expected = proc.geteuid() === 0;
  equal(node.isElevated(), expected);
  equal(bun.isElevated(), expected);
  equal(mod.isElevated(), expected);
});

test("is-elevated::txiki sync throws on Windows hosts only", (t) => {
  const proc = (globalThis as { process?: { platform?: string } }).process;
  const nav = (globalThis as { navigator?: { userAgentData?: { platform?: string } } }).navigator;
  const isWindows = proc?.platform === "win32" || nav?.userAgentData?.platform === "Windows";
  if (!isWindows) {
    t.skip("not a Windows host");
    return;
  }
  let code: string | undefined;
  try {
    txiki.isElevated();
  } catch (error) {
    code = (error as { code?: string }).code;
  }
  equal(code, "VAEL_UNSUPPORTED_RUNTIME");
});

test("is-elevated::deno subpath is inert without the Deno global", (t) => {
  if (typeof (globalThis as { Deno?: unknown }).Deno === "undefined") {
    equal(deno.isAvailable(), false);
    return;
  }
  t.skip("Deno global present");
});
