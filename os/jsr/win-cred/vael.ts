/**
 * Vault pre-bound to the guarded `vael:win32/cred` Vael native module.
 *
 * Imports only the pure vault core and the Vael backend adapter; no FFI
 * backends for other runtimes are ever loaded.
 *
 * @module @neotales/win-cred/vael
 */

import type { VaultApi, VaultResolver } from "./vault_core.ts";
import { createVaultApiFromResolver } from "./vault_core.ts";
import { createVaelBackend, isVaelBackendAvailable } from "./vael_backend.ts";

const resolver: VaultResolver = {
  isAvailable: isVaelBackendAvailable,
  resolveSync: createVaelBackend,
  resolveAsync: async () => createVaelBackend(),
};
const api: VaultApi = createVaultApiFromResolver(resolver);

export const isAvailable: VaultApi["isAvailable"] = api.isAvailable;
export const getSecret: VaultApi["getSecret"] = api.getSecret;
export const getSecretSync: VaultApi["getSecretSync"] = api.getSecretSync;
export const getSecretString: VaultApi["getSecretString"] = api.getSecretString;
export const getSecretStringSync: VaultApi["getSecretStringSync"] = api.getSecretStringSync;
export const saveSecret: VaultApi["saveSecret"] = api.saveSecret;
export const saveSecretSync: VaultApi["saveSecretSync"] = api.saveSecretSync;
export const removeSecret: VaultApi["removeSecret"] = api.removeSecret;
export const removeSecretSync: VaultApi["removeSecretSync"] = api.removeSecretSync;
export const listSecrets: VaultApi["listSecrets"] = api.listSecrets;
export const listSecretsSync: VaultApi["listSecretsSync"] = api.listSecretsSync;
export const listAccounts: VaultApi["listAccounts"] = api.listAccounts;
export const listAccountsSync: VaultApi["listAccountsSync"] = api.listAccountsSync;
export { WinCredError } from "./errors.ts";
export type { CredEntry, CredPersistence, CredSecret, CredTarget, SaveSecretOptions } from "./types.ts";
export { MAX_CREDENTIAL_BLOB_BYTES, parseCredTargetName, targetNameFor } from "./vault_core.ts";
