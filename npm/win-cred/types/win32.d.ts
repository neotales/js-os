/**
 * Win32 error policy and shared helpers for the Credential Manager backends.
 *
 * A missing credential is `ERROR_NOT_FOUND`. Every other failure is a real
 * error and must not be reported as a missing secret.
 *
 * @module
 * @internal
 */
import { WinCredError } from "./errors.js";
/** `ERROR_NOT_FOUND`, returned when a target name does not exist. */
export declare const WIN_CRED_ERROR_NOT_FOUND = 1168;
/** `ERROR_ACCESS_DENIED`. */
export declare const WIN_CRED_ERROR_ACCESS_DENIED = 5;
/**
 * Builds the coded error used for a failed native call.
 *
 * The target name and credential data are deliberately absent from the
 * message.
 *
 * @param operation The native function name.
 * @param code The Win32 error code from `GetLastError`.
 * @returns An error naming the operation and code, with `.code` aligned to
 *   `vael:win32/cred` (`VAEL_WIN32_ACCESS_DENIED` for 5, otherwise
 *   `VAEL_WIN32_SYSTEM`; 1168 maps to `VAEL_WIN32_NOT_FOUND`).
 */
export declare function win32Failure(operation: string, code: number): WinCredError;
/**
 * Observably touches buffer owners after a native call has returned, so the
 * buffers backing FFI pointers stay alive across the call on optimizing
 * engines (a bare `void owners` can be dead-code-eliminated).
 *
 * Reads each `Uint8Array` owner's length and its first and last byte into a
 * local accumulator. No module-level reference is created, so nothing (least
 * of all a secret buffer) survives the call.
 *
 * @param owners Buffers whose storage the native call read.
 *
 * @internal
 */
export declare function retainAlive(owners: readonly unknown[]): void;
/**
 * Converts UTF-16 code units to a string in bounded chunks.
 *
 * Spreading a whole array into `String.fromCharCode` throws `RangeError`
 * past ~64k units; chunking keeps long credential fields safe.
 *
 * @param units UTF-16 code units.
 * @returns The decoded string.
 *
 * @internal
 */
export declare function codeUnitsToString(units: readonly number[]): string;
