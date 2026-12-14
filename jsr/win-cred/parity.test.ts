import { equal, ok } from "@neotales/assert";
import { test, testAsync } from "@neotales/test";
import {
  getSecret,
  getSecretSync,
  isAvailable,
  listSecretsSync,
  parseCredTargetName,
  saveSecretSync,
  targetNameFor,
  WinCredError,
} from "./mod.ts";

function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("expected an error");
}

test("win-cred::target naming uses {service}/{account} (vael:win32/cred)", () => {
  equal(targetNameFor("myapp", "token"), "myapp/token");
  equal(targetNameFor("svc", "a/b"), "svc/a/b");
  equal(parseCredTargetName("myapp/token").service, "myapp");
  equal(parseCredTargetName("myapp/token").account, "token");
  equal(parseCredTargetName("svc/a/b").account, "a/b");
  equal(parseCredTargetName("plain").service, null);
  equal(parseCredTargetName("plain").account, null);
});

test("win-cred::service rejects '/' so targets round-trip", () => {
  const error = thrown(() => targetNameFor("my/service", "acct"));
  ok(error instanceof TypeError);
  equal((error as { code?: string }).code, "VAEL_WIN32_INVALID_TARGET");
  ok(thrown(() => getSecretSync({ service: "my/service", account: "acct" })) instanceof TypeError);
  // Account may contain '/': only the first separator delimits service.
  const parsed = parseCredTargetName(targetNameFor("svc", "a/b"));
  equal(parsed.service, "svc");
  equal(parsed.account, "a/b");
});

test("win-cred::validation rejects NUL/empty before backend access", () => {
  ok(thrown(() => targetNameFor("svc\0", "acct")) instanceof TypeError);
  ok(thrown(() => targetNameFor("", "acct")) instanceof RangeError);
  ok(thrown(() => getSecretSync("svc\0", "acct")) instanceof TypeError);
  ok(thrown(() => getSecretSync({ service: "svc", account: "a\0b" })) instanceof TypeError);
  ok(thrown(() => getSecretSync({} as never)) instanceof TypeError);
  ok(thrown(() => listSecretsSync("svc\0")) instanceof TypeError);
});

test("win-cred::2560-byte cap is a coded RangeError before backend access", () => {
  const big = new Uint8Array(2561).fill(65);
  const error = thrown(() => saveSecretSync("svc", "acct", big));
  ok(error instanceof RangeError);
  equal((error as { code?: string }).code, "VAEL_WIN32_LIMIT_EXCEEDED");
  // Exactly at the cap must NOT trip the size validation (backend may be
  // unavailable on this host, but the error must not be the limit error).
  const atCap = thrown(() => saveSecretSync("svc", "acct", new Uint8Array(2560).fill(65)));
  ok(((atCap as { code?: string }).code ?? "") !== "VAEL_WIN32_LIMIT_EXCEEDED" || isAvailable());
});

test("win-cred::unavailable Sync API throws coded WinCredError", (t) => {
  if (isAvailable()) {
    t.skip("credential backend is available on this host");
    return;
  }
  const error = thrown(() => getSecretSync("svc", "acct"));
  ok(error instanceof WinCredError);
  ok((error as WinCredError).code.length > 0);
});

testAsync("win-cred::async API rejects with coded errors when unavailable", async (t) => {
  if (isAvailable()) {
    t.skip("credential backend is available on this host");
    return;
  }
  let code: string | undefined;
  try {
    await getSecret({ service: "svc", account: "acct" });
  } catch (error) {
    code = error instanceof WinCredError ? error.code : undefined;
  }
  ok(typeof code === "string" && code.length > 0);
});

test("win-cred::listSecrets entries never carry secret bytes (shape)", (t) => {
  if (!isAvailable()) {
    t.skip("credential backend is unavailable on this host");
    return;
  }
  for (const entry of listSecretsSync("neotales-test")) {
    equal("secret" in entry, false);
    equal(typeof entry.targetName, "string");
  }
});
