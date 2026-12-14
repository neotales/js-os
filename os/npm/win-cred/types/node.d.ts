/**
 * Vault pre-bound to the Node.js FFI backend.
 *
 * Imports only the pure vault core and the Node.js backend; no other
 * runtime's FFI glue is loaded. The backend is resolved lazily on first
 * use and cached (bind-once).
 *
 * @module @neotales/win-cred/node
 */
import "./_dnt.polyfills.js";
import type { VaultApi } from "./vault_core.js";
export declare const isAvailable: VaultApi["isAvailable"];
export declare const getSecret: VaultApi["getSecret"];
export declare const getSecretSync: VaultApi["getSecretSync"];
export declare const getSecretString: VaultApi["getSecretString"];
export declare const getSecretStringSync: VaultApi["getSecretStringSync"];
export declare const saveSecret: VaultApi["saveSecret"];
export declare const saveSecretSync: VaultApi["saveSecretSync"];
export declare const removeSecret: VaultApi["removeSecret"];
export declare const removeSecretSync: VaultApi["removeSecretSync"];
export declare const listSecrets: VaultApi["listSecrets"];
export declare const listSecretsSync: VaultApi["listSecretsSync"];
export declare const listAccounts: VaultApi["listAccounts"];
export declare const listAccountsSync: VaultApi["listAccountsSync"];
export { WinCredError } from "./errors.js";
export type { CredEntry, CredPersistence, CredSecret, CredTarget, SaveSecretOptions } from "./types.js";
export { MAX_CREDENTIAL_BLOB_BYTES, parseCredTargetName, targetNameFor } from "./vault_core.js";
