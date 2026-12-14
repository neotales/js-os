/**
 * Universal vault entrypoint with bind-once dispatch.
 *
 * The active backend is resolved lazily on first use and cached: under
 * VaelJS the guarded `vael:linux/libsecret` module is selected (denial is
 * final, H-9); elsewhere the host FFI backend is loaded once. Subsequent
 * calls reuse the cached backend without re-running detection.
 *
 * @module @neotales/linux-libsecret
 */
import { LibsecretError } from "./errors.js";
import { getLibsecretBindingsSync, getLibsecretBindingsAsync, isLinuxKeyringAvailable } from "./ffi.js";
import { createFfiVaultBackend, createVaultApiFromResolver } from "./vault_core.js";
import { createVaelBackend, hasVaelAccessor, isVaelBackendAvailable, tryVaelBackend } from "./vael_backend.js";
export { LibsecretError } from "./errors.js";
function txikiSyncError() {
    throw new LibsecretError("VAEL_UNSUPPORTED_RUNTIME", "txiki.js FFI is async-only: use the async API instead of the *Sync methods.");
}
function autoResolver() {
    return {
        isAvailable() {
            try {
                if (hasVaelAccessor())
                    return isVaelBackendAvailable();
                return isLinuxKeyringAvailable();
            }
            catch {
                return false;
            }
        },
        resolveSync() {
            const vael = tryVaelBackend();
            if (vael !== undefined)
                return vael;
            return createFfiVaultBackend(getLibsecretBindingsSync("auto" === "auto" ? undefined : "auto"));
        },
        async resolveAsync() {
            const vael = tryVaelBackend();
            if (vael !== undefined)
                return vael;
            return createFfiVaultBackend(await getLibsecretBindingsAsync());
        },
    };
}
function forcedResolver(forced) {
    return {
        isAvailable() {
            try {
                if (forced === "vael")
                    return isVaelBackendAvailable();
                if (forced === "auto")
                    return autoResolver().isAvailable();
                if (forced === "txiki")
                    return false;
                return isLinuxKeyringAvailable();
            }
            catch {
                return false;
            }
        },
        resolveSync() {
            if (forced === "vael")
                return createVaelBackend();
            if (forced === "txiki")
                return txikiSyncError();
            if (forced === "auto")
                return autoResolver().resolveSync();
            return createFfiVaultBackend(getLibsecretBindingsSync(forced));
        },
        async resolveAsync() {
            if (forced === "vael")
                return createVaelBackend();
            if (forced === "auto")
                return autoResolver().resolveAsync();
            return createFfiVaultBackend(await getLibsecretBindingsAsync());
        },
    };
}
/**
 * Creates the vault API bound to a forced runtime backend.
 *
 * @internal
 */
export function createVaultApi(forced = "auto") {
    return createVaultApiFromResolver(forcedResolver(forced));
}
const api = createVaultApiFromResolver(autoResolver());
/** Returns whether a vault backend is available in the current runtime. */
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
