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
export function readU32(buf: Uint8Array, offset = 0): number {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>> 0
  );
}

/**
 * Writes a little-endian unsigned 32-bit integer into a buffer.
 *
 * @param buf The buffer to write to.
 * @param value The value to write.
 * @param offset The byte offset to write at.
 */
export function writeU32(buf: Uint8Array, value: number, offset = 0): void {
  buf[offset] = value & 0xff;
  buf[offset + 1] = (value >> 8) & 0xff;
  buf[offset + 2] = (value >> 16) & 0xff;
  buf[offset + 3] = (value >> 24) & 0xff;
}

/**
 * Reads a little-endian unsigned 64-bit integer from a buffer.
 *
 * @param buf The buffer to read from.
 * @param offset The byte offset to read at.
 * @returns The decoded unsigned 64-bit integer.
 */
export function readU64(buf: Uint8Array, offset = 0): bigint {
  const lo = BigInt(readU32(buf, offset));
  const hi = BigInt(readU32(buf, offset + 4));
  return (hi << 32n) | lo;
}

/** Writes a little-endian unsigned 64-bit integer into a buffer. */
export function writeU64(buf: Uint8Array, value: bigint, offset = 0): void {
  writeU32(buf, Number(value & 0xffffffffn), offset);
  writeU32(buf, Number((value >> 32n) & 0xffffffffn), offset + 4);
}

/**
 * Reads a `REG_DWORD` payload as an unsigned 32-bit number.
 *
 * @param data Raw value bytes.
 * @param bigEndian Whether the payload is `REG_DWORD_BIG_ENDIAN`.
 * @returns The unsigned value in `0..0xFFFFFFFF`.
 * @throws {RangeError} When fewer than four bytes are present.
 */
export function dwordFromBytes(data: Uint8Array, bigEndian = false): number {
  if (data.length < 4) {
    throw new RangeError(`REG_DWORD value must be at least 4 bytes, got ${data.length}`);
  }
  if (bigEndian) {
    return ((data[0] << 24) | (data[1] << 16) | (data[2] << 8) | data[3]) >>> 0;
  }
  return readU32(data, 0);
}

/**
 * Reads a `REG_QWORD` payload as an unsigned 64-bit bigint.
 *
 * @param data Raw value bytes.
 * @returns The unsigned value in `0n..0xFFFFFFFFFFFFFFFFn`.
 * @throws {RangeError} When fewer than eight bytes are present.
 */
export function qwordFromBytes(data: Uint8Array): bigint {
  if (data.length < 8) {
    throw new RangeError(`REG_QWORD value must be at least 8 bytes, got ${data.length}`);
  }
  return readU64(data, 0);
}

/** Windows FILETIME epoch (1601-01-01) offset from the Unix epoch, in milliseconds. */
export const FILETIME_UNIX_EPOCH_MS = 11644473600000;

/**
 * Converts a Windows FILETIME tick count to Unix epoch milliseconds.
 *
 * @param ticks FILETIME 100-ns intervals since 1601-01-01.
 * @returns Unix epoch milliseconds, or `null` for a zero timestamp.
 */
export function fileTimeToUnixMs(ticks: number | bigint): number | null {
  const value = typeof ticks === "bigint" ? ticks : BigInt(Math.trunc(ticks));
  if (value === 0n) return null;
  const ms = Number(value / 10000n) - FILETIME_UNIX_EPOCH_MS;
  return Number.isFinite(ms) ? ms : null;
}
