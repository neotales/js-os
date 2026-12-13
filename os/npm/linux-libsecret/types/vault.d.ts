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
    isAvailable(): boolean;
    getSecret(service: string, account: string): Promise<Uint8Array | null>;
    getSecretSync(service: string, account: string): Uint8Array | null;
    getSecretString(service: string, account: string): Promise<string | null>;
    getSecretStringSync(service: string, account: string): string | null;
    saveSecret(service: string, account: string, secret: string | Uint8Array, options?: LibsecretOptions): Promise<void>;
    saveSecretSync(service: string, account: string, secret: string | Uint8Array, options?: LibsecretOptions): void;
    removeSecret(service: string, account: string): Promise<boolean>;
    removeSecretSync(service: string, account: string): boolean;
    listSecrets(service?: string): Promise<LibsecretEntry[]>;
    listSecretsSync(service?: string): LibsecretEntry[];
    listAccounts(service: string): Promise<string[]>;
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
