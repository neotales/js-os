/**
 * Windows Credential Manager secret storage.
 *
 * Async-first API matching `vael:win32/cred`, with `*Sync` counterparts.
 * Targets use the `"{service}/{account}"` naming convention.
 * `listSecrets` returns metadata only — secret bytes are never exposed.
 *
 * @example Usage
 * ```ts
 * import { getSecretString, saveSecret } from "@neotales/win-cred";
 *
 * await saveSecret("myapp", "token", "secret");
 * console.log(await getSecretString("myapp", "token"));
 * ```
 *
 * @module
 */

export {
  getSecret,
  getSecretString,
  getSecretStringSync,
  getSecretSync,
  isAvailable,
  listAccounts,
  listAccountsSync,
  listSecrets,
  listSecretsSync,
  MAX_CREDENTIAL_BLOB_BYTES,
  parseCredTargetName,
  removeSecret,
  removeSecretSync,
  saveSecret,
  saveSecretSync,
  targetNameFor,
  WinCredError,
  type CredEntry,
  type CredPersistence,
  type CredSecret,
  type CredTarget,
  type SaveSecretOptions,
} from "./vault.ts";
