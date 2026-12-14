/**
 * Universal vault entrypoint with bind-once dispatch.
 *
 * The active backend is resolved lazily on first use and cached: under
 * VaelJS the guarded `vael:darwin/keychain` module is selected (denial is
 * final, H-9); elsewhere the host FFI backend is loaded once. Subsequent
 * calls reuse the cached backend without re-running detection.
 *
 * @module @neotales/darwin-keychain
 */

import { KeychainError } from "./errors.ts";
import { getDarwinBackendSync, getDarwinBackendAsync, isDarwinKeychainAvailable } from "./ffi.ts";
import type { VaultApi, VaultBackend, VaultResolver } from "./vault_core.ts";
import { createFfiVaultBackend, createVaultApiFromResolver } from "./vault_core.ts";
import { createVaelBackend, hasVaelAccessor, isVaelBackendAvailable, tryVaelBackend } from "./vael_backend.ts";
import type { KeychainItem, KeychainOptions } from "./types.ts";

export { KeychainError } from "./errors.ts";
export type { VaultApi } from "./vault_core.ts";

/** Runtime forcing for the subpath entrypoints (`./bun`, `./vael`, …). */
export type VaultRuntime = "auto" | "vael" | "bun" | "deno" | "node" | "txiki";

function txikiSyncError(): never {
  throw new KeychainError(
    "VAEL_UNSUPPORTED_RUNTIME",
    "txiki.js FFI is async-only: use the async API instead of the *Sync methods.",
  );
}

function autoResolver(): VaultResolver {
  return {
    isAvailable(): boolean {
      try {
        if (hasVaelAccessor()) return isVaelBackendAvailable();
        return isDarwinKeychainAvailable();
      } catch {
        return false;
      }
    },
    resolveSync(): VaultBackend {
      const vael = tryVaelBackend();
      if (vael !== undefined) return vael;
      return createFfiVaultBackend(getDarwinBackendSync());
    },
    async resolveAsync(): Promise<VaultBackend> {
      const vael = tryVaelBackend();
      if (vael !== undefined) return vael;
      return createFfiVaultBackend(await getDarwinBackendAsync());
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
        return isDarwinKeychainAvailable();
      } catch {
        return false;
      }
    },
    resolveSync(): VaultBackend {
      if (forced === "vael") return createVaelBackend();
      if (forced === "txiki") return txikiSyncError();
      if (forced === "auto") return autoResolver().resolveSync();
      return createFfiVaultBackend(getDarwinBackendSync());
    },
    async resolveAsync(): Promise<VaultBackend> {
      if (forced === "vael") return createVaelBackend();
      if (forced === "auto") return autoResolver().resolveAsync();
      return createFfiVaultBackend(await getDarwinBackendAsync());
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
 * Reports whether a keychain backend is available in the current runtime.
 *
 * @returns `true` when a runtime-bound backend (or the VaelJS module) is available, `false` when calls would throw `VAEL_DARWIN_UNAVAILABLE`.
 * @example
 * ```ts
 * import { isAvailable } from "@neotales/darwin-keychain";
 *
 * if (isAvailable()) {
 *   console.log("Keychain is available.");
 * }
 * ```
 */
export const isAvailable: () => boolean = api.isAvailable;

/**
 * Reads a generic password's raw bytes.
 *
 * @param service The keychain service attribute.
 * @param account The keychain account attribute.
 * @param options Optional keychain selection.
 * @returns A caller-owned `Uint8Array` copy, or `null` when the item does not exist. Wipe it with `bytes.fill(0)` when done.
 * @throws {TypeError} When `service`, `account`, or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or with `.code` `"VAEL_DARWIN_LIMIT_EXCEEDED"` when a secret exceeds the 1 MiB limit.
 * @throws {KeychainError} With a `VAEL_DARWIN_*` code for real backend failures.
 * @example
 * ```ts
 * import { getSecret } from "@neotales/darwin-keychain";
 *
 * const secret = await getSecret("my-service", "my-account");
 * ```
 */
export const getSecret: (service: string, account: string, options?: KeychainOptions) => Promise<Uint8Array | null> = api.getSecret;

/**
 * Synchronously reads a generic password's raw bytes.
 *
 * @param service The keychain service attribute.
 * @param account The keychain account attribute.
 * @param options Optional keychain selection.
 * @returns A caller-owned `Uint8Array` copy, or `null` when missing. Wipe it with `bytes.fill(0)` when done.
 * @throws {TypeError} When `service`, `account`, or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or with `.code` `"VAEL_DARWIN_LIMIT_EXCEEDED"` when a secret exceeds the 1 MiB limit.
 * @throws {KeychainError} With a `VAEL_DARWIN_*` code for real backend failures.
 * @example
 * ```ts
 * import { getSecretSync } from "@neotales/darwin-keychain";
 *
 * const secret = getSecretSync("my-service", "my-account");
 * ```
 */
export const getSecretSync: (service: string, account: string, options?: KeychainOptions) => Uint8Array | null = api.getSecretSync;

/**
 * Reads a generic password and decodes its UTF-8 bytes to a string. The intermediate buffer is wiped before returning.
 *
 * @param service The keychain service attribute.
 * @param account The keychain account attribute.
 * @param options Optional keychain selection.
 * @returns The decoded secret, or `null` when it does not exist.
 * @throws {TypeError} When `service`, `account`, or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or with `.code` `"VAEL_DARWIN_LIMIT_EXCEEDED"` when a secret exceeds the 1 MiB limit.
 * @throws {KeychainError} With a `VAEL_DARWIN_*` code for real backend failures.
 * @example
 * ```ts
 * import { getSecretString } from "@neotales/darwin-keychain";
 *
 * console.log(await getSecretString("my-service", "my-account"));
 * ```
 */
export const getSecretString: (service: string, account: string, options?: KeychainOptions) => Promise<string | null> = api.getSecretString;

/**
 * Synchronously reads a generic password and decodes its UTF-8 bytes to a string.
 *
 * @param service The keychain service attribute.
 * @param account The keychain account attribute.
 * @param options Optional keychain selection.
 * @returns The decoded secret, or `null` when it does not exist.
 * @throws {TypeError} When `service`, `account`, or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or with `.code` `"VAEL_DARWIN_LIMIT_EXCEEDED"` when a secret exceeds the 1 MiB limit.
 * @throws {KeychainError} With a `VAEL_DARWIN_*` code for real backend failures.
 * @example
 * ```ts
 * import { getSecretStringSync } from "@neotales/darwin-keychain";
 *
 * console.log(getSecretStringSync("my-service", "my-account"));
 * ```
 */
export const getSecretStringSync: (service: string, account: string, options?: KeychainOptions) => string | null = api.getSecretStringSync;

/**
 * Writes or replaces a generic password.
 *
 * @param service The keychain service attribute.
 * @param account The keychain account attribute.
 * @param secret The secret as a string (UTF-8 encoded) or bytes.
 * @param options Optional keychain selection.
 * @throws {TypeError} When `service`, `account`, or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or with `.code` `"VAEL_DARWIN_LIMIT_EXCEEDED"` when a secret exceeds the 1 MiB limit.
 * @throws {KeychainError} With a `VAEL_DARWIN_*` code for real backend failures.
 * @example
 * ```ts
 * import { saveSecret } from "@neotales/darwin-keychain";
 *
 * await saveSecret("my-service", "my-account", "my-secret");
 * ```
 */
export const saveSecret: (service: string, account: string, secret: string | Uint8Array, options?: KeychainOptions) => Promise<void> = api.saveSecret;

/**
 * Synchronously writes or replaces a generic password.
 *
 * @param service The keychain service attribute.
 * @param account The keychain account attribute.
 * @param secret The secret as a string (UTF-8 encoded) or bytes.
 * @param options Optional keychain selection.
 * @throws {TypeError} When `service`, `account`, or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or with `.code` `"VAEL_DARWIN_LIMIT_EXCEEDED"` when a secret exceeds the 1 MiB limit.
 * @throws {KeychainError} With a `VAEL_DARWIN_*` code for real backend failures.
 * @example
 * ```ts
 * import { saveSecretSync } from "@neotales/darwin-keychain";
 *
 * saveSecretSync("my-service", "my-account", "my-secret");
 * ```
 */
export const saveSecretSync: (service: string, account: string, secret: string | Uint8Array, options?: KeychainOptions) => void = api.saveSecretSync;

/**
 * Removes a generic password.
 *
 * @param service The keychain service attribute.
 * @param account The keychain account attribute.
 * @param options Optional keychain selection.
 * @returns `true` when an item was removed, `false` when none existed.
 * @throws {TypeError} When `service`, `account`, or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty.
 * @throws {KeychainError} With a `VAEL_DARWIN_*` code for real backend failures.
 * @example
 * ```ts
 * import { removeSecret } from "@neotales/darwin-keychain";
 *
 * console.log(await removeSecret("my-service", "my-account"));
 * ```
 */
export const removeSecret: (service: string, account: string, options?: KeychainOptions) => Promise<boolean> = api.removeSecret;

/**
 * Synchronously removes a generic password.
 *
 * @param service The keychain service attribute.
 * @param account The keychain account attribute.
 * @param options Optional keychain selection.
 * @returns `true` when an item was removed, `false` when none existed.
 * @throws {TypeError} When `service`, `account`, or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty.
 * @throws {KeychainError} With a `VAEL_DARWIN_*` code for real backend failures.
 * @example
 * ```ts
 * import { removeSecretSync } from "@neotales/darwin-keychain";
 *
 * console.log(removeSecretSync("my-service", "my-account"));
 * ```
 */
export const removeSecretSync: (service: string, account: string, options?: KeychainOptions) => boolean = api.removeSecretSync;

/**
 * Lists generic-password metadata without exposing secret bytes.
 *
 * @param service Optional service attribute to filter by.
 * @param options Optional keychain selection.
 * @returns Metadata-only items; secret bytes are never exposed.
 * @throws {TypeError} When `service` or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` is empty.
 * @throws {KeychainError} With `.code` `"VAEL_DARWIN_UNAVAILABLE"` when listing every item on an FFI runtime (pass a service), or a `VAEL_DARWIN_*` code when enumeration fails.
 * @example
 * ```ts
 * import { listSecrets } from "@neotales/darwin-keychain";
 *
 * const items = await listSecrets("my-service");
 * console.log(items[0]?.account);
 * ```
 */
export const listSecrets: (service?: string, options?: KeychainOptions) => Promise<KeychainItem[]> = api.listSecrets;

/**
 * Synchronously lists generic-password metadata without exposing secret bytes.
 *
 * @param service Optional service attribute to filter by.
 * @param options Optional keychain selection.
 * @returns Metadata-only items; secret bytes are never exposed.
 * @throws {TypeError} When `service` or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` is empty.
 * @throws {KeychainError} With `.code` `"VAEL_DARWIN_UNAVAILABLE"` when listing every item on an FFI runtime (pass a service), or a `VAEL_DARWIN_*` code when enumeration fails.
 * @example
 * ```ts
 * import { listSecretsSync } from "@neotales/darwin-keychain";
 *
 * const items = listSecretsSync("my-service");
 * console.log(items[0]?.account);
 * ```
 */
export const listSecretsSync: (service?: string, options?: KeychainOptions) => KeychainItem[] = api.listSecretsSync;

/**
 * Lists account names for a service.
 *
 * @param service The service attribute to filter by.
 * @param options Optional keychain selection.
 * @returns The account attributes found for the service.
 * @throws {TypeError} When `service` or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` is empty.
 * @throws {KeychainError} With a `VAEL_DARWIN_*` code for real backend failures.
 * @example
 * ```ts
 * import { listAccounts } from "@neotales/darwin-keychain";
 *
 * console.log(await listAccounts("my-service"));
 * ```
 */
export const listAccounts: (service: string, options?: KeychainOptions) => Promise<string[]> = api.listAccounts;

/**
 * Synchronously lists account names for a service.
 *
 * @param service The service attribute to filter by.
 * @param options Optional keychain selection.
 * @returns The account attributes found for the service.
 * @throws {TypeError} When `service` or option values are not strings or contain NUL characters.
 * @throws {RangeError} When `service` is empty.
 * @throws {KeychainError} With a `VAEL_DARWIN_*` code for real backend failures.
 * @example
 * ```ts
 * import { listAccountsSync } from "@neotales/darwin-keychain";
 *
 * console.log(listAccountsSync("my-service"));
 * ```
 */
export const listAccountsSync: (service: string, options?: KeychainOptions) => string[] = api.listAccountsSync;
export type { KeychainItem, KeychainOptions } from "./types.ts";
export type { SecretRecord } from "./types.ts";
