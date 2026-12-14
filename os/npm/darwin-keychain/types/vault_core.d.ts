/**
 * macOS keychain vault helpers.
 *
 * Async-first API matching `vael:darwin/keychain`, with `*Sync` counterparts.
 * `listSecrets` returns metadata only — secret bytes are never exposed (and
 * any internally-read secret buffers are scrubbed immediately).
 *
 * @module @neotales/darwin-keychain (vault_core, pure shared logic)
 */
import type { DarwinKeychainBackend, KeychainItem, KeychainOptions } from "./types.js";
export type { KeychainItem, KeychainOptions } from "./types.js";
export { KeychainError } from "./errors.js";
/** Internal synchronous vault backend. */
export interface VaultBackend {
    getSecret(service: string, account: string, options?: KeychainOptions): Uint8Array | null;
    saveSecret(service: string, account: string, secret: Uint8Array, options?: KeychainOptions): void;
    removeSecret(service: string, account: string, options?: KeychainOptions): boolean;
    listItems(service?: string, options?: KeychainOptions): KeychainItem[];
}
export declare function createFfiVaultBackend(backend: DarwinKeychainBackend): VaultBackend;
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
export declare function createVaultApiFromResolver(resolver: VaultResolver): VaultApi;
/** @deprecated Use `KeychainItem` returned by `listSecrets`. Secret bytes are no longer exposed by listing. */
export type { SecretRecord } from "./types.js";
