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
import { getWinCredBackendAsync, getWinCredBackendSync, isWinCredAvailable, winCredUnavailableError } from "./ffi.ts";
import { WinCredError, withCode } from "./errors.ts";

export { WinCredError } from "./errors.ts";
export type { CredEntry, CredPersistence, CredSecret, CredTarget, SaveSecretOptions } from "./types.ts";

/** Maximum credential blob size enforced by Windows Credential Manager. */
export const MAX_CREDENTIAL_BLOB_BYTES = 2560;

const MAX_LIST_ENTRIES = 4096;
const encoder = new TextEncoder();
const fatalDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });

/** Runtime forcing for the subpath entrypoints (`./bun`, `./vael`, …). */
export type VaultRuntime = "auto" | "vael" | "bun" | "deno" | "node" | "txiki";

function vaelGetter(): ((specifier: string) => unknown) | undefined {
  const vael = (globalThis as { Vael?: { getBuiltInModule?: (s: string) => unknown } }).Vael;
  return typeof vael?.getBuiltInModule === "function"
    ? (specifier) => vael.getBuiltInModule!(specifier)
    : undefined;
}

interface VaelCredModule {
  isAvailable?: () => boolean;
  getSecretSync(target: CredTarget): CredSecret | null;
  saveSecretSync(options: SaveSecretOptions, secret: string | Uint8Array): void;
  removeSecretSync(target: CredTarget): boolean;
  listSecretsSync(service?: string): readonly CredEntry[];
}

function vaelModule(forced: VaultRuntime): VaelCredModule | undefined {
  const getter = vaelGetter();
  if (getter === undefined) {
    if (forced === "vael") {
      throw new WinCredError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "vael:win32/cred requires the VaelJS runtime (Vael.getBuiltInModule is unavailable).",
      );
    }
    return undefined;
  }
  const mod = getter("vael:win32/cred") as VaelCredModule | undefined;
  if (mod && typeof mod.getSecretSync === "function") return mod;
  throw new WinCredError(
    "VAEL_UNSUPPORTED_RUNTIME",
    "vael:win32/cred was denied by the VaelJS capability accessor.",
  );
}

/** Resolved write/read parameters shared by both backends. */
interface ResolvedTarget {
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
 * @example
 * ```ts
 * import { targetNameFor } from "@neotales/win-cred";
 *
 * console.log(targetNameFor("myapp", "token")); // "myapp/token"
 * ```
 */
export function targetNameFor(service: string, account: string): string {
  validateName("service", service);
  validateName("account", account);
  return `${service}/${account}`;
}

/**
 * Parses a `"{service}/{account}"` target name.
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
interface VaultBackend {
  read(target: ResolvedTarget): CredSecret | null;
  write(options: SaveSecretOptions & { targetName: string }, secret: Uint8Array): void;
  remove(target: ResolvedTarget): boolean;
  list(service?: string): CredEntry[];
}

function ffiBackend(backend: WinCredentials): VaultBackend {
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

function wrapVaelError(error: unknown): WinCredError {
  if (error instanceof WinCredError) return error;
  const code = (error as { code?: unknown })?.code;
  if (code === "VAEL_UNSUPPORTED_PLATFORM") return winCredUnavailableError();
  const message = error instanceof Error ? error.message : String(error);
  return new WinCredError(typeof code === "string" ? code : "VAEL_WIN32_SYSTEM", message, {
    cause: error,
  });
}

function vaelBackend(mod: VaelCredModule): VaultBackend {
  return {
    read(target) {
      let result: CredSecret | null;
      try {
        result = mod.getSecretSync({
          targetName: target.targetName,
          service: target.service,
          account: target.account,
        });
      } catch (error) {
        throw wrapVaelError(error);
      }
      return result === null ? null : { ...result, secret: result.secret.slice() };
    },
    write(options, secret) {
      try {
        mod.saveSecretSync(
        {
          targetName: options.targetName,
          service: options.service,
          account: options.account,
          userName: options.userName,
          comment: options.comment,
          persistence: options.persistence,
        },
          secret,
        );
      } catch (error) {
        throw wrapVaelError(error);
      }
    },
    remove(target) {
      try {
        return mod.removeSecretSync({
          targetName: target.targetName,
          service: target.service,
          account: target.account,
        });
      } catch (error) {
        throw wrapVaelError(error);
      }
    },
    list(service) {
      let entries: readonly CredEntry[];
      try {
        entries = mod.listSecretsSync(service);
      } catch (error) {
        throw wrapVaelError(error);
      }
      if (entries.length > MAX_LIST_ENTRIES) {
        throw new WinCredError(
          "VAEL_WIN32_LIMIT_EXCEEDED",
          `Credential listing exceeds ${MAX_LIST_ENTRIES} entries.`,
        );
      }
      return [...entries].map((e) => ({
        targetName: e.targetName,
        service: e.service ?? null,
        account: e.account ?? null,
        userName: e.userName ?? null,
        comment: e.comment ?? null,
        persistence: e.persistence,
        lastWrittenUnixMs: e.lastWrittenUnixMs ?? null,
      }));
    },
  };
}

function resolveSyncBackend(forced: VaultRuntime): VaultBackend {
  if (forced === "vael" || forced === "auto") {
    const mod = vaelModule(forced);
    if (mod !== undefined) return vaelBackend(mod);
  }
  if (forced === "txiki") {
    throw new WinCredError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "txiki.js FFI is async-only: use the async API instead of the *Sync methods.",
    );
  }
  return ffiBackend(getWinCredBackendSync());
}

async function resolveAsyncBackend(forced: VaultRuntime): Promise<VaultBackend> {
  if (forced === "vael" || forced === "auto") {
    const mod = vaelModule(forced);
    if (mod !== undefined) return vaelBackend(mod);
  }
  return ffiBackend(await getWinCredBackendAsync());
}

/**
 * Creates the vault API bound to a forced runtime backend.
 *
 * @internal
 */
/** Public vault API returned by {@linkcode createVaultApi}. */
export interface VaultApi {
  isAvailable(): boolean;
  getSecret(target: CredTarget | string, account?: string): Promise<CredSecret | null>;
  getSecretSync(target: CredTarget | string, account?: string): CredSecret | null;
  getSecretString(target: CredTarget | string, account?: string): Promise<string | null>;
  getSecretStringSync(target: CredTarget | string, account?: string): string | null;
  saveSecret(options: SaveSecretOptions, secret: string | Uint8Array): Promise<void>;
  saveSecret(service: string, account: string, secret: string | Uint8Array, options?: SaveSecretOptions): Promise<void>;
  saveSecretSync(options: SaveSecretOptions, secret: string | Uint8Array): void;
  saveSecretSync(service: string, account: string, secret: string | Uint8Array, options?: SaveSecretOptions): void;
  removeSecret(target: CredTarget | string, account?: string): Promise<boolean>;
  removeSecretSync(target: CredTarget | string, account?: string): boolean;
  listSecrets(service?: string): Promise<CredEntry[]>;
  listSecretsSync(service?: string): CredEntry[];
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
      return isWinCredAvailable();
    } catch {
      return false;
    }
  }

  function getSecretSync(
    target: CredTarget | string,
    account?: string,
  ): CredSecret | null {
    const resolved = resolveTargetArgs(target, account);
    return resolveSyncBackend(forced).read(resolved);
  }

  async function getSecret(
    target: CredTarget | string,
    account?: string,
  ): Promise<CredSecret | null> {
    const resolved = resolveTargetArgs(target, account);
    return (await resolveAsyncBackend(forced)).read(resolved);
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
      resolveSyncBackend(forced).write(options, bytes);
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
      (await resolveAsyncBackend(forced)).write(options, bytes);
    } finally {
      if (owned) bytes.fill(0);
    }
  }

  function removeSecretSync(target: CredTarget | string, account?: string): boolean {
    const resolved = resolveTargetArgs(target, account);
    return resolveSyncBackend(forced).remove(resolved);
  }

  async function removeSecret(target: CredTarget | string, account?: string): Promise<boolean> {
    const resolved = resolveTargetArgs(target, account);
    return (await resolveAsyncBackend(forced)).remove(resolved);
  }

  function listSecretsSync(service?: string): CredEntry[] {
    if (service !== undefined) validateName("service", service);
    return resolveSyncBackend(forced).list(service);
  }

  async function listSecrets(service?: string): Promise<CredEntry[]> {
    if (service !== undefined) validateName("service", service);
    return (await resolveAsyncBackend(forced)).list(service);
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

const api: VaultApi = createVaultApi("auto");

export const isAvailable: typeof api.isAvailable = api.isAvailable;
export const getSecret: typeof api.getSecret = api.getSecret;
export const getSecretSync: typeof api.getSecretSync = api.getSecretSync;
export const getSecretString: typeof api.getSecretString = api.getSecretString;
export const getSecretStringSync: typeof api.getSecretStringSync = api.getSecretStringSync;
export const saveSecret: typeof api.saveSecret = api.saveSecret;
export const saveSecretSync: typeof api.saveSecretSync = api.saveSecretSync;
export const removeSecret: typeof api.removeSecret = api.removeSecret;
export const removeSecretSync: typeof api.removeSecretSync = api.removeSecretSync;
export const listSecrets: typeof api.listSecrets = api.listSecrets;
export const listSecretsSync: typeof api.listSecretsSync = api.listSecretsSync;
export const listAccounts: typeof api.listAccounts = api.listAccounts;
export const listAccountsSync: typeof api.listAccountsSync = api.listAccountsSync;

/** @deprecated Use `CredEntry` returned by `listSecrets`. Secret bytes are no longer exposed by listing. */
export type { SecretRecord } from "./types.ts";
