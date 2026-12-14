/** Linux libsecret vault helpers. @module @neotales/linux-libsecret (vault_core, pure shared logic)
 */

import { LibsecretError, withCode } from "./errors.ts";
import { LibsecretErrorHandle } from "./types.ts";
import type { LibsecretBindings, LibsecretEntry, LibsecretOptions, SecretSchemaHandle } from "./types.ts";
import { assertText, decodeSecretText, decodeUtf8 } from "./encoding.ts";

export type { LibsecretEntry, LibsecretOptions } from "./types.ts";
export { LibsecretError } from "./errors.ts";

const textEncoder = new TextEncoder();
const MAX_SECRET_BYTES = 1024 * 1024;
const MAX_LIST_ENTRIES = 4096;

/** Internal synchronous vault backend (FFI bindings or guarded Vael module). */
export interface VaultBackend {
  getSecret(service: string, account: string): Uint8Array | null;
  saveSecret(service: string, account: string, secret: string, options?: LibsecretOptions): void;
  removeSecret(service: string, account: string): boolean;
  listEntries(service?: string): LibsecretEntry[];
}


export function createFfiVaultBackend(bindings: LibsecretBindings): VaultBackend {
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
  /**
   * Reports whether a libsecret backend can be used on this host.
   *
   * @returns `true` when a runtime-bound backend (or the VaelJS module) is
   *   available, `false` when calls would throw `VAEL_LINUX_UNAVAILABLE`.
   */
  isAvailable(): boolean;

  /**
   * Reads a secret's raw bytes.
   *
   * @param service The keyring service attribute.
   * @param account The keyring account attribute.
   * @returns A caller-owned `Uint8Array` copy, or `null` when the secret does
   *   not exist. The vault does not wipe this copy for you; call
   *   `bytes.fill(0)` when done.
   * @throws {LibsecretError} With a `VAEL_*` code for real failures.
   */
  getSecret(service: string, account: string): Promise<Uint8Array | null>;

  /**
   * Synchronous {@linkcode getSecret}.
   *
   * @param service The keyring service attribute.
   * @param account The keyring account attribute.
   * @returns A caller-owned `Uint8Array` copy, or `null` when missing. Wipe it
   *   when done.
   * @throws {LibsecretError} With a `VAEL_*` code for real failures.
   */
  getSecretSync(service: string, account: string): Uint8Array | null;

  /**
   * Reads a secret and decodes its UTF-8 bytes to a string.
   *
   * The intermediate byte buffer is wiped before returning.
   *
   * @param service The keyring service attribute.
   * @param account The keyring account attribute.
   * @returns The decoded secret, or `null` when it does not exist.
   * @throws {LibsecretError} With a `VAEL_*` code for real failures.
   */
  getSecretString(service: string, account: string): Promise<string | null>;

  /**
   * Synchronous {@linkcode getSecretString}.
   *
   * @param service The keyring service attribute.
   * @param account The keyring account attribute.
   * @returns The decoded secret, or `null` when it does not exist.
   * @throws {LibsecretError} With a `VAEL_*` code for real failures.
   */
  getSecretStringSync(service: string, account: string): string | null;

  /**
   * Writes or replaces a secret.
   *
   * @param service The keyring service attribute.
   * @param account The keyring account attribute.
   * @param secret The secret as a string (UTF-8 encoded) or bytes.
   * @param options Optional label and collection overrides.
   * @throws {LibsecretError} With a `VAEL_*` code when the store fails.
   */
  saveSecret(service: string, account: string, secret: string | Uint8Array, options?: LibsecretOptions): Promise<void>;

  /**
   * Synchronous {@linkcode saveSecret}.
   *
   * @param service The keyring service attribute.
   * @param account The keyring account attribute.
   * @param secret The secret as a string (UTF-8 encoded) or bytes.
   * @param options Optional label and collection overrides.
   * @throws {LibsecretError} With a `VAEL_*` code when the store fails.
   */
  saveSecretSync(service: string, account: string, secret: string | Uint8Array, options?: LibsecretOptions): void;

  /**
   * Removes a secret.
   *
   * @param service The keyring service attribute.
   * @param account The keyring account attribute.
   * @returns `true` when a secret was removed, `false` when none existed.
   * @throws {LibsecretError} With a `VAEL_*` code for real failures.
   */
  removeSecret(service: string, account: string): Promise<boolean>;

  /**
   * Synchronous {@linkcode removeSecret}.
   *
   * @param service The keyring service attribute.
   * @param account The keyring account attribute.
   * @returns `true` when a secret was removed, `false` when none existed.
   * @throws {LibsecretError} With a `VAEL_*` code for real failures.
   */
  removeSecretSync(service: string, account: string): boolean;

  /**
   * Lists secret metadata without reading secret bytes.
   *
   * @param service Optional service attribute to filter by.
   * @returns Metadata-only entries; no secret bytes are read or returned.
   * @throws {LibsecretError} With a `VAEL_*` code when enumeration fails.
   */
  listSecrets(service?: string): Promise<LibsecretEntry[]>;

  /**
   * Synchronous {@linkcode listSecrets}.
   *
   * @param service Optional service attribute to filter by.
   * @returns Metadata-only entries; no secret bytes are read or returned.
   * @throws {LibsecretError} With a `VAEL_*` code when enumeration fails.
   */
  listSecretsSync(service?: string): LibsecretEntry[];

  /**
   * Lists account names for a service.
   *
   * @param service The service attribute to filter by.
   * @returns The account attributes found for the service.
   * @throws {LibsecretError} With a `VAEL_*` code when enumeration fails.
   */
  listAccounts(service: string): Promise<string[]>;

  /**
   * Synchronous {@linkcode listAccounts}.
   *
   * @param service The service attribute to filter by.
   * @returns The account attributes found for the service.
   * @throws {LibsecretError} With a `VAEL_*` code when enumeration fails.
   */
  listAccountsSync(service: string): string[];
}

/** Lazy backend resolver for {@linkcode createVaultApiFromResolver}. */
export interface VaultResolver {
  /** Reports whether the bound backend can be used on this host. */
  isAvailable(): boolean;
  /** Resolves (once, then cached by the vault API) the synchronous backend. */
  resolveSync(): VaultBackend;
  /** Resolves (once, then cached by the vault API) the asynchronous backend. */
  resolveAsync(): Promise<VaultBackend>;
}

/**
 * Creates the vault API bound to a lazy resolver.
 *
 * The resolved backend is cached on first use (bind-once dispatch):
 * subsequent calls reuse the cached backend directly without re-running
 * runtime detection.
 *
 * @internal
 */
export function createVaultApiFromResolver(resolver: VaultResolver): VaultApi {
  let syncBackend: VaultBackend | undefined;
  let asyncBackend: VaultBackend | undefined;
  let asyncBackendPromise: Promise<VaultBackend> | undefined;
  function resolveSyncCached(): VaultBackend {
    syncBackend ??= resolver.resolveSync();
    return syncBackend;
  }
  async function resolveAsyncCached(): Promise<VaultBackend> {
    if (asyncBackend !== undefined) return asyncBackend;
    if (syncBackend !== undefined) return syncBackend;
    asyncBackendPromise ??= resolver.resolveAsync().then((backend: VaultBackend) => {
      asyncBackend = backend;
      return backend;
    });
    try {
      return await asyncBackendPromise;
    } catch (error) {
      asyncBackendPromise = undefined;
      throw error;
    }
  }
  function isAvailable(): boolean {
    return resolver.isAvailable();
  }

  function getSecretSync(service: string, account: string): Uint8Array | null {
    validatePart("service", service);
    validatePart("account", account);
    return resolveSyncCached().getSecret(service, account);
  }

  async function getSecret(service: string, account: string): Promise<Uint8Array | null> {
    validatePart("service", service);
    validatePart("account", account);
    return (await resolveAsyncCached()).getSecret(service, account);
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
    resolveSyncCached().saveSecret(service, account, text, options);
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
    (await resolveAsyncCached()).saveSecret(service, account, text, options);
  }

  function removeSecretSync(service: string, account: string): boolean {
    validatePart("service", service);
    validatePart("account", account);
    return resolveSyncCached().removeSecret(service, account);
  }

  async function removeSecret(service: string, account: string): Promise<boolean> {
    validatePart("service", service);
    validatePart("account", account);
    return (await resolveAsyncCached()).removeSecret(service, account);
  }

  function listSecretsSync(service?: string): LibsecretEntry[] {
    if (service !== undefined) validatePart("service", service);
    return resolveSyncCached().listEntries(service);
  }

  async function listSecrets(service?: string): Promise<LibsecretEntry[]> {
    if (service !== undefined) validatePart("service", service);
    return (await resolveAsyncCached()).listEntries(service);
  }

  function listAccountsSync(service: string): string[] {
    validatePart("service", service);
    return [...new Set(listSecretsSync(service).map((e) => e.account))];
  }

  async function listAccounts(service: string): Promise<string[]> {
    validatePart("service", service);
    return [...new Set((await listSecrets(service)).map((e) => e.account))];
  }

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

/** @deprecated Use `LibsecretEntry` returned by `listSecrets`. Secret bytes are no longer exposed by listing. */
export type { SecretRecord } from "./types.ts";
