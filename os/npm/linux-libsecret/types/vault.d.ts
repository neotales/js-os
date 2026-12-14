/** Linux libsecret vault helpers. @module @neotales/linux-libsecret */
import type { LibsecretEntry, LibsecretOptions } from "./types.js";
export type { LibsecretEntry, LibsecretOptions } from "./types.js";
export { LibsecretError } from "./errors.js";
/** Runtime forcing for the subpath entrypoints (`./bun`, `./vael`, …). */
export type VaultRuntime = "auto" | "vael" | "bun" | "deno" | "node" | "txiki";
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
export declare function createVaultApi(forced?: VaultRuntime): VaultApi;
declare const api: VaultApi;
/** Returns whether libsecret is available in the current runtime. */
export declare const isAvailable: typeof api.isAvailable;
/** Asynchronously reads a stored secret as raw bytes, or `null` when missing. */
export declare const getSecret: typeof api.getSecret;
/** Synchronously reads a stored secret as raw bytes, or `null` when missing. */
export declare const getSecretSync: typeof api.getSecretSync;
/** Asynchronously reads and decodes a stored secret. */
export declare const getSecretString: typeof api.getSecretString;
/** Synchronously reads and decodes a stored secret. */
export declare const getSecretStringSync: typeof api.getSecretStringSync;
/** Asynchronously stores or updates a secret record. */
export declare const saveSecret: typeof api.saveSecret;
/** Synchronously stores or updates a secret record. */
export declare const saveSecretSync: typeof api.saveSecretSync;
/** Asynchronously deletes a secret record. */
export declare const removeSecret: typeof api.removeSecret;
/** Synchronously deletes a secret record. */
export declare const removeSecretSync: typeof api.removeSecretSync;
/** Asynchronously lists metadata-only entries (never secret bytes). */
export declare const listSecrets: typeof api.listSecrets;
/** Synchronously lists metadata-only entries (never secret bytes). */
export declare const listSecretsSync: typeof api.listSecretsSync;
/** Asynchronously lists distinct account names stored under `service`. */
export declare const listAccounts: typeof api.listAccounts;
/** Synchronously lists distinct account names stored under `service`. */
export declare const listAccountsSync: typeof api.listAccountsSync;
/** @deprecated Use `LibsecretEntry` returned by `listSecrets`. Secret bytes are no longer exposed by listing. */
export type { SecretRecord } from "./types.js";
