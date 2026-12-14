/**
 * Vault pre-bound to the txiki.js FFI backend.
 *
 * `tjs:ffi` is async-only, so the backend is loaded lazily inside the
 * async resolver (zero top-level await); the `*Sync` methods throw
 * `VAEL_UNSUPPORTED_RUNTIME`.
 *
 * @module @neotales/win-cred/txiki
 */

import { WinCredError } from "./errors.ts";
import type { VaultApi, VaultBackend, VaultResolver } from "./vault_core.ts";
import { createFfiVaultBackend, createVaultApiFromResolver } from "./vault_core.ts";

let backendPromise: Promise<VaultBackend> | undefined;

async function resolveTxikiBackend(): Promise<VaultBackend> {
  backendPromise ??= (async (): Promise<VaultBackend> => {
    const ffi = await import("./ffi_txiki.ts");
    await ffi.loadTxikiBackendAsync();
    ffi.open();
    return createFfiVaultBackend(ffi.backend);
  })();
  try {
    return await backendPromise;
  } catch (error) {
    backendPromise = undefined;
    throw error;
  }
}

const resolver: VaultResolver = {
  isAvailable: (): boolean => false,
  resolveSync: (): VaultBackend => {
    throw new WinCredError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "txiki.js FFI is async-only: use the async API instead of the *Sync methods.",
    );
  },
  resolveAsync: resolveTxikiBackend,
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
