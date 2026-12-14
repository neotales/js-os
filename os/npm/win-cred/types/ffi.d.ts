/**
 * Native Windows Credential Manager API. Internal: not a public entrypoint.
 *
 * @module
 * @internal
 */
import type { WinCredentials } from "./types.js";
import { WinCredError } from "./errors.js";
export { WinCredError } from "./errors.js";
declare let WinCred: WinCredentials;
/**
 * Loads (once) and returns the synchronous Credential Manager backend.
 *
 * @throws {WinCredError} When no synchronous backend is available. Under
 *   VaelJS the vault uses the guarded `vael:win32/cred` module instead and
 *   `process.getBuiltinModule` is never consulted.
 * @internal
 */
export declare function getWinCredBackendSync(): WinCredentials;
/**
 * Loads (once) and returns the Credential Manager backend, importing the
 * txiki.js backend dynamically under txiki.js.
 *
 * @internal
 */
export declare function getWinCredBackendAsync(): Promise<WinCredentials>;
/**
 * Reports whether the native backend loaded successfully.
 *
 * Probing is lazy (first call) and performs one read-only probe lookup.
 */
export declare function isWinCredAvailable(): boolean;
/**
 * Returns the reason a Credential Manager backend could not load.
 *
 * @returns An error carrying the load or platform reason.
 */
export declare function winCredUnavailableError(): WinCredError;
/** Raw Windows Credential Manager operations that throw when unavailable. */
export { WinCred };
export { type Credential, CredEnumerateFlags, CredPersist, CredType, CredWriteFlags, type RawCredential, type WinCredentials as CredentialBackend, } from "./types.js";
