/**
 * Linux libsecret helpers for generic secret records.
 *
 * Async-first API matching `vael:linux/libsecret`, with `*Sync` counterparts.
 * `listSecrets` returns metadata only — secret bytes are never read during
 * listing.
 *
 * @example Usage
 * ```ts
 * import { getSecretString, isAvailable, saveSecret } from "@neotales/linux-libsecret";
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
  LibsecretError,
  listAccounts,
  listAccountsSync,
  listSecrets,
  listSecretsSync,
  removeSecret,
  removeSecretSync,
  saveSecret,
  saveSecretSync,
  type LibsecretEntry,
  type LibsecretOptions,
} from "./vault.ts";
