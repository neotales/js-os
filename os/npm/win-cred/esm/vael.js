/**
 * Vault pre-bound to the guarded `vael:win32/cred` Vael native module.
 *
 * Imports only the pure vault core and the Vael backend adapter; no FFI
 * backends for other runtimes are ever loaded.
 *
 * @module @neotales/win-cred/vael
 */
import "./_dnt.polyfills.js";
import { createVaultApiFromResolver } from "./vault_core.js";
import { createVaelBackend, isVaelBackendAvailable } from "./vael_backend.js";
const resolver = {
    isAvailable: isVaelBackendAvailable,
    resolveSync: createVaelBackend,
    resolveAsync: async () => createVaelBackend(),
};
const api = createVaultApiFromResolver(resolver);
export const isAvailable = api.isAvailable;
export const getSecret = api.getSecret;
export const getSecretSync = api.getSecretSync;
export const getSecretString = api.getSecretString;
export const getSecretStringSync = api.getSecretStringSync;
export const saveSecret = api.saveSecret;
export const saveSecretSync = api.saveSecretSync;
export const removeSecret = api.removeSecret;
export const removeSecretSync = api.removeSecretSync;
export const listSecrets = api.listSecrets;
export const listSecretsSync = api.listSecretsSync;
export const listAccounts = api.listAccounts;
export const listAccountsSync = api.listAccountsSync;
export { WinCredError } from "./errors.js";
export { MAX_CREDENTIAL_BLOB_BYTES, parseCredTargetName, targetNameFor } from "./vault_core.js";
