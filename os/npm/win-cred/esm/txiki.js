/**
 * Vault pre-bound to the txiki.js FFI backend.
 *
 * `tjs:ffi` is async-only, so the backend is loaded lazily inside the
 * async resolver (zero top-level await); the `*Sync` methods throw
 * `VAEL_UNSUPPORTED_RUNTIME`.
 *
 * @module @neotales/win-cred/txiki
 */
import "./_dnt.polyfills.js";
import { WinCredError } from "./errors.js";
import { createFfiVaultBackend, createVaultApiFromResolver } from "./vault_core.js";
let backendPromise;
async function resolveTxikiBackend() {
    backendPromise ??= (async () => {
        const ffi = await import("./ffi_txiki.js");
        await ffi.loadTxikiBackendAsync();
        ffi.open();
        return createFfiVaultBackend(ffi.backend);
    })();
    try {
        return await backendPromise;
    }
    catch (error) {
        backendPromise = undefined;
        throw error;
    }
}
const resolver = {
    isAvailable: () => false,
    resolveSync: () => {
        throw new WinCredError("VAEL_UNSUPPORTED_RUNTIME", "txiki.js FFI is async-only: use the async API instead of the *Sync methods.");
    },
    resolveAsync: resolveTxikiBackend,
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
