import { equal } from "@neotales/assert";
import { test } from "@neotales/test";
import { retaining } from "./retain.ts";

type GcHost = {
  Bun?: { gc?: (force: boolean) => void };
  gc?: (force: boolean) => void;
};

function forcedGc(): ((force: boolean) => void) | undefined {
  const host = globalThis as GcHost;
  return host.Bun?.gc ?? host.gc;
}

test("win-registry retaining keeps owners alive during a forced GC", (t) => {
  const gc = forcedGc();
  if (!gc) t.skip("forced GC is only available on Bun or Node --expose-gc");
  const owners = [new Uint8Array([1]), new Uint8Array([2]), new Uint8Array([3])];
  const weak = owners.map((owner) => new WeakRef(owner));
  retaining(owners, () => {
    gc(true);
    equal(weak.every((ref) => ref.deref() !== undefined), true);
  });
});

test("win-registry retaining pins nothing after it returns", (t) => {
  const gc = forcedGc();
  if (!gc) t.skip("forced GC is only available on Bun or Node --expose-gc");
  const weak = (() => {
    const owner = new Uint8Array([1, 2, 3]);
    const ref = new WeakRef(owner);
    retaining([owner], () => owner.byteLength);
    return ref;
  })();
  gc(true);
  gc(true);
  equal(weak.deref(), undefined);
});
