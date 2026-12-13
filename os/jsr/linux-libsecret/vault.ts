/** Linux libsecret vault helpers. @module @neotales/linux-libsecret */

import {
  getLibsecretBindingsAsync,
  getLibsecretBindingsSync,
  LibsecretErrorHandle,
  linuxLibsecretUnavailableError,
  type SecretSchemaHandle,
} from "./ffi.ts";
import { LibsecretError, withCode } from "./errors.ts";
import type { LibsecretBindings, LibsecretEntry, LibsecretOptions } from "./types.ts";
import { assertText, decodeSecretText, decodeUtf8 } from "./encoding.ts";

export type { LibsecretEntry, LibsecretOptions } from "./types.ts";
export { LibsecretError } from "./errors.ts";

const textEncoder = new TextEncoder();
const MAX_SECRET_BYTES = 1024 * 1024;
const MAX_LIST_ENTRIES = 4096;

/** Internal synchronous vault backend (FFI bindings or guarded Vael module). */
interface VaultBackend {
  getSecret(service: string, account: string): Uint8Array | null;
  saveSecret(service: string, account: string, secret: string, options?: LibsecretOptions): void;
  removeSecret(service: string, account: string): boolean;
  listEntries(service?: string): LibsecretEntry[];
}

/** Runtime forcing for the subpath entrypoints (`./bun`, `./vael`, …). */
export type VaultRuntime = "auto" | "vael" | "bun" | "deno" | "node" | "txiki";

function vaelGetter(): ((specifier: string) => unknown) | undefined {
  const vael = (globalThis as { Vael?: { getBuiltInModule?: (s: string) => unknown } }).Vael;
  return typeof vael?.getBuiltInModule === "function"
    ? (specifier) => vael.getBuiltInModule!(specifier)
    : undefined;
}

interface VaelLibsecretModule {
  isAvailable?: () => boolean;
  getSecretSync(service: string, account: string): Uint8Array | null;
  saveSecretSync(
    service: string,
    account: string,
    secret: string | Uint8Array,
    options?: LibsecretOptions,
  ): void;
  removeSecretSync(service: string, account: string): boolean;
  listSecretsSync(service?: string): readonly LibsecretEntry[];
}

function vaelModule(forced: VaultRuntime): VaelLibsecretModule | undefined {
  const getter = vaelGetter();
  if (getter === undefined) {
    if (forced === "vael") {
      throw new LibsecretError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "vael:linux/libsecret requires the VaelJS runtime (Vael.getBuiltInModule is unavailable).",
      );
    }
    return undefined;
  }
  const mod = getter("vael:linux/libsecret") as VaelLibsecretModule | undefined;
  if (mod && typeof mod.getSecretSync === "function") return mod;
  // Explicit capability denial: never bypass via process.getBuiltinModule.
  throw new LibsecretError(
    "VAEL_UNSUPPORTED_RUNTIME",
    "vael:linux/libsecret was denied by the VaelJS capability accessor.",
  );
}

function wrapVaelError(error: unknown): LibsecretError {
  if (error instanceof LibsecretError) return error;
  const code = (error as { code?: unknown })?.code;
  if (code === "VAEL_UNSUPPORTED_PLATFORM") return linuxLibsecretUnavailableError();
  const message = error instanceof Error ? error.message : String(error);
  return new LibsecretError(
    typeof code === "string" ? code : "VAEL_LINUX_SYSTEM",
    message,
    { cause: error },
  );
}

function vaelBackend(mod: VaelLibsecretModule): VaultBackend {
  return {
    getSecret(service, account) {
      try {
        return mod.getSecretSync(service, account);
      } catch (error) {
        throw wrapVaelError(error);
      }
    },
    saveSecret(service, account, secret, options) {
      try {
        mod.saveSecretSync(service, account, secret, options);
      } catch (error) {
        throw wrapVaelError(error);
      }
    },
    removeSecret(service, account) {
      try {
        return mod.removeSecretSync(service, account);
      } catch (error) {
        throw wrapVaelError(error);
      }
    },
    listEntries(service) {
      let entries: readonly LibsecretEntry[];
      try {
        entries = mod.listSecretsSync(service);
      } catch (error) {
        throw wrapVaelError(error);
      }
      if (entries.length > MAX_LIST_ENTRIES) {
        throw new LibsecretError(
          "VAEL_LINUX_LIMIT_EXCEEDED",
          `libsecret listing exceeds ${MAX_LIST_ENTRIES} entries.`,
        );
      }
      return [...entries].map((e) => ({
        service: e.service,
        account: e.account,
        label: e.label ?? null,
        created: e.created ?? null,
        modified: e.modified ?? null,
      }));
    },
  };
}

function ffiBackend(bindings: LibsecretBindings): VaultBackend {
  let schema: SecretSchemaHandle | null = null;
  function getSchema(): SecretSchemaHandle {
    if (schema !== null) return schema;
    const value = bindings.secretSchemaNew(
      "org.freedesktop.Secret.Generic",
      0,
      "service",
      0,
      "account",
      0,
      null,
    );
    if (value === null) {
      throw new LibsecretError("VAEL_LINUX_SYSTEM", "Failed to create libsecret schema.");
    }
    schema = value;
    return value;
  }
  return {
    getSecret(service, account) {
      const errorOut = new LibsecretErrorHandle();
      const password = bindings.secretPasswordLookupSync(
        getSchema(),
        null,
        errorOut,
        "service",
        service,
        "account",
        account,
        null,
      );
      const error = errorOut.error();
      if (error !== null) throw withCode(error, "VAEL_LINUX_SYSTEM");
      if (password === null) return null;
      try {
        const bytes = textEncoder.encode(password.text());
        if (bytes.byteLength > MAX_SECRET_BYTES) {
          throw new LibsecretError(
            "VAEL_LINUX_LIMIT_EXCEEDED",
            `Secret exceeds the ${MAX_SECRET_BYTES}-byte limit.`,
          );
        }
        return bytes;
      } finally {
        password.forgetText();
        bindings.secretPasswordFree(password);
      }
    },
    saveSecret(service, account, secret, options) {
      const errorOut = new LibsecretErrorHandle();
      const stored = bindings.secretPasswordStoreSync(
        getSchema(),
        options?.collection ?? "default",
        options?.label ?? `${service}/${account}`,
        secret,
        null,
        errorOut,
        "service",
        service,
        "account",
        account,
        null,
      );
      const error = errorOut.error();
      if (error !== null) throw withCode(error, "VAEL_LINUX_SYSTEM");
      if (!stored) {
        throw new LibsecretError("VAEL_LINUX_SYSTEM", "Failed to store secret.");
      }
    },
    removeSecret(service, account) {
      const errorOut = new LibsecretErrorHandle();
      const cleared = bindings.secretPasswordClearSync(
        getSchema(),
        null,
        errorOut,
        "service",
        service,
        "account",
        account,
        null,
      );
      const error = errorOut.error();
      if (error !== null) throw withCode(error, "VAEL_LINUX_SYSTEM");
      return cleared;
    },
    listEntries(service) {
      if (bindings.listSecretRecords === undefined) {
        throw new LibsecretError(
          "VAEL_LINUX_UNAVAILABLE",
          "Linux keyring enumeration is unavailable in this runtime.",
        );
      }
      // Metadata-only listing: the internal enumeration reads secret bytes;
      // strip them and scrub the temporary buffers immediately.
      const records = bindings.listSecretRecords(service);
      try {
        if (records.length > MAX_LIST_ENTRIES) {
          throw new LibsecretError(
            "VAEL_LINUX_LIMIT_EXCEEDED",
            `libsecret listing exceeds ${MAX_LIST_ENTRIES} entries.`,
          );
        }
        return records.map((record) => ({
          service: record.service,
          account: record.account,
          label: null,
          created: null,
          modified: null,
        }));
      } finally {
        for (const record of records) record.secret.fill(0);
      }
    },
  };
}

function resolveSync(forced: VaultRuntime): VaultBackend {
  if (forced === "vael" || forced === "auto") {
    const mod = vaelModule(forced === "vael" ? "vael" : "auto");
    if (mod !== undefined) return vaelBackend(mod);
  }
  if ("tjs" in globalThis) {
    throw new LibsecretError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "txiki.js FFI is async-only: use the async API (getSecret, saveSecret, …) instead of the *Sync methods.",
    );
  }
  return ffiBackend(getLibsecretBindingsSync(forced === "auto" ? undefined : forced));
}

async function resolveAsync(forced: VaultRuntime): Promise<VaultBackend> {
  if (forced === "vael" || forced === "auto") {
    const mod = vaelModule(forced === "vael" ? "vael" : "auto");
    if (mod !== undefined) return vaelBackend(mod);
  }
  if (forced === "txiki") {
    return ffiBackend(await getLibsecretBindingsAsync());
  }
  if ("tjs" in globalThis && forced === "auto") {
    return ffiBackend(await getLibsecretBindingsAsync());
  }
  return ffiBackend(getLibsecretBindingsSync(forced === "auto" ? undefined : forced));
}

function validatePart(name: string, value: string): void {
  if (typeof value !== "string") {
    throw new TypeError(`${name} must be a string.`);
  }
  if (!value) throw new RangeError(`${name} must not be empty.`);
  assertText(name, value);
}

function validateOptionalPart(name: string, value: string | undefined): void {
  if (value === undefined) return;
  if (typeof value !== "string") throw new TypeError(`${name} must be a string.`);
  assertText(name, value);
}

function validateOptions(options?: LibsecretOptions): void {
  if (options === undefined) return;
  validateOptionalPart("label", options.label);
  validateOptionalPart("collection", options.collection);
}

function secretAsText(secret: string | Uint8Array): string {
  let text: string;
  if (typeof secret === "string") {
    assertText("secret", secret);
    text = secret;
  } else if (secret instanceof Uint8Array) {
    text = decodeSecretText(secret);
  } else {
    throw new TypeError("secret must be a string or Uint8Array.");
  }
  if (textEncoder.encode(text).byteLength > MAX_SECRET_BYTES) {
    throw withCode(
      new RangeError(`Secret exceeds the ${MAX_SECRET_BYTES}-byte limit.`),
      "VAEL_LINUX_LIMIT_EXCEEDED",
    );
  }
  return text;
}

/**
 * Creates the vault API bound to a forced runtime backend.
 *
 * The root entrypoint uses `"auto"` (guarded Vael module first under VaelJS,
 * then the host FFI backend). Subpath entrypoints (`./bun`, `./deno`,
 * `./node`, `./txiki`, `./vael`) force one backend.
 *
 * @internal
 */
/** Public vault API returned by {@linkcode createVaultApi}. */
export interface VaultApi {
  isAvailable(): boolean;
  getSecret(service: string, account: string): Promise<Uint8Array | null>;
  getSecretSync(service: string, account: string): Uint8Array | null;
  getSecretString(service: string, account: string): Promise<string | null>;
  getSecretStringSync(service: string, account: string): string | null;
  saveSecret(service: string, account: string, secret: string | Uint8Array, options?: LibsecretOptions): Promise<void>;
  saveSecretSync(service: string, account: string, secret: string | Uint8Array, options?: LibsecretOptions): void;
  removeSecret(service: string, account: string): Promise<boolean>;
  removeSecretSync(service: string, account: string): boolean;
  listSecrets(service?: string): Promise<LibsecretEntry[]>;
  listSecretsSync(service?: string): LibsecretEntry[];
  listAccounts(service: string): Promise<string[]>;
  listAccountsSync(service: string): string[];
}

export function createVaultApi(forced: VaultRuntime = "auto"): VaultApi {
  function isAvailable(): boolean {
    try {
      if (forced === "vael" || forced === "auto") {
        const mod = vaelModule(forced);
        if (mod !== undefined) return mod.isAvailable?.() ?? true;
      }
      resolveSync(forced);
      return true;
    } catch {
      return false;
    }
  }

  function getSecretSync(service: string, account: string): Uint8Array | null {
    validatePart("service", service);
    validatePart("account", account);
    return resolveSync(forced).getSecret(service, account);
  }

  async function getSecret(service: string, account: string): Promise<Uint8Array | null> {
    validatePart("service", service);
    validatePart("account", account);
    return (await resolveAsync(forced)).getSecret(service, account);
  }

  function getSecretStringSync(service: string, account: string): string | null {
    const secret = getSecretSync(service, account);
    if (secret === null) return null;
    try {
      return decodeUtf8(secret, "secret");
    } finally {
      secret.fill(0);
    }
  }

  async function getSecretString(service: string, account: string): Promise<string | null> {
    const bytes = await getSecret(service, account);
    if (bytes === null) return null;
    try {
      return decodeUtf8(bytes, "secret");
    } finally {
      bytes.fill(0);
    }
  }

  function saveSecretSync(
    service: string,
    account: string,
    secret: string | Uint8Array,
    options?: LibsecretOptions,
  ): void {
    validatePart("service", service);
    validatePart("account", account);
    validateOptions(options);
    const text = secretAsText(secret);
    resolveSync(forced).saveSecret(service, account, text, options);
  }

  async function saveSecret(
    service: string,
    account: string,
    secret: string | Uint8Array,
    options?: LibsecretOptions,
  ): Promise<void> {
    validatePart("service", service);
    validatePart("account", account);
    validateOptions(options);
    const text = secretAsText(secret);
    (await resolveAsync(forced)).saveSecret(service, account, text, options);
  }

  function removeSecretSync(service: string, account: string): boolean {
    validatePart("service", service);
    validatePart("account", account);
    return resolveSync(forced).removeSecret(service, account);
  }

  async function removeSecret(service: string, account: string): Promise<boolean> {
    validatePart("service", service);
    validatePart("account", account);
    return (await resolveAsync(forced)).removeSecret(service, account);
  }

  function listSecretsSync(service?: string): LibsecretEntry[] {
    if (service !== undefined) validatePart("service", service);
    if (forced === "auto" || forced === "vael") {
      return resolveSync(forced).listEntries(service);
    }
    return resolveSync(forced).listEntries(service);
  }

  async function listSecrets(service?: string): Promise<LibsecretEntry[]> {
    if (service !== undefined) validatePart("service", service);
    return (await resolveAsync(forced)).listEntries(service);
  }

  function listAccountsSync(service: string): string[] {
    validatePart("service", service);
    return [...new Set(listSecretsSync(service).map((e) => e.account))];
  }

  async function listAccounts(service: string): Promise<string[]> {
    validatePart("service", service);
    return [...new Set((await listSecrets(service)).map((e) => e.account))];
  }

  void linuxLibsecretUnavailableError;

  return {
    getSecret,
    getSecretString,
    getSecretStringSync,
    getSecretSync,
    isAvailable,
    listAccounts,
    listAccountsSync,
    listSecrets,
    listSecretsSync,
    removeSecret,
    removeSecretSync,
    saveSecret,
    saveSecretSync,
  };
}

const api: VaultApi = createVaultApi("auto");

/** Returns whether libsecret is available in the current runtime. */
export const isAvailable: typeof api.isAvailable = api.isAvailable;
/** Asynchronously reads a stored secret as raw bytes, or `null` when missing. */
export const getSecret: typeof api.getSecret = api.getSecret;
/** Synchronously reads a stored secret as raw bytes, or `null` when missing. */
export const getSecretSync: typeof api.getSecretSync = api.getSecretSync;
/** Asynchronously reads and decodes a stored secret. */
export const getSecretString: typeof api.getSecretString = api.getSecretString;
/** Synchronously reads and decodes a stored secret. */
export const getSecretStringSync: typeof api.getSecretStringSync = api.getSecretStringSync;
/** Asynchronously stores or updates a secret record. */
export const saveSecret: typeof api.saveSecret = api.saveSecret;
/** Synchronously stores or updates a secret record. */
export const saveSecretSync: typeof api.saveSecretSync = api.saveSecretSync;
/** Asynchronously deletes a secret record. */
export const removeSecret: typeof api.removeSecret = api.removeSecret;
/** Synchronously deletes a secret record. */
export const removeSecretSync: typeof api.removeSecretSync = api.removeSecretSync;
/** Asynchronously lists metadata-only entries (never secret bytes). */
export const listSecrets: typeof api.listSecrets = api.listSecrets;
/** Synchronously lists metadata-only entries (never secret bytes). */
export const listSecretsSync: typeof api.listSecretsSync = api.listSecretsSync;
/** Asynchronously lists distinct account names stored under `service`. */
export const listAccounts: typeof api.listAccounts = api.listAccounts;
/** Synchronously lists distinct account names stored under `service`. */
export const listAccountsSync: typeof api.listAccountsSync = api.listAccountsSync;

/** @deprecated Use `LibsecretEntry` returned by `listSecrets`. Secret bytes are no longer exposed by listing. */
export type { SecretRecord } from "./types.ts";
