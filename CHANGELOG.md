# Changelog

All notable changes to the `@neotales/*` js-os packages are recorded here.
Versions follow SemVer. Everything below is pre-1.0, so breaking changes may
land in minor/patch releases. See `RELEASE.md` for the release process and
`docs/benchmarks.md` for the measured runtime baseline.

## [0.1.0-alpha.1] - Unreleased

All five packages (`darwin-keychain`, `is-elevated`, `linux-libsecret`,
`win-cred`, `win-registry`) ship in lockstep at `0.1.0-alpha.1`. This release
is the first post-split family release and it is **not** drop-in compatible
with `0.0.0` / `0.1.0-alpha.0`. Read this guide before upgrading.

### Repository layout flattened

Source packages now live in `jsr/<pkg>/` and generated npm twins in
`npm/<pkg>/` at the repository root (previously nested under an `os/`
directory). Test-suite selectors are now bare package names
(`vjs test:bun -- is-elevated`); legacy area-prefixed selectors are still
accepted. Package names, versions, and public APIs are unchanged.

### Decoupled runtime subpaths, bind-once dispatch, and ClearScript retirement

All five packages now ship truly decoupled single-runtime subpaths
(`./vael`, `./bun`, `./deno`, `./node`, `./txiki`) that import only the pure
shared core (`vault_core.ts` / `registry_core.ts` / `core.ts`) plus their own
runtime's backend adapter — importing `@neotales/<pkg>/vael` (or any other
single-runtime subpath) no longer parses sibling runtimes' FFI glue through
the old multi-backend barrels. `is-elevated` and `win-registry` gain the
`./bun`, `./deno`, `./node`, and `./txiki` subpaths they were missing, and
`is-elevated/vael` now also exports `isElevatedAvailable()`.

The universal root entrypoint (`mod.ts`) keeps the exact same public API but
now uses bind-once dispatch: the active backend/evaluator is resolved lazily
on first use and cached, so repeated uncached calls (notably
`isElevated()`) do not re-run runtime-detection chains. `{ cache: true }`
remains the only opt-in verdict cache. On npm, the generated
`package.json` `exports["."]` is now a conditional object keyed
`vael` → `bun` → `deno` → `node` → `import` → `default`, routing each
runtime to its decoupled subpath and every other host to the universal
bind-once entrypoint; explicit subpaths are unchanged. A static
import-graph isolation gate (`vjs check:source-hygiene`) and expanded
`check:packages` conditional-exports verification guard this shape.

ClearScript support is retired (the `clearscript` test lane, host project,
and runtime-table rows are removed) in favor of VaelJS .NET support as the
.NET embedding path.

### Pre-1.0 Breaking Changes & Migration Guide

#### 1. Async-first API, with explicit `*Sync` twins

Every potentially-blocking secret operation on `darwin-keychain`,
`linux-libsecret`, and `win-cred` now returns a `Promise`. The old synchronous
behavior is available under a `*Sync` name.

| Before | After |
| --- | --- |
| `getSecret(service, account)` | `await getSecret(service, account)` or `getSecretSync(service, account)` |
| `getSecretString(service, account)` | `await getSecretString(...)` or `getSecretStringSync(...)` |
| `saveSecret(service, account, secret)` | `await saveSecret(...)` or `saveSecretSync(...)` |
| `removeSecret(service, account)` | `await removeSecret(...)` or `removeSecretSync(...)` |
| `listSecrets(service)` | `await listSecrets(...)` or `listSecretsSync(...)` |

`is-elevated` likewise gains `isElevatedAsync(options?)` for runtimes whose FFI
is async-only (notably txiki.js on Windows). Use `isElevatedSync`/the legacy
sync `isElevated` only where the host backend allows it.

#### 2. `listSecrets` is metadata-only

`listSecrets(service)` used to return `SecretRecord[]` whose entries carried a
plaintext `secret: Uint8Array`. It now returns metadata-only entries
(`KeychainItem`, `LibsecretEntry`, `CredEntry`) with **no `secret` property**.
Fetch a value explicitly with `getSecret`/`getSecretString` when you need it.
`SecretRecord` remains exported (deprecated) for the internal FFI layer only.

New: `listAccounts(service)` / `listAccountsSync(service)` on all three keyring
packages.

#### 3. `win-cred` target naming changed

Credential target names changed from
`neotales:win-cred:v1:<base64url(service)>:<base64url(account)>` to
`"{service}/{account}"` (matching `vael:win32/cred`). Credentials written
under the old prefix are **not** read or listed by the new API; re-save them
once under the new names.

- `getSecret(service, account)` -> `getSecret(target | service, account?)`
  returning `CredSecret | null` (metadata: `targetName`, `service`, `account`,
  `userName`, `comment`, `persistence`, `lastWrittenUnixMs`, plus `secret`).
- `saveSecret(service, account, secret)` -> `saveSecret(options, secret)` (or
  the retained 3-arg overload). `SaveSecretOptions` adds `userName` (defaults
  to the account), `comment`, and
  `persistence: "session" | "local-machine" | "enterprise"` (default
  `"local-machine"`).
- `removeSecret(service, account)` -> `removeSecret(target | service, account?)`.
- `service` must not contain `/` (it is the target-name separator); a
  `TypeError` with code `VAEL_WIN32_INVALID_TARGET` is thrown so
  `"{service}/{account}"` always round-trips. `account` may still contain `/`.
- Exported helpers: `targetNameFor`, `parseCredTargetName`,
  `MAX_CREDENTIAL_BLOB_BYTES`.
- `CredType` / `CredPersist` / `CredWriteFlags` / `CredEnumerateFlags` are now
  `const` objects with union types (erasable-TS requirement), not TS `enum`s.
  Value access (`CredType.GENERIC`) is unchanged; `Credential.type`/`persist`
  are now plain `number`.

#### 4. `win-registry` value semantics

- `RegistryKey.getValue(name)` returns `null` for a missing value instead of
  throwing. Typed getters (`getString`, …) still throw
  `VAEL_WIN32_NOT_FOUND`.
- `getInt32` now returns the **unsigned** DWORD (`>>> 0`, length-checked);
  `getInt64`/`setInt64` are now unsigned (`getBigUint64` semantics). Explicit
  `getUint32`/`getUint64`/`setUint32`/`setUint64` aliases were added.
  Out-of-range writes throw `RangeError`.
- `deleteKey`/`deleteValue` return `false` **only** for `ERROR_FILE_NOT_FOUND`.
  Other failures, including `ERROR_ACCESS_DENIED`, now throw a coded
  `RegistryError` (`VAEL_WIN32_ACCESS_DENIED` / `VAEL_WIN32_SYSTEM`) instead of
  silently returning `false`.
- `RegistryKey.close()` is idempotent and never throws on unsupported
  platforms; new `readonly closed: boolean`. `[Symbol.dispose]()` is retained.
- New async-first top-level helpers matching `vael:win32/registry`:
  `getValue`/`getValueSync`, `setValue`/`setValueSync`, `deleteValue`,
  `deleteKey`, `deleteTree` (+`Sync`), `listKeys`, `listValues`, `statKey`,
  `openKey`, `createKey` (+`Sync`), `isAvailable`, and `parseRegistryPath`
  (now returns `{ hkey, subKey, root, subkey }`).
- `stat()` gains `lastWrittenUnixMs`; `lastWriteTime` (raw FILETIME ticks) is
  retained. Registry key/value names containing NUL throw `TypeError`.

#### 5. `is-elevated` caching and availability

- `isElevated(cache = true)` -> `isElevated(options?: boolean | { cache?: boolean })`
  with **caching off by default** (`{ cache: false }`). The default flip
  prevents stale results across `seteuid`/`setuid`. The positional boolean is
  still accepted.
- `isElevatedAvailable()` -> `isAvailable()` (old name kept as a deprecated
  alias).
- New `isElevatedAsync(options?)`, and a new `ElevationError` with `.code`
  (`VAEL_UNSUPPORTED_PLATFORM`, `VAEL_UNSUPPORTED_RUNTIME`, `VAEL_WIN32_SYSTEM`).
- A new `./vael` subpath is bound to `vael:os/user`. Unix txiki.js no longer
  reports support when no UID source exists.

#### 6. Packaging, exports, and runtime behavior

- Removed public subpath exports `./ffi`, `./ffi-deno`, `./ffi-bun`,
  `./ffi-node`, `./ffi-txiki` (keyring packages) and `./ffi-*` (win-registry).
  Replacements: root `.` (auto backend) and runtime-bound `./vael`, `./bun`,
  `./deno`, `./node`, `./txiki`. The old `ffi*.ts` files remain internal.
- Zero top-level await everywhere: importing any package on any runtime
  (browser, workerd, QuickJS, VaelJS native) no longer loads FFI or stalls.
  Under VaelJS the guarded `vael:*` native module is the first-choice backend;
  an explicit Vael capability denial is never bypassed via
  `process.getBuiltinModule`. This is now enforced statically by
  `check:source-hygiene`, alongside checks for removed `@neotales/*/ffi` JSDoc
  imports and static `vael:` imports.
- Purpose-built error classes with enumerable `.code`: `KeychainError`
  (`VAEL_DARWIN_*`), `LibsecretError` (`VAEL_LINUX_*`), `WinCredError`
  (`VAEL_WIN32_*`), and `RegistryError` (`VAEL_WIN32_*`, plus `.status` and
  `RegistryError.fromStatus`). NUL bytes in identifiers now throw `TypeError`;
  secrets over the platform cap throw `RangeError` with a `VAEL_*_LIMIT_EXCEEDED`
  code (`linux-libsecret` > 1 MiB, `win-cred` > 2,560 bytes).
- `darwin-keychain`: `saveSecret(..., options?)` accepts `KeychainOptions`
  (`label`, `comment`, `accessGroup`); `getSecretString` uses fatal UTF-8
  decoding and throws `VAEL_DARWIN_INVALID_FORMAT` on invalid payloads.
- `linux-libsecret`: `saveSecret(..., options?)` accepts `LibsecretOptions`
  (`label`, `collection`; defaults unchanged).

### Security Fixes

- **C-1 — Bun FFI use-after-free in `win-cred`.** `CredFree` ran before the
  credential blob was copied out of native memory, so every Bun
  `getSecret`/`listSecrets` returned a view over freed Windows heap. Native
  bytes are now copied before `CredFree` in every backend, and vault layers
  wipe temporary secret buffers.
- **H-1 — GC use-after-free on unretained native pointers.** Temporary
  `Uint8Array` pointer owners across all FFI backends (including
  `win-registry`) are now retained observably across each native call
  (`retaining(...)` / `retainAlive(...)`), preventing collected/moved buffers
  during JIT-optimized calls. The helpers keep no module-level reference, so no
  buffer — least of all a plaintext secret copy — survives the call; the
  `linux-libsecret` store path also wipes its temporary password buffer in a
  `finally`.
- **H-5 — Broken Win32 token handle dereferencing in `is-elevated`
  (`ffi_txiki.ts`).** The token-handle *buffer* was passed to
  `GetTokenInformation`/`CloseHandle` instead of the dereferenced 64-bit
  `HANDLE`; it is now read out with `DataView.getBigUint64(0, true)` before use,
  and the handle is closed.

### Fixed (non-breaking)

- 32-bit `BOOL`/`gboolean` FFI returns declared `u8` (truncation) changed to
  `i32` in Node backends (`is-elevated`, `linux-libsecret`).
- `linux-libsecret`: NULL check on `secret_retrievable_get_attributes`
  (Deno/Node backends).
- `win-registry`: `query_value` no longer pins oversized buffers via
  `.subarray()` (exact copy returned).
- Wide-string decoding no longer spreads unbounded arrays into
  `String.fromCharCode` (stack-overflow safe chunking).
- The async-first lane (`test:async`) and the JSR typecheck (`test:types`) now
  run in `vjs check`, `check.yml`, and `release.yml`; `check:source-hygiene`
  guards the zero-TLA/static-`vael:`/removed-subpath invariants in all three.

### Benchmarks

Measured hot and cold-import numbers for all five packages across `vjs`,
`vjs-lite`, `bun`, `node`, and `deno` live in
[`docs/benchmarks.md`](./docs/benchmarks.md). Cold-import medians are flat
across packages, which is the observed zero-top-level-await contract.
Regenerate with `vjs bench:fast` or `vjs bench`.
