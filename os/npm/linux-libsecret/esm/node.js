/**
 * Vault pre-bound to the Node.js FFI backend.
 *
 * Imports only the pure vault core and the Node.js backend; no other
 * runtime's FFI glue is loaded. The backend is resolved lazily on first
 * use and cached (bind-once).
 *
 * @module @neotales/linux-libsecret/node
 */
import "./_dnt.polyfills.js";
import { backend } from "./ffi_node.js";
import { createFfiVaultBackend, createVaultApiFromResolver } from "./vault_core.js";
function probeAvailable(b) {
    try {
        b.secretSchemaNew("org.freedesktop.Secret.Generic", 0, "service", 0, "account", 0, null);
        return true;
    }
    catch {
        return false;
    }
}
const resolver = {
    isAvailable: () => probeAvailable(backend),
    resolveSync: () => createFfiVaultBackend(backend),
    resolveAsync: async () => createFfiVaultBackend(backend),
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
export { LibsecretError } from "./errors.js";
