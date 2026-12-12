import { equal, throws } from "@neotales/assert";
import { test } from "@neotales/test";
import { vaelElevationMethod } from "./vael_runtime.ts";

function lookup(modules: Record<string, unknown>, requested: string[]): (name: string) => unknown {
  return (name) => {
    requested.push(name);
    return modules[name];
  };
}

test("Vael elevation prefers native capability and binds its receiver", () => {
  const requested: string[] = [];
  const native = {
    calls: 0,
    isElevated() {
      this.calls++;
      return true;
    },
  };
  const method = vaelElevationMethod(lookup({
    "vael:os/user": native,
    "node:process": { geteuid: () => 42 },
  }, requested));
  equal(method?.(), true);
  equal(native.calls, 1);
  equal(requested.includes("node:process"), false);
});

test("Vael elevation falls back to an available Unix effective UID method", () => {
  const requested: string[] = [];
  const proc = { uid: 0, geteuid() { return this.uid; } };
  const method = vaelElevationMethod(lookup({
    "vael:os/user": undefined,
    "vael:os": { platform: "linux" },
    "node:process": proc,
  }, requested));
  equal(method?.(), true);
  equal(requested.join(","), "vael:os/user,vael:os,node:process");
});

test("Vael-only native method works without process module", () => {
  const method = vaelElevationMethod(lookup({
    "vael:os/user": { isElevated: () => false },
  }, []));
  equal(method?.(), false);
});

test("Vael elevation remains unavailable when both APIs are missing", () => {
  equal(vaelElevationMethod(lookup({}, [])), undefined);
});

test("Vael elevation propagates native operational errors without fallback", () => {
  const requested: string[] = [];
  const failure = new Error("permission denied");
  const method = vaelElevationMethod(lookup({
    "vael:os/user": { isElevated() { throw failure; } },
    "node:process": { geteuid: () => 0 },
  }, requested));
  throws(() => method?.(), Error);
  equal(requested.includes("node:process"), false);
});

test("Vael Windows does not infer elevation from an effective UID", () => {
  const requested: string[] = [];
  equal(vaelElevationMethod(lookup({
    "vael:os": { platform: "windows" },
    "node:process": { geteuid: () => 0 },
  }, requested)), undefined);
  equal(requested.includes("node:process"), false);
});
