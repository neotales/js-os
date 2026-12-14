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
import type { VaultApi } from "./vault_core.js";
import type { CredEntry, CredSecret, CredTarget, SaveSecretOptions } from "./types.js";
export { WinCredError } from "./errors.js";
export type { VaultApi } from "./vault_core.js";
export { MAX_CREDENTIAL_BLOB_BYTES, parseCredTargetName, targetNameFor } from "./vault_core.js";
/** Runtime forcing for the subpath entrypoints (`./bun`, `./vael`, …). */
export type VaultRuntime = "auto" | "vael" | "bun" | "deno" | "node" | "txiki";
/**
 * Creates the vault API bound to a forced runtime backend.
 *
 * @internal
 */
export declare function createVaultApi(forced?: VaultRuntime): VaultApi;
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
export declare const isAvailable: () => boolean;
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
export declare const getSecret: (target: CredTarget | string, account?: string) => Promise<CredSecret | null>;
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
export declare const getSecretSync: (target: CredTarget | string, account?: string) => CredSecret | null;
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
export declare const getSecretString: (target: CredTarget | string, account?: string) => Promise<string | null>;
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
export declare const getSecretStringSync: (target: CredTarget | string, account?: string) => string | null;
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
export declare const saveSecret: {
    (options: SaveSecretOptions, secret: string | Uint8Array): Promise<void>;
    (service: string, account: string, secret: string | Uint8Array, options?: SaveSecretOptions): Promise<void>;
};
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
export declare const saveSecretSync: {
    (options: SaveSecretOptions, secret: string | Uint8Array): void;
    (service: string, account: string, secret: string | Uint8Array, options?: SaveSecretOptions): void;
};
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
export declare const removeSecret: (target: CredTarget | string, account?: string) => Promise<boolean>;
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
export declare const removeSecretSync: (target: CredTarget | string, account?: string) => boolean;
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
export declare const listSecrets: (service?: string) => Promise<CredEntry[]>;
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
export declare const listSecretsSync: (service?: string) => CredEntry[];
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
export declare const listAccounts: (service: string) => Promise<string[]>;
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
export declare const listAccountsSync: (service: string) => string[];
export type { CredEntry, CredPersistence, CredSecret, CredTarget, SaveSecretOptions } from "./types.js";
export type { SecretRecord } from "./types.js";
