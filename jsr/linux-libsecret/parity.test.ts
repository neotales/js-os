import { equal, ok } from "@neotales/assert";
import { test, testAsync } from "@neotales/test";
import {
  getSecret,
  getSecretSync,
  isAvailable,
  LibsecretError,
  listAccountsSync,
  listSecretsSync,
  saveSecretSync,
} from "./mod.ts";

function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("expected an error");
}

test("linux-libsecret::NUL and empty validation run before any backend call", () => {
  ok(thrown(() => getSecretSync("svc\0", "acct")) instanceof RangeError);
  ok(thrown(() => getSecretSync("", "acct")) instanceof RangeError);
  ok(thrown(() => saveSecretSync("svc", "acct", "a\0b")) instanceof RangeError);
  ok(thrown(() => listSecretsSync("svc\0")) instanceof RangeError);
  ok(thrown(() => listAccountsSync("")) instanceof RangeError);
  let typeThrew = false;
  try {
    getSecretSync(42 as unknown as string, "acct");
  } catch (error) {
    typeThrew = error instanceof TypeError;
  }
  ok(typeThrew);
});

test("linux-libsecret::secret size cap is a coded RangeError before backend access", () => {
  const big = new Uint8Array(1024 * 1024 + 1).fill(65);
  const error = thrown(() => saveSecretSync("svc", "acct", big));
  ok(error instanceof RangeError);
  equal((error as { code?: string }).code, "VAEL_LINUX_LIMIT_EXCEEDED");
});

test("linux-libsecret::unavailable Sync API throws coded LibsecretError", (t) => {
  if (isAvailable()) {
    t.skip("libsecret backend is available on this host");
    return;
  }
  const error = thrown(() => getSecretSync("svc", "acct"));
  ok(error instanceof LibsecretError);
  ok(typeof (error as LibsecretError).code === "string");
  ok((error as LibsecretError).code.length > 0);
});

testAsync("linux-libsecret::async API rejects with coded errors when unavailable", async (t) => {
  if (isAvailable()) {
    t.skip("libsecret backend is available on this host");
    return;
  }
  let code: string | undefined;
  try {
    await getSecret("svc", "acct");
  } catch (error) {
    code = error instanceof LibsecretError ? error.code : undefined;
  }
  ok(typeof code === "string" && code.length > 0);
});

test("linux-libsecret::listSecrets entries never carry secret bytes (shape)", (t) => {
  if (!isAvailable()) {
    t.skip("libsecret backend is unavailable on this host");
    return;
  }
  for (const entry of listSecretsSync("neotales-js-linux-libsecret-test")) {
    equal("secret" in entry, false);
    equal(typeof entry.service, "string");
    equal(typeof entry.account, "string");
  }
  equal(Array.isArray(listAccountsSync("neotales-js-linux-libsecret-test")), true);
});
