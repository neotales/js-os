/**
 * Vault pre-bound to the Node.js FFI backend.
 *
 * Imports only the pure vault core and the Node.js backend; no other
 * runtime's FFI glue is loaded. The backend is resolved lazily on first
 * use and cached (bind-once).
 *
 * @module @neotales/linux-libsecret/node
 */

import { backend } from "./ffi_node.ts";
import type { LibsecretBindings } from "./types.ts";
import type { VaultApi, VaultResolver } from "./vault_core.ts";
import { createFfiVaultBackend, createVaultApiFromResolver } from "./vault_core.ts";

function probeAvailable(b: LibsecretBindings): boolean {
  try { b.secretSchemaNew("org.freedesktop.Secret.Generic", 0, "service", 0, "account", 0, null); return true; } catch { return false; }
}

const resolver: VaultResolver = {
  isAvailable: (): boolean => probeAvailable(backend),
  resolveSync: () => createFfiVaultBackend(backend),
  resolveAsync: async () => createFfiVaultBackend(backend),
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
export { LibsecretError } from "./errors.ts";
export type { LibsecretEntry, LibsecretOptions } from "./types.ts";
