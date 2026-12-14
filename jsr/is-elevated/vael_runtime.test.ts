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

test("Vael node:process wins over the global process accessor", () => {
  const requested: string[] = [];
  const processHost = { getBuiltinModule() { throw new Error("must not fall back"); } };
  const method = vaelElevationMethod(
    lookup({
      "vael:os/user": undefined,
      "vael:os": { platform: "linux" },
      "node:process": { geteuid: () => 0 },
    }, requested),
    processHost,
  );
  equal(method?.(), true);
  equal(requested.join(","), "vael:os/user,vael:os,node:process");
});

test("Vael capability denial never falls back to the global process host", () => {
  const requested: string[] = [];
  let processCalls = 0;
  const proc = {
    getBuiltinModule(specifier: string) {
      processCalls++;
      void specifier;
      return { geteuid: () => 0 };
    },
  };
  // Vael explicitly denies node:process (undefined): the sandbox boundary
  // must hold even though the global process host could provide it.
  const method = vaelElevationMethod(lookup({
    "vael:os/user": undefined,
    "vael:os": { platform: "linux" },
    "node:process": undefined,
  }, requested), proc);
  equal(method, undefined);
  equal(processCalls, 0);
});

test("throwing Vael node lookup does not fall back to process", () => {
  let processCalls = 0;
  const failure = new Error("denied");
  throws(() => vaelElevationMethod((specifier) => {
    if (specifier === "vael:os/user") return undefined;
    if (specifier === "vael:os") return { platform: "linux" };
    throw failure;
  }, { getBuiltinModule() { processCalls++; return { geteuid: () => 0 }; } }), Error);
  equal(processCalls, 0);
});

test("unknown Vael platform does not use effective UID fallbacks", () => {
  let processCalls = 0;
  equal(vaelElevationMethod(lookup({
    "vael:os/user": undefined,
    "vael:os": { platform: "unknown" },
  }, []), { getBuiltinModule() { processCalls++; return { geteuid: () => 0 }; } }), undefined);
  equal(processCalls, 0);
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
