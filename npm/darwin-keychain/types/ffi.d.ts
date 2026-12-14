/**
 * Native macOS Keychain API. Internal: not a public entrypoint.
 *
 * @module
 * @internal
 */
import type { DarwinKeychainBackend, GenericPassword, KeychainHandle, SecretRecord } from "./types.js";
import { KeychainError } from "./errors.js";
export { KeychainError } from "./errors.js";
interface DarwinKeychainApi {
    getSecretBytes(service: string, account: string): Uint8Array | null;
    saveSecretBytes(service: string, account: string, secret: Uint8Array): void;
    removeSecret(service: string, account: string): boolean;
    listSecrets(service?: string): SecretRecord[];
}
type KeychainApi = {
    SecKeychainFindGenericPassword(service: string, account: string): GenericPassword | null;
    SecKeychainAddGenericPassword(service: string, account: string, secret: Uint8Array): KeychainHandle;
    SecKeychainItemModifyAttributesAndData(item: KeychainHandle, secret: Uint8Array): void;
    SecKeychainItemDelete(item: KeychainHandle): void;
    SecKeychainSearchCreateFromAttributes(service: string): KeychainHandle;
    SecKeychainSearchCopyNext(search: KeychainHandle): KeychainHandle | null;
    SecKeychainItemCopyAttributesAndData(item: KeychainHandle, service: string): SecretRecord | null;
    CFRelease(handle: KeychainHandle): void;
};
/**
 * Security.framework-style operations using opaque handles.
 *
 * Backend selection is lazy (first call); under Deno the native handle API is
 * used, elsewhere a portable adapter over the byte backend.
 */
export declare const Keychain: KeychainApi;
/**
 * Loads (once) and returns the synchronous macOS Keychain backend.
 *
 * @throws {KeychainError} When no synchronous backend is available (including
 *   txiki.js, which is async-only, and VaelJS, where the vault uses the
 *   guarded `vael:darwin/keychain` module instead).
 * @internal
 */
export declare function getDarwinBackendSync(): DarwinKeychainBackend;
/**
 * Loads (once) and returns the macOS Keychain backend, importing the txiki.js
 * backend dynamically under txiki.js.
 *
 * @internal
 */
export declare function getDarwinBackendAsync(): Promise<DarwinKeychainBackend>;
/**
 * Reports whether the native Keychain backend loaded successfully.
 *
 * Probing is lazy: it loads the backend once and performs one read-only
 * lookup of a probe item, so missing FFI permission reports `false`.
 */
export declare function isDarwinKeychainAvailable(): boolean;
/**
 * Returns the reason the Keychain backend could not load.
 *
 * @returns An error carrying the load or platform reason.
 */
export declare function darwinKeychainUnavailableError(): KeychainError;
/**
 * Byte-oriented native generic-password operations.
 */
export declare const DarwinKeychain: DarwinKeychainApi;
export { DARWIN, type DarwinKeychainBackend, type GenericPassword, KeychainHandle, type KeychainRuntime, type SecretRecord, } from "./types.js";
