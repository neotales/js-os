/**
 * macOS keychain vault helpers.
 *
 * Async-first API matching `vael:darwin/keychain`, with `*Sync` counterparts.
 * `listSecrets` returns metadata only — secret bytes are never exposed (and
 * any internally-read secret buffers are scrubbed immediately).
 *
 * @module @neotales/darwin-keychain
 */

import {
  darwinKeychainUnavailableError,
  getDarwinBackendAsync,
  getDarwinBackendSync,
  isDarwinKeychainAvailable,
} from "./ffi.ts";
import { KeychainError, withCode } from "./errors.ts";
import type { DarwinKeychainBackend, KeychainItem, KeychainOptions } from "./types.ts";

export type { KeychainItem, KeychainOptions } from "./types.ts";
export { KeychainError } from "./errors.ts";

const MAX_SECRET_BYTES = 1024 * 1024;
const MAX_LIST_ENTRIES = 4096;
const fatalDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const encoder = new TextEncoder();

/** Runtime forcing for the subpath entrypoints (`./bun`, `./vael`, …). */
export type VaultRuntime = "auto" | "vael" | "bun" | "deno" | "node" | "txiki";

function vaelGetter(): ((specifier: string) => unknown) | undefined {
  const vael = (globalThis as { Vael?: { getBuiltInModule?: (s: string) => unknown } }).Vael;
  return typeof vael?.getBuiltInModule === "function"
    ? (specifier) => vael.getBuiltInModule!(specifier)
    : undefined;
}

interface VaelKeychainModule {
  isAvailable?: () => boolean;
  getSecretSync(service: string, account: string, options?: KeychainOptions): Uint8Array | null;
  saveSecretSync(
    service: string,
    account: string,
    secret: string | Uint8Array,
    options?: KeychainOptions,
  ): void;
  removeSecretSync(service: string, account: string, options?: KeychainOptions): boolean;
  listSecretsSync(service?: string, options?: KeychainOptions): readonly KeychainItem[];
}

function vaelModule(forced: VaultRuntime): VaelKeychainModule | undefined {
  const getter = vaelGetter();
  if (getter === undefined) {
    if (forced === "vael") {
      throw new KeychainError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "vael:darwin/keychain requires the VaelJS runtime (Vael.getBuiltInModule is unavailable).",
      );
    }
    return undefined;
  }
  const mod = getter("vael:darwin/keychain") as VaelKeychainModule | undefined;
  if (mod && typeof mod.getSecretSync === "function") return mod;
  throw new KeychainError(
    "VAEL_UNSUPPORTED_RUNTIME",
    "vael:darwin/keychain was denied by the VaelJS capability accessor.",
  );
}

/** Internal synchronous vault backend. */
interface VaultBackend {
  getSecret(service: string, account: string, options?: KeychainOptions): Uint8Array | null;
  saveSecret(
    service: string,
    account: string,
    secret: Uint8Array,
    options?: KeychainOptions,
  ): void;
  removeSecret(service: string, account: string, options?: KeychainOptions): boolean;
  listItems(service?: string, options?: KeychainOptions): KeychainItem[];
}

function wrapVaelError(error: unknown): KeychainError {
  if (error instanceof KeychainError) return error;
  const code = (error as { code?: unknown })?.code;
  if (code === "VAEL_UNSUPPORTED_PLATFORM") return darwinKeychainUnavailableError();
  const message = error instanceof Error ? error.message : String(error);
  return new KeychainError(
    typeof code === "string" ? code : "VAEL_DARWIN_SYSTEM",
    message,
    { cause: error },
  );
}

function vaelBackend(mod: VaelKeychainModule): VaultBackend {
  return {
    getSecret(service, account, options) {
      try {
        return mod.getSecretSync(service, account, options);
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
    removeSecret(service, account, options) {
      try {
        return mod.removeSecretSync(service, account, options);
      } catch (error) {
        throw wrapVaelError(error);
      }
    },
    listItems(service, options) {
      let items: readonly KeychainItem[];
      try {
        items = mod.listSecretsSync(service, options);
      } catch (error) {
        throw wrapVaelError(error);
      }
      if (items.length > MAX_LIST_ENTRIES) {
        throw new KeychainError(
          "VAEL_DARWIN_LIMIT_EXCEEDED",
          `Keychain listing exceeds ${MAX_LIST_ENTRIES} entries.`,
        );
      }
      return [...items].map((item) => ({
        service: item.service,
        account: item.account,
        label: item.label ?? null,
        comment: item.comment ?? null,
        accessGroup: item.accessGroup ?? null,
      }));
    },
  };
}

function ffiBackend(backend: DarwinKeychainBackend): VaultBackend {
  return {
    getSecret(service, account) {
      return backend.getSecretBytes(service, account);
    },
    saveSecret(service, account, secret) {
      backend.saveSecretBytes(service, account, secret);
    },
    removeSecret(service, account) {
      return backend.removeSecret(service, account);
    },
    listItems(service) {
      if (backend.listItems !== undefined) {
        const items = backend.listItems(service);
        if (items.length > MAX_LIST_ENTRIES) {
          throw new KeychainError(
            "VAEL_DARWIN_LIMIT_EXCEEDED",
            `Keychain listing exceeds ${MAX_LIST_ENTRIES} entries.`,
          );
        }
        return items;
      }
      if (service === undefined) {
        // FFI search needs a service attribute; listing everything is only
        // supported through vael:darwin/keychain.
        throw new KeychainError(
          "VAEL_DARWIN_UNAVAILABLE",
          "Listing all Keychain items requires vael:darwin/keychain; pass a service on FFI runtimes.",
        );
      }
      if (backend.listSecrets === undefined) {
        throw new KeychainError(
          "VAEL_DARWIN_UNAVAILABLE",
          "Keychain enumeration is unavailable in this runtime.",
        );
      }
      const records = backend.listSecrets(service);
      try {
        if (records.length > MAX_LIST_ENTRIES) {
          throw new KeychainError(
            "VAEL_DARWIN_LIMIT_EXCEEDED",
            `Keychain listing exceeds ${MAX_LIST_ENTRIES} entries.`,
          );
        }
        return records.map((record) => ({
          service: record.service,
          account: record.account,
          label: null,
          comment: null,
          accessGroup: null,
        }));
      } finally {
        for (const record of records) record.secret.fill(0);
      }
    },
  };
}

function resolveSync(forced: VaultRuntime): VaultBackend {
  if (forced === "vael" || forced === "auto") {
    const mod = vaelModule(forced);
    if (mod !== undefined) return vaelBackend(mod);
  }
  if (forced === "txiki") {
    throw new KeychainError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "txiki.js FFI is async-only: use the async API instead of the *Sync methods.",
    );
  }
  return ffiBackend(getDarwinBackendSync());
}

async function resolveAsync(forced: VaultRuntime): Promise<VaultBackend> {
  if (forced === "vael" || forced === "auto") {
    const mod = vaelModule(forced);
    if (mod !== undefined) return vaelBackend(mod);
  }
  return ffiBackend(await getDarwinBackendAsync());
}

function validatePart(name: string, value: string): void {
  if (typeof value !== "string") {
    throw new TypeError(`${name} must be a string.`);
  }
  if (!value) throw new RangeError(`${name} must not be empty.`);
  if (value.includes("\0")) {
    throw new TypeError(`${name} must not contain a NUL character.`);
  }
}

function validateOptions(options?: KeychainOptions): void {
  if (options === undefined) return;
  for (const key of ["label", "comment", "accessGroup"] as const) {
    const value = options[key];
    if (value === undefined) continue;
    if (typeof value !== "string") throw new TypeError(`${key} must be a string.`);
    if (value.includes("\0")) throw new TypeError(`${key} must not contain a NUL character.`);
  }
}

function encodeSecret(secret: string | Uint8Array): { bytes: Uint8Array; owned: boolean } {
  if (typeof secret === "string") {
    if (secret.length === 0) {
      // Empty secrets are storable bytes; only identifiers must be non-empty.
    }
    return { bytes: encoder.encode(secret), owned: true };
  }
  if (secret instanceof Uint8Array) return { bytes: secret, owned: false };
  throw new TypeError("secret must be a string or Uint8Array.");
}

function assertSecretSize(bytes: Uint8Array): void {
  if (bytes.byteLength > MAX_SECRET_BYTES) {
    throw withCode(
      new RangeError(`Secret exceeds the ${MAX_SECRET_BYTES}-byte limit.`),
      "VAEL_DARWIN_LIMIT_EXCEEDED",
    );
  }
}

function decodeSecret(bytes: Uint8Array): string {
  try {
    return fatalDecoder.decode(bytes);
  } catch (cause) {
    throw new KeychainError("VAEL_DARWIN_INVALID_FORMAT", "Secret is not valid UTF-8.", { cause });
  }
}

/**
 * Creates the vault API bound to a forced runtime backend.
 *
 * @internal
 */
/** Public vault API returned by {@linkcode createVaultApi}. */
export interface VaultApi {
  /**
   * Reports whether a keychain backend can be used on this host.
   *
   * @returns `true` when a runtime-bound backend (or the VaelJS module) is
   *   available, `false` when calls would throw `VAEL_DARWIN_UNAVAILABLE`.
   */
  isAvailable(): boolean;

  /**
   * Reads a generic password's raw bytes.
   *
   * @param service The keychain service attribute.
   * @param account The keychain account attribute.
   * @param options Optional keychain selection.
   * @returns A caller-owned `Uint8Array` copy, or `null` when the item does not
   *   exist. The vault does not wipe this copy for you; call `bytes.fill(0)`
   *   when done.
   * @throws {KeychainError} With a `VAEL_*` code for real failures.
   */
  getSecret(service: string, account: string, options?: KeychainOptions): Promise<Uint8Array | null>;

  /**
   * Synchronous {@linkcode getSecret}.
   *
   * @param service The keychain service attribute.
   * @param account The keychain account attribute.
   * @param options Optional keychain selection.
   * @returns A caller-owned `Uint8Array` copy, or `null` when missing. Wipe it
   *   when done.
   * @throws {KeychainError} With a `VAEL_*` code for real failures.
   */
  getSecretSync(service: string, account: string, options?: KeychainOptions): Uint8Array | null;

  /**
   * Reads a generic password and decodes its UTF-8 bytes to a string.
   *
   * The intermediate byte buffer is wiped before returning.
   *
   * @param service The keychain service attribute.
   * @param account The keychain account attribute.
   * @param options Optional keychain selection.
   * @returns The decoded secret, or `null` when it does not exist.
   * @throws {KeychainError} With a `VAEL_*` code for real failures.
   */
  getSecretString(service: string, account: string, options?: KeychainOptions): Promise<string | null>;

  /**
   * Synchronous {@linkcode getSecretString}.
   *
   * @param service The keychain service attribute.
   * @param account The keychain account attribute.
   * @param options Optional keychain selection.
   * @returns The decoded secret, or `null` when it does not exist.
   * @throws {KeychainError} With a `VAEL_*` code for real failures.
   */
  getSecretStringSync(service: string, account: string, options?: KeychainOptions): string | null;

  /**
   * Writes or replaces a generic password.
   *
   * @param service The keychain service attribute.
   * @param account The keychain account attribute.
   * @param secret The secret as a string (UTF-8 encoded) or bytes.
   * @param options Optional keychain selection.
   * @throws {KeychainError} With a `VAEL_*` code when the write fails.
   */
  saveSecret(service: string, account: string, secret: string | Uint8Array, options?: KeychainOptions): Promise<void>;

  /**
   * Synchronous {@linkcode saveSecret}.
   *
   * @param service The keychain service attribute.
   * @param account The keychain account attribute.
   * @param secret The secret as a string (UTF-8 encoded) or bytes.
   * @param options Optional keychain selection.
   * @throws {KeychainError} With a `VAEL_*` code when the write fails.
   */
  saveSecretSync(service: string, account: string, secret: string | Uint8Array, options?: KeychainOptions): void;

  /**
   * Removes a generic password.
   *
   * @param service The keychain service attribute.
   * @param account The keychain account attribute.
   * @param options Optional keychain selection.
   * @returns `true` when an item was removed, `false` when none existed.
   * @throws {KeychainError} With a `VAEL_*` code for real failures.
   */
  removeSecret(service: string, account: string, options?: KeychainOptions): Promise<boolean>;

  /**
   * Synchronous {@linkcode removeSecret}.
   *
   * @param service The keychain service attribute.
   * @param account The keychain account attribute.
   * @param options Optional keychain selection.
   * @returns `true` when an item was removed, `false` when none existed.
   * @throws {KeychainError} With a `VAEL_*` code for real failures.
   */
  removeSecretSync(service: string, account: string, options?: KeychainOptions): boolean;

  /**
   * Lists generic-password metadata without exposing secret bytes.
   *
   * @param service Optional service attribute to filter by.
   * @param options Optional keychain selection.
   * @returns Metadata-only items; secret bytes are never exposed.
   * @throws {KeychainError} With a `VAEL_*` code when enumeration fails.
   */
  listSecrets(service?: string, options?: KeychainOptions): Promise<KeychainItem[]>;

  /**
   * Synchronous {@linkcode listSecrets}.
   *
   * @param service Optional service attribute to filter by.
   * @param options Optional keychain selection.
   * @returns Metadata-only items; secret bytes are never exposed.
   * @throws {KeychainError} With a `VAEL_*` code when enumeration fails.
   */
  listSecretsSync(service?: string, options?: KeychainOptions): KeychainItem[];

  /**
   * Lists account names for a service.
   *
   * @param service The service attribute to filter by.
   * @param options Optional keychain selection.
   * @returns The account attributes found for the service.
   * @throws {KeychainError} With a `VAEL_*` code when enumeration fails.
   */
  listAccounts(service: string, options?: KeychainOptions): Promise<string[]>;

  /**
   * Synchronous {@linkcode listAccounts}.
   *
   * @param service The service attribute to filter by.
   * @param options Optional keychain selection.
   * @returns The account attributes found for the service.
   * @throws {KeychainError} With a `VAEL_*` code when enumeration fails.
   */
  listAccountsSync(service: string, options?: KeychainOptions): string[];
}

export function createVaultApi(forced: VaultRuntime = "auto"): VaultApi {
  function isAvailable(): boolean {
    try {
      if (forced === "vael" || forced === "auto") {
        const mod = vaelModule(forced);
        if (mod !== undefined) return mod.isAvailable?.() ?? true;
      }
      return isDarwinKeychainAvailable();
    } catch {
      return false;
    }
  }

  function getSecretSync(
    service: string,
    account: string,
    options?: KeychainOptions,
  ): Uint8Array | null {
    validatePart("service", service);
    validatePart("account", account);
    validateOptions(options);
    const bytes = resolveSync(forced).getSecret(service, account, options);
    if (bytes !== null) assertSecretSize(bytes);
    return bytes;
  }

  async function getSecret(
    service: string,
    account: string,
    options?: KeychainOptions,
  ): Promise<Uint8Array | null> {
    validatePart("service", service);
    validatePart("account", account);
    validateOptions(options);
    const bytes = (await resolveAsync(forced)).getSecret(service, account, options);
    if (bytes !== null) assertSecretSize(bytes);
    return bytes;
  }

  function getSecretStringSync(
    service: string,
    account: string,
    options?: KeychainOptions,
  ): string | null {
    const bytes = getSecretSync(service, account, options);
    if (bytes === null) return null;
    try {
      return decodeSecret(bytes);
    } finally {
      bytes.fill(0);
    }
  }

  async function getSecretString(
    service: string,
    account: string,
    options?: KeychainOptions,
  ): Promise<string | null> {
    const bytes = await getSecret(service, account, options);
    if (bytes === null) return null;
    try {
      return decodeSecret(bytes);
    } finally {
      bytes.fill(0);
    }
  }

  function saveSecretSync(
    service: string,
    account: string,
    secret: string | Uint8Array,
    options?: KeychainOptions,
  ): void {
    validatePart("service", service);
    validatePart("account", account);
    validateOptions(options);
    const { bytes, owned } = encodeSecret(secret);
    assertSecretSize(bytes);
    try {
      resolveSync(forced).saveSecret(service, account, bytes, options);
    } finally {
      if (owned) bytes.fill(0);
    }
  }

  async function saveSecret(
    service: string,
    account: string,
    secret: string | Uint8Array,
    options?: KeychainOptions,
  ): Promise<void> {
    validatePart("service", service);
    validatePart("account", account);
    validateOptions(options);
    const { bytes, owned } = encodeSecret(secret);
    assertSecretSize(bytes);
    try {
      (await resolveAsync(forced)).saveSecret(service, account, bytes, options);
    } finally {
      if (owned) bytes.fill(0);
    }
  }

  function removeSecretSync(
    service: string,
    account: string,
    options?: KeychainOptions,
  ): boolean {
    validatePart("service", service);
    validatePart("account", account);
    validateOptions(options);
    return resolveSync(forced).removeSecret(service, account, options);
  }

  async function removeSecret(
    service: string,
    account: string,
    options?: KeychainOptions,
  ): Promise<boolean> {
    validatePart("service", service);
    validatePart("account", account);
    validateOptions(options);
    return (await resolveAsync(forced)).removeSecret(service, account, options);
  }

  function listSecretsSync(service?: string, options?: KeychainOptions): KeychainItem[] {
    if (service !== undefined) validatePart("service", service);
    validateOptions(options);
    return resolveSync(forced).listItems(service, options);
  }

  async function listSecrets(
    service?: string,
    options?: KeychainOptions,
  ): Promise<KeychainItem[]> {
    if (service !== undefined) validatePart("service", service);
    validateOptions(options);
    return (await resolveAsync(forced)).listItems(service, options);
  }

  function listAccountsSync(service: string, options?: KeychainOptions): string[] {
    validatePart("service", service);
    validateOptions(options);
    return [...new Set(listSecretsSync(service, options).map((e) => e.account))];
  }

  async function listAccounts(
    service: string,
    options?: KeychainOptions,
  ): Promise<string[]> {
    validatePart("service", service);
    validateOptions(options);
    return [...new Set((await listSecrets(service, options)).map((e) => e.account))];
  }

  void darwinKeychainUnavailableError;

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

/** Returns whether a macOS keychain backend is available in the current runtime. */
export const isAvailable: typeof api.isAvailable = api.isAvailable;
/** Asynchronously reads a stored secret as raw bytes, or `null` when missing. */
export const getSecret: typeof api.getSecret = api.getSecret;
/** Synchronously reads a stored secret as raw bytes, or `null` when missing. */
export const getSecretSync: typeof api.getSecretSync = api.getSecretSync;
/** Asynchronously reads and decodes a stored secret. */
export const getSecretString: typeof api.getSecretString = api.getSecretString;
/** Synchronously reads and decodes a stored secret. */
export const getSecretStringSync: typeof api.getSecretStringSync = api.getSecretStringSync;
/** Asynchronously stores or updates a generic password record. */
export const saveSecret: typeof api.saveSecret = api.saveSecret;
/** Synchronously stores or updates a generic password record. */
export const saveSecretSync: typeof api.saveSecretSync = api.saveSecretSync;
/** Asynchronously deletes a generic password record. */
export const removeSecret: typeof api.removeSecret = api.removeSecret;
/** Synchronously deletes a generic password record. */
export const removeSecretSync: typeof api.removeSecretSync = api.removeSecretSync;
/** Asynchronously lists metadata-only items (never secret bytes). */
export const listSecrets: typeof api.listSecrets = api.listSecrets;
/** Synchronously lists metadata-only items (never secret bytes). */
export const listSecretsSync: typeof api.listSecretsSync = api.listSecretsSync;
/** Asynchronously lists distinct account names stored under `service`. */
export const listAccounts: typeof api.listAccounts = api.listAccounts;
/** Synchronously lists distinct account names stored under `service`. */
export const listAccountsSync: typeof api.listAccountsSync = api.listAccountsSync;

/** @deprecated Use `KeychainItem` returned by `listSecrets`. Secret bytes are no longer exposed by listing. */
export type { SecretRecord } from "./types.ts";
