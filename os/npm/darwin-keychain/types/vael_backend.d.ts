/**
 * Vael native backend adapter for `@neotales/darwin-keychain`.
 *
 * Resolves the guarded `vael:darwin/keychain` module once via
 * `Vael.getBuiltInModule` (never a static `vael:*` import) and binds it to
 * the pure vault backend contract from `vault_core.ts`. Capability denial
 * is final (H-9): when the accessor exists but returns `undefined`, no
 * `process.getBuiltinModule` fallback is ever consulted.
 *
 * @module @neotales/darwin-keychain/vael
 * @internal
 */
import type { VaultBackend } from "./vault_core.js";
/** Reports whether the Vael capability accessor is present in this host. */
export declare function hasVaelAccessor(): boolean;
/** Returns the Vael-backed vault backend, resolving the module once. */
export declare function createVaelBackend(): VaultBackend;
/**
 * Returns the Vael-backed vault backend when the accessor is present,
 * otherwise `undefined` (the caller may select an FFI backend instead).
 */
export declare function tryVaelBackend(): VaultBackend | undefined;
/** Reports whether the guarded Vael module is present and available. */
export declare function isVaelBackendAvailable(): boolean;
