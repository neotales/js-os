# Changelog

All notable changes to the `@neotales/*` js-os packages are recorded here.
Versions follow SemVer; everything below is pre-1.0, so breaking changes may
land in minor/patch releases.

## Unreleased (pre-1.0 security / parity alignment)

Security, memory-safety, zero-TLA portability, and `vael:*` parity fixes
across `darwin-keychain`, `is-elevated`, `linux-libsecret`, `win-cred`, and
`win-registry`. Matching `vael:*` types live in each package's `types.ts`.

### Breaking changes (exact old -> new)

#### All keyring packages (`darwin-keychain`, `linux-libsecret`, `win-cred`)

- `getSecret(service, account)` -> `getSecret(service, account)` is now
  **async** (`Promise<...>`); use `getSecretSync(…)` for the old synchronous
  behavior. Same flip for `getSecretString`, `saveSecret`, `removeSecret`,
  and `listSecrets` (all gain `*Sync` twins).
- `listSecrets(service): SecretRecord[]` (records contained plaintext
  `secret: Uint8Array`) -> `listSecrets(service?): Promise<readonly T[]>` /
  `listSecretsSync(…)` returning **metadata-only** entries
  (`KeychainItem` / `LibsecretEntry` / `CredEntry`); there is no `secret`
  property. `SecretRecord` remains exported (deprecated) for the internal
  FFI layer only.
- New: `listAccounts(service)` / `listAccountsSync(service)` on all three
  packages; new `isAvailable()` semantics unchanged (now lazy, never loads
  at import time).
- New purpose-built error classes with enumerable `.code`:
  `KeychainError` (`VAEL_DARWIN_*`), `LibsecretError` (`VAEL_LINUX_*`),
  `WinCredError` (`VAEL_WIN32_*`). NUL bytes in identifiers now throw
  `TypeError` (previously silently truncated or uncoded); non-string
  identifiers throw `TypeError`; secrets over the platform cap throw
  `RangeError` with a `VAEL_*_LIMIT_EXCEEDED` code.
- Removed public subpath exports `./ffi`, `./ffi-deno`, `./ffi-bun`,
  `./ffi-node`, `./ffi-txiki`. Replacements: root `.` (auto backend) and
  runtime-bound `./vael`, `./bun`, `./deno`, `./node`, `./txiki`. The old
  `ffi*.ts` files remain internal modules.
- Zero top-level await everywhere: importing any package on any runtime
  (browser, workerd, QuickJS, VaelJS native) no longer loads FFI or stalls.
  Under VaelJS the guarded `vael:*` native module is the first-choice
  backend; an explicit Vael capability denial is never bypassed via
  `process.getBuiltinModule`.

#### `darwin-keychain` (specifics)

- `getSecret(…): Uint8Array | null` unchanged in shape (now async);
  `saveSecret(service, account, secret, options?)` gains optional
  `KeychainOptions` (`label`, `comment`, `accessGroup`; forwarded to the
  Vael backend, accepted-but-ignored metadata on FFI backends).
- `getSecretString` now uses fatal UTF-8 decoding and throws
  `VAEL_DARWIN_INVALID_FORMAT` on invalid payloads (previously lossy).

#### `linux-libsecret` (specifics)

- `saveSecret(service, account, secret)` ->
  `saveSecret(service, account, secret, options?)` with
  `LibsecretOptions` (`label`, `collection`; defaults `"default"` collection
  and `"{service}/{account}"` label as before).
- Secret payloads over 1 MiB throw `RangeError`
  (`VAEL_LINUX_LIMIT_EXCEEDED`) before any native call.

#### `win-cred` (specifics)

- Target naming: `neotales:win-cred:v1:<base64url(service)>:<base64url(account)>`
  -> `"{service}/{account}"` (matching `vael:win32/cred`). Credentials
  written under the old prefix are not read/listed by the new API; re-save
  them once under the new names.
- `getSecret(service, account): Uint8Array | null` ->
  `getSecret(target | service, account?): Promise<CredSecret | null>`
  where `CredSecret` is metadata (`targetName`, `service`, `account`,
  `userName`, `comment`, `persistence`, `lastWrittenUnixMs`) plus `secret`.
- `saveSecret(service, account, secret)` ->
  `saveSecret(options: SaveSecretOptions, secret)` or the retained 3-arg
  `(service, account, secret, options?)` overload. `SaveSecretOptions`
  adds `userName` (default: account), `comment`, and
  `persistence: "session" | "local-machine" | "enterprise"`
  (default `"local-machine"`, as before).
- `removeSecret(service, account)` -> `removeSecret(target | service, account?)`.
- Secrets over 2,560 bytes throw `RangeError`
  (`VAEL_WIN32_LIMIT_EXCEEDED`) before any native call.
- Exported helpers added: `targetNameFor`, `parseCredTargetName`,
  `MAX_CREDENTIAL_BLOB_BYTES`.
- `CredType` / `CredPersist` / `CredWriteFlags` / `CredEnumerateFlags`
  changed from TypeScript `enum`s to `const` objects with union types
  (erasable-TS requirement for VaelJS strip-only mode). Value access
  (`CredType.GENERIC`) is unchanged; `Credential.type`/`persist` are now
  plain `number`.

#### `win-registry` (specifics)

- New async-first top-level helpers matching `vael:win32/registry`:
  `getValue`/`getValueSync`, `setValue`/`setValueSync`, `deleteValue`,
  `deleteKey`, `deleteTree` (+`Sync`), `listKeys`, `listValues`, `statKey`,
  `openKey`, `createKey` (+`Sync`), `isAvailable`, and `parseRegistryPath`
  (now returns `{ hkey, subKey, root, subkey }`).
- `RegistryKey.getValue(name)` previously threw when the value was missing;
  it now returns `null` (typed getters such as `getString` still throw
  `VAEL_WIN32_NOT_FOUND`).
- `getInt32` returned signed negatives for high-bit DWORDs; it now returns
  the unsigned value (`>>> 0`, length-checked). `getInt64`/`setInt64` used
  signed `BigInt64`; they are now unsigned (`getBigUint64` semantics).
  `getUint32`/`getUint64`/`setUint32`/`setUint64` added as explicit aliases;
  out-of-range writes throw `RangeError`.
- `deleteKey`/`deleteValue` previously returned `false` on
  `ERROR_ACCESS_DENIED` (and other failures); they now return `false` only
  for `ERROR_FILE_NOT_FOUND` and throw coded `RegistryError`
  (`VAEL_WIN32_ACCESS_DENIED` / `VAEL_WIN32_SYSTEM`) otherwise.
- `RegistryKey.close()` previously threw on unsupported platforms; it is now
  idempotent and never throws. New `readonly closed: boolean`.
  `[Symbol.dispose]()` retained.
- `stat()` gains `lastWrittenUnixMs` (Unix epoch ms, `null` when unknown);
  `lastWriteTime` (raw FILETIME ticks) is retained.
- Removed public subpath exports `./ffi-deno`, `./ffi-bun`, `./ffi-node`,
  `./ffi-txiki`; `./registry` and `./types` retained. Added `./vael`.
- Registry key/value names containing NUL now throw `TypeError`.
- `RegistryError` gains enumerable `.code` and `.status`;
  `RegistryError.fromStatus(operation, status)` added.

#### `is-elevated` (specifics)

- `isElevated(cache = true)` -> `isElevated(options?: boolean | { cache?: boolean })`
  with **caching off by default** (`{ cache: false }` default flip prevents
  stale results across `seteuid`/`setuid`; positional boolean still accepted).
- `isElevatedAvailable()` -> `isAvailable()` (old name kept as deprecated alias).
- New: `isElevatedAsync(options?)` (required on txiki.js Windows, where
  `tjs:ffi` is async-only), new `ElevationError` with `.code`
  (`VAEL_UNSUPPORTED_PLATFORM`, `VAEL_UNSUPPORTED_RUNTIME`,
  `VAEL_WIN32_SYSTEM`), and a `./vael` subpath bound to `vael:os/user`.
- Unix txiki.js no longer reports support when no UID source exists.

### Fixed (non-breaking)

- Critical Bun FFI use-after-free in `win-cred` (`CredFree` before copying
  the credential blob): blobs are now copied out of native memory before
  `CredFree` in every backend; vault layers wipe temporary secret buffers.
- GC use-after-free on unretained `Uint8Array` FFI buffers across all
  backends: buffers are bound and observably retained past each native call.
- `is-elevated` txiki backend passed the token-handle *buffer* instead of
  the 64-bit HANDLE to `GetTokenInformation`/`CloseHandle`; fixed.
- 32-bit `BOOL`/`gboolean` FFI returns declared `u8` (truncation) changed to
  `i32` in Node backends (`is-elevated`, `linux-libsecret`).
- `linux-libsecret`: NULL check on `secret_retrievable_get_attributes`
  (Deno/Node backends).
- `win-registry`: `query_value` no longer pins oversized buffers via
  `.subarray()` (exact copy returned).
- Wide-string decoding no longer spreads unbounded arrays into
  `String.fromCharCode` (stack-overflow safe chunking).
