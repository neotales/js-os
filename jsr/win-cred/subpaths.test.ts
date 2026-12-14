import { equal, ok } from "@neotales/assert";
import { test } from "@neotales/test";
import * as mod from "./mod.ts";
import * as vael from "./vael.ts";
import * as bun from "./bun.ts";
import * as deno from "./deno.ts";
import * as node from "./node.ts";
import * as txiki from "./txiki.ts";

const ERR = "WinCredError";
const ALL = { mod, vael, bun, deno, node, txiki } as const;

test("win-cred::subpaths export the exact mod.ts API surface", () => {
  const want = Object.keys(mod).sort().join(",");
  for (const [name, api] of Object.entries(ALL)) {
    equal(Object.keys(api).sort().join(","), want, name);
  }
});

test("win-cred::subpaths validate arguments before backend access", () => {
  for (const [name, api] of Object.entries(ALL)) {
    let threw = false;
    try {
      api.getSecretSync("", "acct");
    } catch (error) {
      threw = error instanceof RangeError;
    }
    ok(threw, name);
  }
});

test("win-cred::vael subpath is unavailable without the Vael accessor", (t) => {
  equal(typeof vael.isAvailable(), "boolean");
  if (vael.isAvailable()) {
    t.skip("vael backend available on this host");
    return;
  }
  let error: unknown;
  try {
    vael.getSecretSync("svc", "acct");
  } catch (caught) {
    error = caught;
  }
  ok(error instanceof vael.WinCredError, "expected WinCredError");
  const code = (error as { code?: string }).code;
  ok(
    code === "VAEL_UNSUPPORTED_RUNTIME" ||
      code === "VAEL_UNSUPPORTED_PLATFORM" ||
      code === "VAEL_WIN32_SYSTEM",
    code,
  );
});

test("win-cred::txiki *Sync methods throw VAEL_UNSUPPORTED_RUNTIME", () => {
  let code: string | undefined;
  try {
    txiki.getSecretSync("svc", "acct");
  } catch (error) {
    code = (error as { code?: string }).code;
  }
  equal(code, "VAEL_UNSUPPORTED_RUNTIME");
});

test("win-cred::bun/deno/node subpaths report boolean availability", () => {
  equal(typeof bun.isAvailable(), "boolean");
  equal(typeof deno.isAvailable(), "boolean");
  equal(typeof node.isAvailable(), "boolean");
});

test("win-cred::target helpers round-trip through every subpath", () => {
  for (const [, api] of Object.entries(ALL)) {
    const target = api.targetNameFor("svc", "acct");
    equal(target, "svc/acct");
    equal(api.parseCredTargetName(target).service, "svc");
    equal(api.parseCredTargetName(target).account, "acct");
    equal(api.MAX_CREDENTIAL_BLOB_BYTES, 2560);
  }
});
