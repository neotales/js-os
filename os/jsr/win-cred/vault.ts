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

import { WinCredError } from "./errors.ts";
import { getWinCredBackendSync, getWinCredBackendAsync, isWinCredAvailable } from "./ffi.ts";
import type { VaultApi, VaultBackend, VaultResolver } from "./vault_core.ts";
import { createFfiVaultBackend, createVaultApiFromResolver } from "./vault_core.ts";
import { createVaelBackend, hasVaelAccessor, isVaelBackendAvailable, tryVaelBackend } from "./vael_backend.ts";

export { WinCredError } from "./errors.ts";
export type { VaultApi } from "./vault_core.ts";
export { MAX_CREDENTIAL_BLOB_BYTES, parseCredTargetName, targetNameFor } from "./vault_core.ts";

/** Runtime forcing for the subpath entrypoints (`./bun`, `./vael`, …). */
export type VaultRuntime = "auto" | "vael" | "bun" | "deno" | "node" | "txiki";

function txikiSyncError(): never {
  throw new WinCredError(
    "VAEL_UNSUPPORTED_RUNTIME",
    "txiki.js FFI is async-only: use the async API instead of the *Sync methods.",
  );
}

function autoResolver(): VaultResolver {
  return {
    isAvailable(): boolean {
      try {
        if (hasVaelAccessor()) return isVaelBackendAvailable();
        return isWinCredAvailable();
      } catch {
        return false;
      }
    },
    resolveSync(): VaultBackend {
      const vael = tryVaelBackend();
      if (vael !== undefined) return vael;
      return createFfiVaultBackend(getWinCredBackendSync());
    },
    async resolveAsync(): Promise<VaultBackend> {
      const vael = tryVaelBackend();
      if (vael !== undefined) return vael;
      return createFfiVaultBackend(await getWinCredBackendAsync());
    },
  };
}

function forcedResolver(forced: VaultRuntime): VaultResolver {
  return {
    isAvailable(): boolean {
      try {
        if (forced === "vael") return isVaelBackendAvailable();
        if (forced === "auto") return autoResolver().isAvailable();
        if (forced === "txiki") return false;
        return isWinCredAvailable();
      } catch {
        return false;
      }
    },
    resolveSync(): VaultBackend {
      if (forced === "vael") return createVaelBackend();
      if (forced === "txiki") return txikiSyncError();
      if (forced === "auto") return autoResolver().resolveSync();
      return createFfiVaultBackend(getWinCredBackendSync());
    },
    async resolveAsync(): Promise<VaultBackend> {
      if (forced === "vael") return createVaelBackend();
      if (forced === "auto") return autoResolver().resolveAsync();
      return createFfiVaultBackend(await getWinCredBackendAsync());
    },
  };
}

/**
 * Creates the vault API bound to a forced runtime backend.
 *
 * @internal
 */
export function createVaultApi(forced: VaultRuntime = "auto"): VaultApi {
  return createVaultApiFromResolver(forcedResolver(forced));
}

const api: VaultApi = createVaultApiFromResolver(autoResolver());

/** Returns whether a vault backend is available in the current runtime. */
export const isAvailable: typeof api.isAvailable = api.isAvailable;
export const getSecret: typeof api.getSecret = api.getSecret;
export const getSecretSync: typeof api.getSecretSync = api.getSecretSync;
export const getSecretString: typeof api.getSecretString = api.getSecretString;
export const getSecretStringSync: typeof api.getSecretStringSync = api.getSecretStringSync;
export const saveSecret: typeof api.saveSecret = api.saveSecret;
export const saveSecretSync: typeof api.saveSecretSync = api.saveSecretSync;
export const removeSecret: typeof api.removeSecret = api.removeSecret;
export const removeSecretSync: typeof api.removeSecretSync = api.removeSecretSync;
export const listSecrets: typeof api.listSecrets = api.listSecrets;
export const listSecretsSync: typeof api.listSecretsSync = api.listSecretsSync;
export const listAccounts: typeof api.listAccounts = api.listAccounts;
export const listAccountsSync: typeof api.listAccountsSync = api.listAccountsSync;
export type { CredEntry, CredPersistence, CredSecret, CredTarget, SaveSecretOptions } from "./types.ts";
export type { SecretRecord } from "./types.ts";
