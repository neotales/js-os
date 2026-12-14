import type { CredEntry, CredSecret, CredTarget, SaveSecretOptions } from "./types.js";
export { WinCredError } from "./errors.js";
export type { CredEntry, CredPersistence, CredSecret, CredTarget, SaveSecretOptions } from "./types.js";
/** Maximum credential blob size enforced by Windows Credential Manager. */
export declare const MAX_CREDENTIAL_BLOB_BYTES = 2560;
/** Runtime forcing for the subpath entrypoints (`./bun`, `./vael`, …). */
export type VaultRuntime = "auto" | "vael" | "bun" | "deno" | "node" | "txiki";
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
export declare function targetNameFor(service: string, account: string): string;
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
export declare function parseCredTargetName(targetName: string): {
    service: string | null;
    account: string | null;
};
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
export declare function createVaultApi(forced?: VaultRuntime): VaultApi;
declare const api: VaultApi;
export declare const isAvailable: typeof api.isAvailable;
export declare const getSecret: typeof api.getSecret;
export declare const getSecretSync: typeof api.getSecretSync;
export declare const getSecretString: typeof api.getSecretString;
export declare const getSecretStringSync: typeof api.getSecretStringSync;
export declare const saveSecret: typeof api.saveSecret;
export declare const saveSecretSync: typeof api.saveSecretSync;
export declare const removeSecret: typeof api.removeSecret;
export declare const removeSecretSync: typeof api.removeSecretSync;
export declare const listSecrets: typeof api.listSecrets;
export declare const listSecretsSync: typeof api.listSecretsSync;
export declare const listAccounts: typeof api.listAccounts;
export declare const listAccountsSync: typeof api.listAccountsSync;
/** @deprecated Use `CredEntry` returned by `listSecrets`. Secret bytes are no longer exposed by listing. */
export type { SecretRecord } from "./types.js";
