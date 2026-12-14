# @neotales/darwin-keychain

## Overview

`@neotales/darwin-keychain` provides simple macOS keychain access for generic passwords backed by `Security.framework` FFI.

![logo](./logo.png)

[![JSR](https://jsr.io/badges/@neotales/darwin-keychain)](https://jsr.io/@neotales/darwin-keychain)
[![npm version](https://badge.fury.io/js/@neotales%2Fdarwin-keychain.svg)](https://badge.fury.io/js/@neotales%2Fdarwin-keychain)

## Documentation

Documentation is available on [jsr.io](https://jsr.io/@neotales/darwin-keychain/doc).

A list of other modules can be found at [github.com/neotales/js-os](https://github.com/neotales/js-os).

## Installation

```sh
deno add jsr:@neotales/darwin-keychain
npx jsr add @neotales/darwin-keychain
npm install @neotales/darwin-keychain
```

## Usage

```typescript
import {
  getSecret,
  getSecretString,
  isAvailable,
  listSecrets,
  removeSecret,
  saveSecret,
} from "@neotales/darwin-keychain";

if (!isAvailable())
  throw new Error("Keychain FFI is unavailable");

await saveSecret("my-service", "token", "my-secret");
await saveSecret("my-service", "bytes", new Uint8Array([0, 255, 1]));

console.log(await getSecretString("my-service", "token"));
console.log(await getSecret("my-service", "bytes"));
// listSecrets returns metadata only (no secret bytes):
console.log((await listSecrets("my-service")).map(({ account }) => account));

await removeSecret("my-service", "token");
await removeSecret("my-service", "bytes");
```

Services and accounts must be non-empty and must not contain NUL characters. The root API is async-first (matching `vael:darwin/keychain`) with `*Sync` counterparts for every operation. It stores generic-password entries in the default macOS keychain; `getSecret()` returns opaque bytes while `listSecrets()` returns metadata only. Runtime-specific entrypoints (`./vael`, `./bun`, `./deno`, `./node`, `./txiki`) bind one backend explicitly.

## Native API

```typescript
// Internal module (not a public entrypoint): the public surface is the root API and the `./vael`/`./bun`/`./deno`/`./node`/`./txiki` subpaths.

if (!isDarwinKeychainAvailable())
  throw new Error("Keychain FFI is unavailable");

const item = Keychain.SecKeychainAddGenericPassword(
  "my-service",
  "native-token",
  new TextEncoder().encode("secret"),
);
try {
  Keychain.SecKeychainItemModifyAttributesAndData(item, new TextEncoder().encode("updated"));
  const found = Keychain.SecKeychainFindGenericPassword("my-service", "native-token");
  console.log(found?.secret);
  if (found)
    Keychain.CFRelease(found.item);
  Keychain.SecKeychainItemDelete(item);
} finally {
  Keychain.CFRelease(item);
}
```

`Keychain` also exposes `SecKeychainSearchCreateFromAttributes`, `SecKeychainSearchCopyNext`, and `SecKeychainItemCopyAttributesAndData` for native enumeration. Returned `KeychainHandle` instances are runtime-specific opaque references; release every item and search handle with `Keychain.CFRelease()`.

## Exports

| Export                                                                                     | Subpath                         | Description                                         |
| ------------------------------------------------------------------------------------------ | ------------------------------- | --------------------------------------------------- |
| `getSecret`, `getSecretString`, `saveSecret`, `removeSecret`, `listSecrets`, `isAvailable` | `@neotales/darwin-keychain`     | Uniform secret-store facade.                        |
| `DarwinKeychain`, `Keychain`, `isDarwinKeychainAvailable`, `KeychainHandle`                | (internal) | Native generic-password and Security.framework API. |
| `SecretRecord`                                                                             | `@neotales/darwin-keychain`     | Keychain list record type.                          |

## Runtime support

The module README table is the support claim. The module can be imported on another
platform, but `isAvailable()` is `false` and every root operation throws the
documented unavailable error. That is a fail-closed failure, not support.

| Runtime | Supported | Generated from the TypeScript |
| --- | --- | --- |
| Deno | ✅ | source; macOS only, requires `--allow-ffi` |
| Node.js | ✅ | published npm ESM twin (Node >= 26, macOS only, needs `node:ffi`) |
| Bun | ✅ | source; macOS only |
| Ende | ❌ | source; no Security.framework FFI backend |
| QuickJS-ng | ❌ | one ESM bundle; no Security.framework FFI backend |
| workerd | ❌ | one ESM bundle; no Security.framework FFI backend |
| txiki.js | ✅ | one ESM bundle, run with `tjs run`; macOS only, uses `tjs:ffi` |
| browsers | ❌ | one ESM bundle; no Security.framework FFI backend |
| JerryScript | ❌ | no native FFI; the test build specializes the real `ffi.ts` by removing its top-level-await backend region, and the default backend throws unavailable |

The internal txiki module opens Security.framework and
CoreFoundation eagerly and exposes `open`, `isOpened`, and `close`. Its binding
table is covered by mock tests on every lane, including search/attribute error
propagation and typed-array owner retention through the native search call. Native keychain calls require a
macOS host; the imported scenarios never read or write a real keychain item.

## Runtime subpaths

Each runtime has a truly decoupled subpath that imports only the pure shared core plus that runtime's own backend — no other runtime's FFI glue is parsed or loaded:

- `@neotales/darwin-keychain/vael` — guarded `vael:darwin/keychain` native module
- `@neotales/darwin-keychain/bun` — Security.framework via `bun:ffi`
- `@neotales/darwin-keychain/deno` — Security.framework via `Deno.dlopen`
- `@neotales/darwin-keychain/node` — Security.framework via `node:ffi`
- `@neotales/darwin-keychain/txiki` — txiki.js `tjs:ffi`, loaded lazily inside the async API (zero top-level await); the `*Sync` methods throw `VAEL_UNSUPPORTED_RUNTIME`

The root import (`@neotales/darwin-keychain`) uses bind-once dispatch: the active backend is resolved lazily on first use and cached, so repeated calls never re-run runtime detection. On npm, conditional `exports` route the `vael`/`bun`/`deno`/`node` conditions to the matching subpath before falling back to the universal entrypoint; JSR has flat exports only, so the universal bind-once entrypoint serves every JSR consumer.

## License

[MIT License](./LICENSE.md)
