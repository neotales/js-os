/**
 * Allocation-free little-endian binary conversion helpers shared by the FFI
 * backends.
 *
 * Values are composed directly from `Uint8Array` bytes with bitwise
 * operations instead of constructing `DataView` instances, so reading and
 * writing scalars never allocates.
 *
 * @module
 * @internal
 */
/**
 * Reads a little-endian unsigned 32-bit integer from a buffer.
 *
 * @param buf The buffer to read from.
 * @param offset The byte offset to read at.
 * @returns The decoded unsigned 32-bit integer.
 */
export declare function readU32(buf: Uint8Array, offset?: number): number;
/**
 * Writes a little-endian unsigned 32-bit integer into a buffer.
 *
 * @param buf The buffer to write to.
 * @param value The value to write.
 * @param offset The byte offset to write at.
 */
export declare function writeU32(buf: Uint8Array, value: number, offset?: number): void;
/**
 * Reads a little-endian unsigned 64-bit integer from a buffer.
 *
 * @param buf The buffer to read from.
 * @param offset The byte offset to read at.
 * @returns The decoded unsigned 64-bit integer.
 */
export declare function readU64(buf: Uint8Array, offset?: number): bigint;
/** Writes a little-endian unsigned 64-bit integer into a buffer. */
export declare function writeU64(buf: Uint8Array, value: bigint, offset?: number): void;
/**
 * Reads a `REG_DWORD` payload as an unsigned 32-bit number.
 *
 * @param data Raw value bytes.
 * @param bigEndian Whether the payload is `REG_DWORD_BIG_ENDIAN`.
 * @returns The unsigned value in `0..0xFFFFFFFF`.
 * @throws {RangeError} When fewer than four bytes are present.
 */
export declare function dwordFromBytes(data: Uint8Array, bigEndian?: boolean): number;
/**
 * Reads a `REG_QWORD` payload as an unsigned 64-bit bigint.
 *
 * @param data Raw value bytes.
 * @returns The unsigned value in `0n..0xFFFFFFFFFFFFFFFFn`.
 * @throws {RangeError} When fewer than eight bytes are present.
 */
export declare function qwordFromBytes(data: Uint8Array): bigint;
/** Windows FILETIME epoch (1601-01-01) offset from the Unix epoch, in milliseconds. */
export declare const FILETIME_UNIX_EPOCH_MS = 11644473600000;
/**
 * Converts a Windows FILETIME tick count to Unix epoch milliseconds.
 *
 * @param ticks FILETIME 100-ns intervals since 1601-01-01.
 * @returns Unix epoch milliseconds, or `null` for a zero timestamp.
 */
export declare function fileTimeToUnixMs(ticks: number | bigint): number | null;
