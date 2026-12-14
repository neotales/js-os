/** Linux libsecret vault helpers. @module @neotales/linux-libsecret (vault_core, pure shared logic)
 */
import type { LibsecretBindings, LibsecretEntry, LibsecretOptions } from "./types.js";
export type { LibsecretEntry, LibsecretOptions } from "./types.js";
export { LibsecretError } from "./errors.js";
/** Internal synchronous vault backend (FFI bindings or guarded Vael module). */
export interface VaultBackend {
    getSecret(service: string, account: string): Uint8Array | null;
    saveSecret(service: string, account: string, secret: string, options?: LibsecretOptions): void;
    removeSecret(service: string, account: string): boolean;
    listEntries(service?: string): LibsecretEntry[];
}
export declare function createFfiVaultBackend(bindings: LibsecretBindings): VaultBackend;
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
export declare function createVaultApiFromResolver(resolver: VaultResolver): VaultApi;
/** @deprecated Use `LibsecretEntry` returned by `listSecrets`. Secret bytes are no longer exposed by listing. */
export type { SecretRecord } from "./types.js";
