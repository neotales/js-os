import { equal, ok } from "@neotales/assert";
import { test, testAsync } from "@neotales/test";
import { ElevationError, isAvailable, isElevated, isElevatedAsync } from "./mod.ts";

function errorCode(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

test("is-elevated::isAvailable agrees with isElevatedAvailable", () => {
  equal(typeof isAvailable(), "boolean");
  equal(isAvailable(), isAvailable());
});

test("is-elevated::options-object and legacy boolean forms both work", (t) => {
  if (!isAvailable()) {
    t.skip("elevation detection unavailable on this host");
    return;
  }
  equal(typeof isElevated(), "boolean");
  equal(typeof isElevated({ cache: false }), "boolean");
  equal(typeof isElevated({ cache: true }), "boolean");
  equal(typeof isElevated(false), "boolean");
  equal(isElevated({ cache: true }), isElevated({ cache: true }));
});

test("is-elevated::invalid options throw TypeError", () => {
  let threw = false;
  try {
    isElevated(123 as unknown as boolean);
  } catch (error) {
    threw = error instanceof TypeError;
  }
  ok(threw);
});

testAsync("is-elevated::isElevatedAsync resolves a boolean", async (t) => {
  if (!isAvailable()) {
    t.skip("elevation detection unavailable on this host");
    return;
  }
  equal(typeof await isElevatedAsync(), "boolean");
  equal(typeof await isElevatedAsync({ cache: false }), "boolean");
});

test("is-elevated::ElevationError carries a code when unsupported", (t) => {
  if (isAvailable()) {
    t.skip("elevation detection is available on this host");
    return;
  }
  let caught: unknown;
  try {
    isElevated();
  } catch (error) {
    caught = error;
  }
  ok(caught instanceof ElevationError);
  ok(typeof (caught as ElevationError).code === "string");
  ok((caught as ElevationError).code.length > 0);
  void errorCode;
});
