/**
 * Vault pre-bound to the Node.js FFI backend.
 *
 * Imports only the pure vault core and the Node.js backend; no other
 * runtime's FFI glue is loaded. The backend is resolved lazily on first
 * use and cached (bind-once).
 *
 * @module @neotales/linux-libsecret/node
 */

import { backend } from "./ffi_node.ts";
import type { LibsecretBindings, LibsecretEntry, LibsecretOptions } from "./types.ts";
import type { VaultApi, VaultResolver } from "./vault_core.ts";
import { createFfiVaultBackend, createVaultApiFromResolver } from "./vault_core.ts";

function probeAvailable(b: LibsecretBindings): boolean {
  try { b.secretSchemaNew("org.freedesktop.Secret.Generic", 0, "service", 0, "account", 0, null); return true; } catch { return false; }
}

const resolver: VaultResolver = {
  isAvailable: (): boolean => probeAvailable(backend),
  resolveSync: () => createFfiVaultBackend(backend),
  resolveAsync: async () => createFfiVaultBackend(backend),
};
const api: VaultApi = createVaultApiFromResolver(resolver);

/**
 * Reports whether a libsecret backend is available in the current runtime.
 *
 * @returns `true` when a runtime-bound backend (or the VaelJS module) is available, `false` when calls would throw `VAEL_LINUX_UNAVAILABLE`.
 * @example
 * ```ts
 * import { isAvailable } from "@neotales/linux-libsecret/node";
 *
 * if (isAvailable()) {
 *   console.log("libsecret is available.");
 * }
 * ```
 */
export const isAvailable: () => boolean = api.isAvailable;

/**
 * Reads a secret's raw bytes.
 *
 * @param service The keyring service attribute.
 * @param account The keyring account attribute.
 * @returns A caller-owned `Uint8Array` copy, or `null` when the secret does not exist. Wipe it with `bytes.fill(0)` when done.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { getSecret } from "@neotales/linux-libsecret/node";
 *
 * const secret = await getSecret("my-service", "my-account");
 * ```
 */
export const getSecret: (service: string, account: string) => Promise<Uint8Array | null> = api.getSecret;

/**
 * Synchronously reads a secret's raw bytes.
 *
 * @param service The keyring service attribute.
 * @param account The keyring account attribute.
 * @returns A caller-owned `Uint8Array` copy, or `null` when missing. Wipe it with `bytes.fill(0)` when done.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { getSecretSync } from "@neotales/linux-libsecret/node";
 *
 * const secret = getSecretSync("my-service", "my-account");
 * ```
 */
export const getSecretSync: (service: string, account: string) => Uint8Array | null = api.getSecretSync;

/**
 * Reads a secret and decodes its UTF-8 bytes to a string. The intermediate buffer is wiped before returning.
 *
 * @param service The keyring service attribute.
 * @param account The keyring account attribute.
 * @returns The decoded secret, or `null` when it does not exist.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { getSecretString } from "@neotales/linux-libsecret/node";
 *
 * console.log(await getSecretString("my-service", "my-account"));
 * ```
 */
export const getSecretString: (service: string, account: string) => Promise<string | null> = api.getSecretString;

/**
 * Synchronously reads a secret and decodes its UTF-8 bytes to a string.
 *
 * @param service The keyring service attribute.
 * @param account The keyring account attribute.
 * @returns The decoded secret, or `null` when it does not exist.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { getSecretStringSync } from "@neotales/linux-libsecret/node";
 *
 * console.log(getSecretStringSync("my-service", "my-account"));
 * ```
 */
export const getSecretStringSync: (service: string, account: string) => string | null = api.getSecretStringSync;

/**
 * Writes or replaces a secret.
 *
 * @param service The keyring service attribute.
 * @param account The keyring account attribute.
 * @param secret The secret as a string (UTF-8 encoded) or bytes.
 * @param options Optional label and collection overrides.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { saveSecret } from "@neotales/linux-libsecret/node";
 *
 * await saveSecret("my-service", "my-account", "my-secret");
 * ```
 */
export const saveSecret: (service: string, account: string, secret: string | Uint8Array, options?: LibsecretOptions) => Promise<void> = api.saveSecret;

/**
 * Synchronously writes or replaces a secret.
 *
 * @param service The keyring service attribute.
 * @param account The keyring account attribute.
 * @param secret The secret as a string (UTF-8 encoded) or bytes.
 * @param options Optional label and collection overrides.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { saveSecretSync } from "@neotales/linux-libsecret/node";
 *
 * saveSecretSync("my-service", "my-account", "my-secret");
 * ```
 */
export const saveSecretSync: (service: string, account: string, secret: string | Uint8Array, options?: LibsecretOptions) => void= api.saveSecretSync;

/**
 * Removes a secret.
 *
 * @param service The keyring service attribute.
 * @param account The keyring account attribute.
 * @returns `true` when a secret was removed, `false` when none existed.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { removeSecret } from "@neotales/linux-libsecret/node";
 *
 * console.log(await removeSecret("my-service", "my-account"));
 * ```
 */
export const removeSecret: (service: string, account: string) => Promise<boolean> = api.removeSecret;

/**
 * Synchronously removes a secret.
 *
 * @param service The keyring service attribute.
 * @param account The keyring account attribute.
 * @returns `true` when a secret was removed, `false` when none existed.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { removeSecretSync } from "@neotales/linux-libsecret/node";
 *
 * console.log(removeSecretSync("my-service", "my-account"));
 * ```
 */
export const removeSecretSync: (service: string, account: string) => boolean = api.removeSecretSync;

/**
 * Lists secret metadata without reading secret bytes.
 *
 * @param service Optional service attribute to filter by.
 * @returns Metadata-only entries; no secret bytes are read or returned.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { listSecrets } from "@neotales/linux-libsecret/node";
 *
 * const entries = await listSecrets("my-service");
 * console.log(entries[0]?.account);
 * ```
 */
export const listSecrets: (service?: string) => Promise<LibsecretEntry[]> = api.listSecrets;

/**
 * Synchronously lists secret metadata without reading secret bytes.
 *
 * @param service Optional service attribute to filter by.
 * @returns Metadata-only entries; no secret bytes are read or returned.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { listSecretsSync } from "@neotales/linux-libsecret/node";
 *
 * const entries = listSecretsSync("my-service");
 * console.log(entries[0]?.account);
 * ```
 */
export const listSecretsSync: (service?: string) => LibsecretEntry[] = api.listSecretsSync;

/**
 * Lists account names for a service.
 *
 * @param service The service attribute to filter by.
 * @returns The account attributes found for the service.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { listAccounts } from "@neotales/linux-libsecret/node";
 *
 * console.log(await listAccounts("my-service"));
 * ```
 */
export const listAccounts: (service: string) => Promise<string[]> = api.listAccounts;

/**
 * Synchronously lists account names for a service.
 *
 * @param service The service attribute to filter by.
 * @returns The account attributes found for the service.
 * @throws {TypeError} When `service` or `account` are not strings or contain NUL characters.
 * @throws {RangeError} When `service` or `account` is empty, or a secret exceeds the size limit.
 * @throws {LibsecretError} With a `VAEL_LINUX_*` code for real backend failures.
 * @example
 * ```ts
 * import { listAccountsSync } from "@neotales/linux-libsecret/node";
 *
 * console.log(listAccountsSync("my-service"));
 * ```
 */
export const listAccountsSync: (service: string) => string[] = api.listAccountsSync;
export { LibsecretError } from "./errors.ts";
export type { LibsecretEntry, LibsecretOptions } from "./types.ts";
