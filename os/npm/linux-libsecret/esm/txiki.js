/** Linux libsecret vault pre-bound to the `txiki` backend. @module @neotales/linux-libsecret/txiki */
import "./_dnt.polyfills.js";
import { createVaultApi } from "./vault.js";
const api = createVaultApi("txiki");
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
export const isAvailable = api.isAvailable;
export { LibsecretError } from "./vault.js";
