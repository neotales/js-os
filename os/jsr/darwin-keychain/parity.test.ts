import { equal, ok } from "@neotales/assert";
import { test, testAsync } from "@neotales/test";
import {
  getSecret,
  getSecretSync,
  isAvailable,
  KeychainError,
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

test("darwin-keychain::validation rejects NUL, empty, and non-string before backend access", () => {
  ok(thrown(() => getSecretSync("svc\0", "acct")) instanceof TypeError);
  ok(thrown(() => getSecretSync("", "acct")) instanceof RangeError);
  ok(thrown(() => saveSecretSync("svc", "acct\0", "x")) instanceof TypeError);
  ok(thrown(() => listSecretsSync("svc\0")) instanceof TypeError);
  let typeThrew = false;
  try {
    getSecretSync(7 as unknown as string, "acct");
  } catch (error) {
    typeThrew = error instanceof TypeError;
  }
  ok(typeThrew);
});

test("darwin-keychain::secret size cap is a coded RangeError", () => {
  const big = new Uint8Array(1024 * 1024 + 1).fill(65);
  const error = thrown(() => saveSecretSync("svc", "acct", big));
  ok(error instanceof RangeError);
  equal((error as { code?: string }).code, "VAEL_DARWIN_LIMIT_EXCEEDED");
});

test("darwin-keychain::unavailable Sync API throws coded KeychainError", (t) => {
  if (isAvailable()) {
    t.skip("keychain backend is available on this host");
    return;
  }
  const error = thrown(() => getSecretSync("svc", "acct"));
  ok(error instanceof KeychainError);
  ok((error as KeychainError).code.length > 0);
});

testAsync("darwin-keychain::async API rejects with coded errors when unavailable", async (t) => {
  if (isAvailable()) {
    t.skip("keychain backend is available on this host");
    return;
  }
  let code: string | undefined;
  try {
    await getSecret("svc", "acct");
  } catch (error) {
    code = error instanceof KeychainError ? error.code : undefined;
  }
  ok(typeof code === "string" && code.length > 0);
});

test("darwin-keychain::listSecrets entries never carry secret bytes (shape)", (t) => {
  if (!isAvailable()) {
    t.skip("keychain backend is unavailable on this host");
    return;
  }
  for (const entry of listSecretsSync("com.neotales.test")) {
    equal("secret" in entry, false);
    equal(typeof entry.service, "string");
    equal(typeof entry.account, "string");
  }
});
