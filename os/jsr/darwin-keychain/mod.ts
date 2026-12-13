/**
 * macOS keychain helpers for generic passwords.
 *
 * Async-first API matching `vael:darwin/keychain`, with `*Sync` counterparts.
 * `listSecrets` returns metadata only — secret bytes are never exposed.
 *
 * @example Usage
 * ```ts
 * import { getSecretString, isAvailable, saveSecret } from "@neotales/darwin-keychain";
 *
 * if (isAvailable()) {
 *   await saveSecret("my-service", "my-account", "my-secret");
 *   console.log(await getSecretString("my-service", "my-account"));
 * }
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
  KeychainError,
  listAccounts,
  listAccountsSync,
  listSecrets,
  listSecretsSync,
  removeSecret,
  removeSecretSync,
  saveSecret,
  saveSecretSync,
  type KeychainItem,
  type KeychainOptions,
} from "./vault.ts";
