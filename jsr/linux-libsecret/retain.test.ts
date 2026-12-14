import { equal } from "@neotales/assert";
import { test } from "@neotales/test";
import { retainAlive } from "./retain.ts";

type GcHost = {
  Bun?: { gc?: (force: boolean) => void };
  gc?: (force: boolean) => void;
};

function forcedGc(): ((force: boolean) => void) | undefined {
  const host = globalThis as GcHost;
  return host.Bun?.gc ?? host.gc;
}

test("linux-libsecret retainAlive pins nothing after it returns", (t) => {
  const gc = forcedGc();
  if (!gc) t.skip("forced GC is only available on Bun or Node --expose-gc");
  const weak = (() => {
    const owner = new Uint8Array([1, 2, 3]);
    const ref = new WeakRef(owner);
    retainAlive([owner]);
    return ref;
  })();
  gc(true);
  gc(true);
  equal(weak.deref(), undefined);
});
