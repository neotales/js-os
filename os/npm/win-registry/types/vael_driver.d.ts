/**
 * Vael native driver adapter for the Windows Registry.
 *
 * Resolves the guarded `vael:win32/registry` module once via
 * `Vael.getBuiltInModule` (never a static `vael:*` import) and adapts its
 * object-key API to the bigint-handle `RegistryBackend` contract.
 * Capability denial is final (H-9): no `process.getBuiltinModule` or
 * host FFI fallback is ever consulted.
 *
 * @module @neotales/win-registry/vael
 * @internal
 */
import type { RegistryBackend } from "./types.js";
/** Reports whether the Vael capability accessor is present in this host. */
export declare function hasVaelAccessor(): boolean;
/** Returns the Vael-backed registry driver, resolving the module once. */
export declare function createVaelRegistryDriver(): RegistryBackend;
/** Reports whether the guarded Vael registry module is present and available. */
export declare function isVaelRegistryAvailable(): boolean;
