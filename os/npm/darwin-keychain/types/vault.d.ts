/**
 * macOS keychain vault helpers.
 *
 * Async-first API matching `vael:darwin/keychain`, with `*Sync` counterparts.
 * `listSecrets` returns metadata only — secret bytes are never exposed (and
 * any internally-read secret buffers are scrubbed immediately).
 *
 * @module @neotales/darwin-keychain
 */
import type { KeychainItem, KeychainOptions } from "./types.js";
export type { KeychainItem, KeychainOptions } from "./types.js";
export { KeychainError } from "./errors.js";
/** Runtime forcing for the subpath entrypoints (`./bun`, `./vael`, …). */
export type VaultRuntime = "auto" | "vael" | "bun" | "deno" | "node" | "txiki";
/**
 * Creates the vault API bound to a forced runtime backend.
 *
 * @internal
 */
/** Public vault API returned by {@linkcode createVaultApi}. */
export interface VaultApi {
    isAvailable(): boolean;
    getSecret(service: string, account: string, options?: KeychainOptions): Promise<Uint8Array | null>;
    getSecretSync(service: string, account: string, options?: KeychainOptions): Uint8Array | null;
    getSecretString(service: string, account: string, options?: KeychainOptions): Promise<string | null>;
    getSecretStringSync(service: string, account: string, options?: KeychainOptions): string | null;
    saveSecret(service: string, account: string, secret: string | Uint8Array, options?: KeychainOptions): Promise<void>;
    saveSecretSync(service: string, account: string, secret: string | Uint8Array, options?: KeychainOptions): void;
    removeSecret(service: string, account: string, options?: KeychainOptions): Promise<boolean>;
    removeSecretSync(service: string, account: string, options?: KeychainOptions): boolean;
    listSecrets(service?: string, options?: KeychainOptions): Promise<KeychainItem[]>;
    listSecretsSync(service?: string, options?: KeychainOptions): KeychainItem[];
    listAccounts(service: string, options?: KeychainOptions): Promise<string[]>;
    listAccountsSync(service: string, options?: KeychainOptions): string[];
}
export declare function createVaultApi(forced?: VaultRuntime): VaultApi;
declare const api: VaultApi;
/** Returns whether a macOS keychain backend is available in the current runtime. */
export declare const isAvailable: typeof api.isAvailable;
/** Asynchronously reads a stored secret as raw bytes, or `null` when missing. */
export declare const getSecret: typeof api.getSecret;
/** Synchronously reads a stored secret as raw bytes, or `null` when missing. */
export declare const getSecretSync: typeof api.getSecretSync;
/** Asynchronously reads and decodes a stored secret. */
export declare const getSecretString: typeof api.getSecretString;
/** Synchronously reads and decodes a stored secret. */
export declare const getSecretStringSync: typeof api.getSecretStringSync;
/** Asynchronously stores or updates a generic password record. */
export declare const saveSecret: typeof api.saveSecret;
/** Synchronously stores or updates a generic password record. */
export declare const saveSecretSync: typeof api.saveSecretSync;
/** Asynchronously deletes a generic password record. */
export declare const removeSecret: typeof api.removeSecret;
/** Synchronously deletes a generic password record. */
export declare const removeSecretSync: typeof api.removeSecretSync;
/** Asynchronously lists metadata-only items (never secret bytes). */
export declare const listSecrets: typeof api.listSecrets;
/** Synchronously lists metadata-only items (never secret bytes). */
export declare const listSecretsSync: typeof api.listSecretsSync;
/** Asynchronously lists distinct account names stored under `service`. */
export declare const listAccounts: typeof api.listAccounts;
/** Synchronously lists distinct account names stored under `service`. */
export declare const listAccountsSync: typeof api.listAccountsSync;
/** @deprecated Use `KeychainItem` returned by `listSecrets`. Secret bytes are no longer exposed by listing. */
export type { SecretRecord } from "./types.js";
