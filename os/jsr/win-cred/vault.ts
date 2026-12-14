/**
 * Universal vault entrypoint with bind-once dispatch.
 *
 * The active backend is resolved lazily on first use and cached: under
 * VaelJS the guarded `vael:win32/cred` module is selected (denial is
 * final, H-9); elsewhere the host FFI backend is loaded once. Subsequent
 * calls reuse the cached backend without re-running detection.
 *
 * @module @neotales/win-cred
 */

import { WinCredError } from "./errors.ts";
import { getWinCredBackendSync, getWinCredBackendAsync, isWinCredAvailable } from "./ffi.ts";
import type { VaultApi, VaultBackend, VaultResolver } from "./vault_core.ts";
import { createFfiVaultBackend, createVaultApiFromResolver } from "./vault_core.ts";
import { createVaelBackend, hasVaelAccessor, isVaelBackendAvailable, tryVaelBackend } from "./vael_backend.ts";
import type { CredEntry, CredSecret, CredTarget, SaveSecretOptions } from "./types.ts";

export { WinCredError } from "./errors.ts";
export type { VaultApi } from "./vault_core.ts";
export { MAX_CREDENTIAL_BLOB_BYTES, parseCredTargetName, targetNameFor } from "./vault_core.ts";

/** Runtime forcing for the subpath entrypoints (`./bun`, `./vael`, …). */
export type VaultRuntime = "auto" | "vael" | "bun" | "deno" | "node" | "txiki";

function txikiSyncError(): never {
  throw new WinCredError(
    "VAEL_UNSUPPORTED_RUNTIME",
    "txiki.js FFI is async-only: use the async API instead of the *Sync methods.",
  );
}

function autoResolver(): VaultResolver {
  return {
    isAvailable(): boolean {
      try {
        if (hasVaelAccessor()) return isVaelBackendAvailable();
        return isWinCredAvailable();
      } catch {
        return false;
      }
    },
    resolveSync(): VaultBackend {
      const vael = tryVaelBackend();
      if (vael !== undefined) return vael;
      return createFfiVaultBackend(getWinCredBackendSync());
    },
    async resolveAsync(): Promise<VaultBackend> {
      const vael = tryVaelBackend();
      if (vael !== undefined) return vael;
      return createFfiVaultBackend(await getWinCredBackendAsync());
    },
  };
}

function forcedResolver(forced: VaultRuntime): VaultResolver {
  return {
    isAvailable(): boolean {
      try {
        if (forced === "vael") return isVaelBackendAvailable();
        if (forced === "auto") return autoResolver().isAvailable();
        if (forced === "txiki") return false;
        return isWinCredAvailable();
      } catch {
        return false;
      }
    },
    resolveSync(): VaultBackend {
      if (forced === "vael") return createVaelBackend();
      if (forced === "txiki") return txikiSyncError();
      if (forced === "auto") return autoResolver().resolveSync();
      return createFfiVaultBackend(getWinCredBackendSync());
    },
    async resolveAsync(): Promise<VaultBackend> {
      if (forced === "vael") return createVaelBackend();
      if (forced === "auto") return autoResolver().resolveAsync();
      return createFfiVaultBackend(await getWinCredBackendAsync());
    },
  };
}

/**
 * Creates the vault API bound to a forced runtime backend.
 *
 * @internal
 */
export function createVaultApi(forced: VaultRuntime = "auto"): VaultApi {
  return createVaultApiFromResolver(forcedResolver(forced));
}

const api: VaultApi = createVaultApiFromResolver(autoResolver());

/**
 * Reports whether a Credential Manager backend is available in the current runtime.
 *
 * @returns `true` when a runtime-bound backend (or the VaelJS module) is available, `false` when calls would throw `VAEL_UNSUPPORTED_*`.
 * @example
 * ```ts
 * import { isAvailable } from "@neotales/win-cred";
 *
 * if (isAvailable()) {
 *   console.log("Credential Manager is available.");
 * }
 * ```
 */
export const isAvailable: () => boolean = api.isAvailable;

/**
 * Reads a credential and its secret bytes.
 *
 * @param target A `{ service, account }` object, a `{ targetName }` object, or the service string when `account` is the second argument.
 * @param account The account name when `target` is a service string.
 * @returns The credential with a caller-owned `secret` copy, or `null` when the credential does not exist.
 * @throws {TypeError} When the target is not a `{ service, account }` / `{ targetName }` object, `account` is missing for a string target, or names contain NUL characters.
 * @throws {RangeError} When `targetName` or a name part is empty.
 * @throws {WinCredError} With a `VAEL_WIN32_*` code for non-`NOT_FOUND` failures (access denied, unsupported host, and so on).
 * @example
 * ```ts
 * import { getSecret } from "@neotales/win-cred";
 *
 * const credential = await getSecret("myapp", "token");
 * console.log(credential?.secret.byteLength);
 * ```
 */
export const getSecret: (target: CredTarget | string, account?: string) => Promise<CredSecret | null> = api.getSecret;

/**
 * Synchronously reads a credential and its secret bytes.
 *
 * @param target A `{ service, account }` object, a `{ targetName }` object, or the service string when `account` is the second argument.
 * @param account The account name when `target` is a service string.
 * @returns The credential with a caller-owned `secret` copy, or `null` when missing.
 * @throws {TypeError} When the target is not a `{ service, account }` / `{ targetName }` object, `account` is missing for a string target, or names contain NUL characters.
 * @throws {RangeError} When `targetName` or a name part is empty.
 * @throws {WinCredError} With a `VAEL_WIN32_*` code for non-`NOT_FOUND` failures (access denied, unsupported host, and so on).
 * @example
 * ```ts
 * import { getSecretSync } from "@neotales/win-cred";
 *
 * const credential = getSecretSync("myapp", "token");
 * console.log(credential?.secret.byteLength);
 * ```
 */
export const getSecretSync: (target: CredTarget | string, account?: string) => CredSecret | null = api.getSecretSync;

/**
 * Reads a credential and decodes its UTF-8 secret to a string. The intermediate buffer is wiped before returning.
 *
 * @param target A `{ service, account }` object, a `{ targetName }` object, or the service string when `account` is the second argument.
 * @param account The account name when `target` is a service string.
 * @returns The decoded secret, or `null` when the credential does not exist.
 * @throws {TypeError} When the target is not a `{ service, account }` / `{ targetName }` object, `account` is missing for a string target, or names contain NUL characters.
 * @throws {RangeError} When `targetName` or a name part is empty.
 * @throws {WinCredError} With a `VAEL_WIN32_*` code for non-`NOT_FOUND` failures (access denied, unsupported host, and so on).
 * @example
 * ```ts
 * import { getSecretString } from "@neotales/win-cred";
 *
 * console.log(await getSecretString("myapp", "token"));
 * ```
 */
export const getSecretString: (target: CredTarget | string, account?: string) => Promise<string | null> = api.getSecretString;

/**
 * Synchronously reads a credential and decodes its UTF-8 secret to a string.
 *
 * @param target A `{ service, account }` object, a `{ targetName }` object, or the service string when `account` is the second argument.
 * @param account The account name when `target` is a service string.
 * @returns The decoded secret, or `null` when the credential does not exist.
 * @throws {TypeError} When the target is not a `{ service, account }` / `{ targetName }` object, `account` is missing for a string target, or names contain NUL characters.
 * @throws {RangeError} When `targetName` or a name part is empty.
 * @throws {WinCredError} With a `VAEL_WIN32_*` code for non-`NOT_FOUND` failures (access denied, unsupported host, and so on).
 * @example
 * ```ts
 * import { getSecretStringSync } from "@neotales/win-cred";
 *
 * console.log(getSecretStringSync("myapp", "token"));
 * ```
 */
export const getSecretStringSync: (target: CredTarget | string, account?: string) => string | null = api.getSecretStringSync;

/**
 * Writes or replaces a credential, in either the `(options, secret)` or `(service, account, secret, options?)` form.
 *
 * @param service The service prefix; must not contain `/` (see `targetNameFor`).
 * @param account The account suffix; may contain `/`.
 * @param secret The secret as a string (UTF-8 encoded) or bytes.
 * @param options The target and metadata (persistence, userName, comment) in the options form; in the service/account form, optional metadata such as persistence, userName, or comment.
 * @throws {TypeError} When the target or secret arguments have the wrong shape, or names contain NUL characters.
 * @throws {RangeError} With `.code` `"VAEL_WIN32_LIMIT_EXCEEDED"` when the secret exceeds `MAX_CREDENTIAL_BLOB_BYTES` (2,560 bytes).
 * @throws {WinCredError} With a `VAEL_WIN32_*` code when the write fails.
 * @example
 * ```ts
 * import { saveSecret } from "@neotales/win-cred";
 *
 * await saveSecret({ service: "myapp", account: "token" }, "my-secret");
 * ```
 */
export const saveSecret: {
  (options: SaveSecretOptions, secret: string | Uint8Array): Promise<void>;
  (service: string, account: string, secret: string | Uint8Array, options?: SaveSecretOptions): Promise<void>;
} = api.saveSecret;

/**
 * Synchronously writes or replaces a credential, in either the `(options, secret)` or `(service, account, secret, options?)` form.
 *
 * @param service The service prefix; must not contain `/` (see `targetNameFor`).
 * @param account The account suffix; may contain `/`.
 * @param secret The secret as a string (UTF-8 encoded) or bytes.
 * @param options The target and metadata (persistence, userName, comment) in the options form; in the service/account form, optional metadata such as persistence, userName, or comment.
 * @throws {TypeError} When the target or secret arguments have the wrong shape, or names contain NUL characters.
 * @throws {RangeError} With `.code` `"VAEL_WIN32_LIMIT_EXCEEDED"` when the secret exceeds `MAX_CREDENTIAL_BLOB_BYTES` (2,560 bytes).
 * @throws {WinCredError} With a `VAEL_WIN32_*` code when the write fails.
 * @example
 * ```ts
 * import { saveSecretSync } from "@neotales/win-cred";
 *
 * saveSecretSync({ service: "myapp", account: "token" }, "my-secret");
 * ```
 */
export const saveSecretSync: {
  (options: SaveSecretOptions, secret: string | Uint8Array): void;
  (service: string, account: string, secret: string | Uint8Array, options?: SaveSecretOptions): void;
} = api.saveSecretSync;

/**
 * Removes a credential.
 *
 * @param target A `{ service, account }` object, a `{ targetName }` object, or the service string when `account` is the second argument.
 * @param account The account name when `target` is a service string.
 * @returns `true` when a credential was removed, `false` when none existed.
 * @throws {TypeError} When the target is not a `{ service, account }` / `{ targetName }` object, `account` is missing for a string target, or names contain NUL characters.
 * @throws {RangeError} When `targetName` or a name part is empty.
 * @throws {WinCredError} With a `VAEL_WIN32_*` code for non-`NOT_FOUND` failures (access denied, unsupported host, and so on).
 * @example
 * ```ts
 * import { removeSecret } from "@neotales/win-cred";
 *
 * console.log(await removeSecret("myapp", "token"));
 * ```
 */
export const removeSecret: (target: CredTarget | string, account?: string) => Promise<boolean> = api.removeSecret;

/**
 * Synchronously removes a credential.
 *
 * @param target A `{ service, account }` object, a `{ targetName }` object, or the service string when `account` is the second argument.
 * @param account The account name when `target` is a service string.
 * @returns `true` when a credential was removed, `false` when none existed.
 * @throws {TypeError} When the target is not a `{ service, account }` / `{ targetName }` object, `account` is missing for a string target, or names contain NUL characters.
 * @throws {RangeError} When `targetName` or a name part is empty.
 * @throws {WinCredError} With a `VAEL_WIN32_*` code for non-`NOT_FOUND` failures (access denied, unsupported host, and so on).
 * @example
 * ```ts
 * import { removeSecretSync } from "@neotales/win-cred";
 *
 * console.log(removeSecretSync("myapp", "token"));
 * ```
 */
export const removeSecretSync: (target: CredTarget | string, account?: string) => boolean = api.removeSecretSync;

/**
 * Lists credential metadata without reading secret bytes.
 *
 * @param service Optional service prefix to filter by (`"{service}/*"`).
 * @returns Metadata-only entries; `secret` is never populated.
 * @throws {TypeError} When `service` is not a string or contains NUL characters.
 * @throws {RangeError} When `service` is present but empty.
 * @throws {WinCredError} With a `VAEL_WIN32_*` code when enumeration fails.
 * @example
 * ```ts
 * import { listSecrets } from "@neotales/win-cred";
 *
 * const entries = await listSecrets("myapp");
 * console.log(entries[0]?.targetName);
 * ```
 */
export const listSecrets: (service?: string) => Promise<CredEntry[]> = api.listSecrets;

/**
 * Synchronously lists credential metadata without reading secret bytes.
 *
 * @param service Optional service prefix to filter by (`"{service}/*"`).
 * @returns Metadata-only entries; `secret` is never populated.
 * @throws {TypeError} When `service` is not a string or contains NUL characters.
 * @throws {RangeError} When `service` is present but empty.
 * @throws {WinCredError} With a `VAEL_WIN32_*` code when enumeration fails.
 * @example
 * ```ts
 * import { listSecretsSync } from "@neotales/win-cred";
 *
 * const entries = listSecretsSync("myapp");
 * console.log(entries[0]?.targetName);
 * ```
 */
export const listSecretsSync: (service?: string) => CredEntry[] = api.listSecretsSync;

/**
 * Lists account names for a service.
 *
 * @param service The service prefix; must not contain `/`}
 * @returns The account suffixes (the part after the first `/`).
 * @throws {TypeError} When `service` is not a string, contains NUL, or contains `/`.
 * @throws {RangeError} When `service` is empty.
 * @throws {WinCredError} With a `VAEL_WIN32_*` code when enumeration fails.
 * @example
 * ```ts
 * import { listAccounts } from "@neotales/win-cred";
 *
 * console.log(await listAccounts("myapp"));
 * ```
 */
export const listAccounts: (service: string) => Promise<string[]> = api.listAccounts;

/**
 * Synchronously lists account names for a service.
 *
 * @param service The service prefix; must not contain `/`}
 * @returns The account suffixes (the part after the first `/`).
 * @throws {TypeError} When `service` is not a string, contains NUL, or contains `/`.
 * @throws {RangeError} When `service` is empty.
 * @throws {WinCredError} With a `VAEL_WIN32_*` code when enumeration fails.
 * @example
 * ```ts
 * import { listAccountsSync } from "@neotales/win-cred";
 *
 * console.log(listAccountsSync("myapp"));
 * ```
 */
export const listAccountsSync: (service: string) => string[] = api.listAccountsSync;
export type { CredEntry, CredPersistence, CredSecret, CredTarget, SaveSecretOptions } from "./types.ts";
export type { SecretRecord } from "./types.ts";
