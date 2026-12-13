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
