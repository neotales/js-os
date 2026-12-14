import type {
  CredEntry,
  CredPersistence,
  CredSecret,
  CredTarget,
  RawCredential,
  SaveSecretOptions,
  WinCredentials,
} from "./types.ts";
import { CredEnumerateFlags, CredPersist, CredType, CredWriteFlags } from "./types.ts";
import { WinCredError, withCode } from "./errors.ts";

export { WinCredError } from "./errors.ts";
export type { CredEntry, CredPersistence, CredSecret, CredTarget, SaveSecretOptions } from "./types.ts";

/** Maximum credential blob size enforced by Windows Credential Manager. */
export const MAX_CREDENTIAL_BLOB_BYTES = 2560;

const MAX_LIST_ENTRIES = 4096;
const encoder = new TextEncoder();
const fatalDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });

/** Resolved write/read parameters shared by both backends. */
export interface ResolvedTarget {
  targetName: string;
  service?: string;
  account?: string;
}

function validateName(name: string, value: string): void {
  if (typeof value !== "string") {
    throw new TypeError(`${name} must be a string.`);
  }
  if (!value) throw new RangeError(`${name} must not be empty.`);
  if (value.includes("\0")) {
    throw new TypeError(`${name} must not contain a NUL character.`);
  }
}

/**
 * Validates a service name for the `"{service}/{account}"` target encoding.
 *
 * `/` is reserved as the separator, so a service containing it would not
 * round-trip: `targetNameFor("a/b", "c")` parses back as service `"a"` and
 * account `"b/c"`. Rejecting it keeps the encoding injective.
 *
 * @param service The service name.
 * @throws {TypeError} When the service is not a non-empty string, contains a
 *   NUL, or contains `/`. The thrown error carries `.code`
 *   `"VAEL_WIN32_INVALID_TARGET"`.
 */
function validateService(service: string): void {
  validateName("service", service);
  if (service.includes("/")) {
    throw withCode(
      new TypeError("service must not contain '/' so \"{service}/{account}\" round-trips."),
      "VAEL_WIN32_INVALID_TARGET",
    );
  }
}

function validateTargetName(value: string): void {
  if (value.includes("\0")) {
    throw new TypeError("targetName must not contain a NUL character.");
  }
}

/**
 * Builds the Credential Manager target name for `(service, account)`.
 *
 * Uses the `vael:win32/cred` convention `"{service}/{account}"` (the legacy
 * `neotales:win-cred:v1:<base64url>` encoding is no longer written).
 *
 * @param service The service name; must not contain `/` (the separator).
 * @param account The account name; may contain `/`.
 * @returns The `"{service}/{account}"` target name.
 * @throws {TypeError} With `.code` `"VAEL_WIN32_INVALID_TARGET"` when `service` contains `/`, or when either part is not a string or contains a NUL character.
 * @throws {RangeError} When `service` or `account` is empty.
 *
 * @example
 * ```ts
 * import { targetNameFor } from "@neotales/win-cred";
 *
 * console.log(targetNameFor("myapp", "token")); // "myapp/token"
 * ```
 */
export function targetNameFor(service: string, account: string): string {
  validateService(service);
  validateName("account", account);
  return `${service}/${account}`;
}

/**
 * Parses a `"{service}/{account}"` target name at the first `/`.
 *
 * @param targetName The `"{service}/{account}"` target name to parse.
 * @returns The parsed `service` and `account`, each `null` when the name contains no `/`.
 * @throws {TypeError} When `targetName` is not a string.
 *
 * @example
 * ```ts
 * import { parseCredTargetName } from "@neotales/win-cred";
 *
 * console.log(parseCredTargetName("myapp/token"));
 * ```
 */
export function parseCredTargetName(
  targetName: string,
): { service: string | null; account: string | null } {
  if (typeof targetName !== "string") throw new TypeError("targetName must be a string.");
  const slash = targetName.indexOf("/");
  if (slash === -1) return { service: null, account: null };
  return { service: targetName.slice(0, slash), account: targetName.slice(slash + 1) };
}

function resolveTarget(target: CredTarget): ResolvedTarget {
  if (typeof target !== "object" || target === null) {
    throw new TypeError("target must be an object with targetName or service/account.");
  }
  if (target.targetName !== undefined) {
    if (typeof target.targetName !== "string" || target.targetName.length === 0) {
      throw new RangeError("targetName must not be empty.");
    }
    validateTargetName(target.targetName);
    return { targetName: target.targetName, service: target.service, account: target.account };
  }
  if (target.service !== undefined || target.account !== undefined) {
    const service = target.service ?? "";
    const account = target.account ?? "";
    return { targetName: targetNameFor(service, account), service: target.service, account: target.account };
  }
  throw new TypeError("target must provide targetName or service/account.");
}

function resolveTargetArgs(
  first: CredTarget | string,
  second?: string | CredTarget,
): ResolvedTarget {
  if (typeof first === "string") {
    if (typeof second !== "string") {
      throw new TypeError("account must be a string when service is given as a string.");
    }
    return { targetName: targetNameFor(first, second), service: first, account: second };
  }
  return resolveTarget(first);
}

function toPersistence(persist: number): CredPersistence {
  return persist === CredPersist.SESSION
    ? "session"
    : persist === CredPersist.ENTERPRISE
    ? "enterprise"
    : "local-machine";
}

function fromPersistence(persistence?: CredPersistence): CredPersist {
  return persistence === "session"
    ? CredPersist.SESSION
    : persistence === "enterprise"
    ? CredPersist.ENTERPRISE
    : CredPersist.LOCAL_MACHINE;
}

function fileTimeToUnixMs(ticks: bigint): number | null {
  if (ticks === 0n) return null;
  const ms = Number(ticks / 10000n) - 11644473600000;
  return Number.isFinite(ms) ? ms : null;
}

function entryFromCredential(credential: RawCredential): CredEntry {
  const { service, account } = parseCredTargetName(credential.targetName);
  return {
    targetName: credential.targetName,
    service,
    account,
    userName: credential.userName || null,
    comment: credential.comment || null,
    persistence: toPersistence(credential.persist),
    lastWrittenUnixMs: fileTimeToUnixMs(credential.lastWritten),
  };
}

function assertBlobSize(bytes: Uint8Array): void {
  if (bytes.byteLength > MAX_CREDENTIAL_BLOB_BYTES) {
    throw withCode(
      new RangeError(
        `Credential secret exceeds the ${MAX_CREDENTIAL_BLOB_BYTES}-byte Credential Manager limit.`,
      ),
      "VAEL_WIN32_LIMIT_EXCEEDED",
    );
  }
}

function encodeSecret(secret: string | Uint8Array): { bytes: Uint8Array; owned: boolean } {
  if (typeof secret === "string") return { bytes: encoder.encode(secret), owned: true };
  if (secret instanceof Uint8Array) return { bytes: secret, owned: false };
  throw new TypeError("secret must be a string or Uint8Array.");
}

function decodeSecret(bytes: Uint8Array): string {
  try {
    return fatalDecoder.decode(bytes);
  } catch (cause) {
    throw new WinCredError("VAEL_WIN32_INVALID_ARGUMENT", "Credential secret is not valid UTF-8.", {
      cause,
    });
  }
}

/** Internal synchronous vault backend. */
export interface VaultBackend {
  read(target: ResolvedTarget): CredSecret | null;
  write(options: SaveSecretOptions & { targetName: string }, secret: Uint8Array): void;
  remove(target: ResolvedTarget): boolean;
  list(service?: string): CredEntry[];
}

export function createFfiVaultBackend(backend: WinCredentials): VaultBackend {
  return {
    read(target) {
      const credential = backend.read(target.targetName, CredType.GENERIC);
      if (credential === null) return null;
      // The backend already copied the blob out of native memory before its
      // CredFree; slice again defensively so callers own standalone bytes.
      const secret = credential.credentialBlob.slice();
      credential.credentialBlob.fill(0);
      return { ...entryFromCredential(credential), secret };
    },
    write(options, secret) {
      backend.write({
        flags: 0,
        type: CredType.GENERIC,
        targetName: options.targetName,
        comment: options.comment ?? "",
        lastWritten: 0n,
        credentialBlobSize: secret.length,
        credentialBlob: secret,
        persist: fromPersistence(options.persistence),
        attributeCount: 0,
        targetAlias: "",
        userName: options.userName ?? options.account ?? "",
      }, CredWriteFlags.NONE);
    },
    remove(target) {
      return backend.delete(target.targetName, CredType.GENERIC);
    },
    list(service) {
      const credentials = service === undefined
        ? backend.enumerate(null, CredEnumerateFlags.ALL_CREDENTIALS)
        : backend.enumerate(`${service}/*`, CredEnumerateFlags.NONE);
      try {
        if (credentials.length > MAX_LIST_ENTRIES) {
          throw new WinCredError(
            "VAEL_WIN32_LIMIT_EXCEEDED",
            `Credential listing exceeds ${MAX_LIST_ENTRIES} entries.`,
          );
        }
        // Metadata only: strip (and scrub) every secret blob immediately.
        return credentials.map(entryFromCredential);
      } finally {
        for (const credential of credentials) credential.credentialBlob.fill(0);
      }
    },
  };
}


/**
 * Creates the vault API bound to a forced runtime backend.
 *
 * @internal
 */
/** Public vault API returned by {@linkcode createVaultApi}. */
export interface VaultApi {
  /**
   * Reports whether a Credential Manager backend can be used on this host.
   *
   * @returns `true` when a runtime-bound backend (or the VaelJS module) is
   *   available, `false` when calls would throw `VAEL_UNSUPPORTED_*`.
   */
  isAvailable(): boolean;

  /**
   * Reads a credential and its secret bytes.
   *
   * @param target A `{ service, account }` object, a `{ targetName }` object, or
   *   the service string when `account` is the second argument.
   * @param account The account name when `target` is a service string.
   * @returns The credential with a caller-owned `secret` copy, or `null` when
   *   the credential does not exist. Unlike the typed registry getters, a
   *   missing secret is `null`, not a throw.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code for non-`NOT_FOUND`
   *   failures (access denied, unsupported host, and so on).
   */
  getSecret(target: CredTarget | string, account?: string): Promise<CredSecret | null>;

  /**
   * Synchronous {@linkcode getSecret}.
   *
   * @param target A `{ service, account }` object, a `{ targetName }` object, or
   *   the service string when `account` is the second argument.
   * @param account The account name when `target` is a service string.
   * @returns The credential with a caller-owned `secret` copy, or `null` when
   *   the credential does not exist.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code for non-`NOT_FOUND` failures.
   */
  getSecretSync(target: CredTarget | string, account?: string): CredSecret | null;

  /**
   * Reads a credential and decodes its UTF-8 secret to a string.
   *
   * The intermediate secret buffer is wiped before returning.
   *
   * @param target A `{ service, account }` object, a `{ targetName }` object, or
   *   the service string when `account` is the second argument.
   * @param account The account name when `target` is a service string.
   * @returns The decoded secret, or `null` when the credential does not exist.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code for non-`NOT_FOUND` failures.
   */
  getSecretString(target: CredTarget | string, account?: string): Promise<string | null>;

  /**
   * Synchronous {@linkcode getSecretString}.
   *
   * @param target A `{ service, account }` object, a `{ targetName }` object, or
   *   the service string when `account` is the second argument.
   * @param account The account name when `target` is a service string.
   * @returns The decoded secret, or `null` when the credential does not exist.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code for non-`NOT_FOUND` failures.
   */
  getSecretStringSync(target: CredTarget | string, account?: string): string | null;

  /**
   * Writes or replaces a credential using the `{ targetName, ... }` form.
   *
   * @param options The target and metadata (persistence, userName, comment).
   * @param secret The secret as a string (UTF-8 encoded) or bytes.
   * @throws {RangeError} With code `VAEL_WIN32_LIMIT_EXCEEDED` when the secret
   *   exceeds {@linkcode MAX_CREDENTIAL_BLOB_BYTES}.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code when the write fails.
   */
  saveSecret(options: SaveSecretOptions, secret: string | Uint8Array): Promise<void>;

  /**
   * Writes or replaces a credential using the `(service, account, secret)` form.
   *
   * @param service The service prefix; must not contain `/` (see
   *   {@linkcode targetNameFor}).
   * @param account The account suffix; may contain `/`.
   * @param secret The secret as a string (UTF-8 encoded) or bytes.
   * @param options Optional metadata such as persistence, userName, or comment.
   * @throws {RangeError} With code `VAEL_WIN32_LIMIT_EXCEEDED` when the secret
   *   exceeds {@linkcode MAX_CREDENTIAL_BLOB_BYTES}.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code when the write fails.
   */
  saveSecret(service: string, account: string, secret: string | Uint8Array, options?: SaveSecretOptions): Promise<void>;

  /**
   * Synchronous {@linkcode saveSecret} (options form).
   *
   * @param options The target and metadata (persistence, userName, comment).
   * @param secret The secret as a string (UTF-8 encoded) or bytes.
   * @throws {RangeError} With code `VAEL_WIN32_LIMIT_EXCEEDED` when the secret
   *   exceeds {@linkcode MAX_CREDENTIAL_BLOB_BYTES}.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code when the write fails.
   */
  saveSecretSync(options: SaveSecretOptions, secret: string | Uint8Array): void;

  /**
   * Synchronous {@linkcode saveSecret} (service/account form).
   *
   * @param service The service prefix; must not contain `/`.
   * @param account The account suffix; may contain `/`.
   * @param secret The secret as a string (UTF-8 encoded) or bytes.
   * @param options Optional metadata such as persistence, userName, or comment.
   * @throws {RangeError} With code `VAEL_WIN32_LIMIT_EXCEEDED` when the secret
   *   exceeds {@linkcode MAX_CREDENTIAL_BLOB_BYTES}.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code when the write fails.
   */
  saveSecretSync(service: string, account: string, secret: string | Uint8Array, options?: SaveSecretOptions): void;

  /**
   * Removes a credential.
   *
   * @param target A `{ service, account }` object, a `{ targetName }` object, or
   *   the service string when `account` is the second argument.
   * @param account The account name when `target` is a service string.
   * @returns `true` when a credential was removed, `false` when none existed.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code for real failures.
   */
  removeSecret(target: CredTarget | string, account?: string): Promise<boolean>;

  /**
   * Synchronous {@linkcode removeSecret}.
   *
   * @param target A `{ service, account }` object, a `{ targetName }` object, or
   *   the service string when `account` is the second argument.
   * @param account The account name when `target` is a service string.
   * @returns `true` when a credential was removed, `false` when none existed.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code for real failures.
   */
  removeSecretSync(target: CredTarget | string, account?: string): boolean;

  /**
   * Lists credential metadata without reading secret bytes.
   *
   * @param service Optional service prefix to filter by (`"{service}/*"`).
   * @returns Metadata-only entries; `secret` is never populated.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code when enumeration fails.
   */
  listSecrets(service?: string): Promise<CredEntry[]>;

  /**
   * Synchronous {@linkcode listSecrets}.
   *
   * @param service Optional service prefix to filter by (`"{service}/*"`).
   * @returns Metadata-only entries; `secret` is never populated.
   * @throws {WinCredError} With a `VAEL_WIN32_*` code when enumeration fails.
   */
  listSecretsSync(service?: string): CredEntry[];

  /**
   * Lists account names for a service.
   *
   * @param service The service prefix; must not contain `/`.
   * @returns The account suffixes (the part after the first `/`).
   * @throws {WinCredError} With a `VAEL_WIN32_*` code when enumeration fails.
   */
  listAccounts(service: string): Promise<string[]>;

  /**
   * Synchronous {@linkcode listAccounts}.
   *
   * @param service The service prefix; must not contain `/`.
   * @returns The account suffixes (the part after the first `/`).
   * @throws {WinCredError} With a `VAEL_WIN32_*` code when enumeration fails.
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

  function getSecretSync(
    target: CredTarget | string,
    account?: string,
  ): CredSecret | null {
    const resolved = resolveTargetArgs(target, account);
    return resolveSyncCached().read(resolved);
  }

  async function getSecret(
    target: CredTarget | string,
    account?: string,
  ): Promise<CredSecret | null> {
    const resolved = resolveTargetArgs(target, account);
    return (await resolveAsyncCached()).read(resolved);
  }

  function getSecretStringSync(
    target: CredTarget | string,
    account?: string,
  ): string | null {
    const result = getSecretSync(target, account);
    if (result === null) return null;
    try {
      return decodeSecret(result.secret);
    } finally {
      result.secret.fill(0);
    }
  }

  async function getSecretString(
    target: CredTarget | string,
    account?: string,
  ): Promise<string | null> {
    const result = await getSecret(target, account);
    if (result === null) return null;
    try {
      return decodeSecret(result.secret);
    } finally {
      result.secret.fill(0);
    }
  }

  function resolveSaveArgs(
    args: [SaveSecretOptions | string, string | Uint8Array, (string | Uint8Array)?, SaveSecretOptions?],
  ): { options: SaveSecretOptions & { targetName: string }; secret: string | Uint8Array } {
    const [first, second, third, fourth] = args;
    if (typeof first === "string") {
      if (typeof second !== "string" || third === undefined) {
        throw new TypeError("saveSecret(service, account, secret) requires string service/account.");
      }
      const extra = fourth ?? {};
      if (extra.userName !== undefined) validateName("userName", extra.userName);
      if (extra.comment !== undefined && typeof extra.comment !== "string") {
        throw new TypeError("comment must be a string.");
      }
      if (extra.comment !== undefined) validateTargetName(extra.comment);
      return {
        options: {
          ...extra,
          targetName: targetNameFor(first, second),
          service: first,
          account: second,
          userName: extra.userName ?? second,
        },
        secret: third,
      };
    }
    if (typeof first !== "object" || first === null) {
      throw new TypeError("saveSecret requires an options object or (service, account, secret).");
    }
    const target = resolveTarget(first);
    if (first.userName !== undefined) validateName("userName", first.userName);
    if (first.comment !== undefined && typeof first.comment !== "string") {
      throw new TypeError("comment must be a string.");
    }
    if (first.comment !== undefined) validateTargetName(first.comment);
    if (first.persistence !== undefined && !["session", "local-machine", "enterprise"].includes(first.persistence)) {
      throw new TypeError("persistence must be \"session\", \"local-machine\", or \"enterprise\".");
    }
    return {
      options: { ...first, targetName: target.targetName },
      secret: second as string | Uint8Array,
    };
  }

  function saveSecretSync(
    options: SaveSecretOptions,
    secret: string | Uint8Array,
  ): void;
  function saveSecretSync(
    service: string,
    account: string,
    secret: string | Uint8Array,
    options?: SaveSecretOptions,
  ): void;
  function saveSecretSync(
    first: SaveSecretOptions | string,
    second: string | Uint8Array,
    third?: string | Uint8Array,
    fourth?: SaveSecretOptions,
  ): void {
    const { options, secret } = resolveSaveArgs(
      [first as SaveSecretOptions, second, third, fourth],
    );
    const { bytes, owned } = encodeSecret(secret);
    assertBlobSize(bytes);
    try {
      resolveSyncCached().write(options, bytes);
    } finally {
      if (owned) bytes.fill(0);
    }
  }

  async function saveSecret(
    options: SaveSecretOptions,
    secret: string | Uint8Array,
  ): Promise<void>;
  async function saveSecret(
    service: string,
    account: string,
    secret: string | Uint8Array,
    options?: SaveSecretOptions,
  ): Promise<void>;
  async function saveSecret(
    first: SaveSecretOptions | string,
    second: string | Uint8Array,
    third?: string | Uint8Array,
    fourth?: SaveSecretOptions,
  ): Promise<void> {
    const { options, secret } = resolveSaveArgs(
      [first as SaveSecretOptions, second, third, fourth],
    );
    const { bytes, owned } = encodeSecret(secret);
    assertBlobSize(bytes);
    try {
      (await resolveAsyncCached()).write(options, bytes);
    } finally {
      if (owned) bytes.fill(0);
    }
  }

  function removeSecretSync(target: CredTarget | string, account?: string): boolean {
    const resolved = resolveTargetArgs(target, account);
    return resolveSyncCached().remove(resolved);
  }

  async function removeSecret(target: CredTarget | string, account?: string): Promise<boolean> {
    const resolved = resolveTargetArgs(target, account);
    return (await resolveAsyncCached()).remove(resolved);
  }

  function listSecretsSync(service?: string): CredEntry[] {
    if (service !== undefined) validateName("service", service);
    return resolveSyncCached().list(service);
  }

  async function listSecrets(service?: string): Promise<CredEntry[]> {
    if (service !== undefined) validateName("service", service);
    return (await resolveAsyncCached()).list(service);
  }

  function listAccountsSync(service: string): string[] {
    validateName("service", service);
    return [...new Set(listSecretsSync(service).map((e) => e.account).filter((a) => a !== null))];
  }

  async function listAccounts(service: string): Promise<string[]> {
    validateName("service", service);
    const entries = await listSecrets(service);
    return [...new Set(entries.map((e) => e.account).filter((a) => a !== null))];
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

/** @deprecated Use `CredEntry` returned by `listSecrets`. Secret bytes are no longer exposed by listing. */
export type { SecretRecord } from "./types.ts";
