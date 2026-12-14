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
declare const api: VaultApi;
/** Returns whether a vault backend is available in the current runtime. */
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
export type { CredEntry, CredPersistence, CredSecret, CredTarget, SaveSecretOptions } from "./types.js";
export type { SecretRecord } from "./types.js";
