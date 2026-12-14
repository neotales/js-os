/**
 * Native Windows Credential Manager types and helpers. Internal: not a public
 * entrypoint.
 *
 * @module
 * @internal
 */
/** Windows Credential Manager credential types. */
export const CredType = {
    /** Generic application credential. */
    GENERIC: 1,
    /** Domain password credential. */
    DOMAIN_PASSWORD: 2,
    /** Domain certificate credential. */
    DOMAIN_CERTIFICATE: 3,
    /** Domain credential visible to the user. */
    DOMAIN_VISIBLE_PASSWORD: 4,
    /** Generic certificate credential. */
    GENERIC_CERTIFICATE: 5,
    /** Extended domain credential. */
    DOMAIN_EXTENDED: 6,
    /** Highest defined standard credential type. */
    MAXIMUM: 7,
    /** Reserved range beginning after standard types. */
    MAXIMUM_EX: 1007,
};
/** Credential persistence scopes. */
export const CredPersist = {
    /** Retain the credential for the current logon session only. */
    SESSION: 1,
    /** Retain the credential on the local computer. */
    LOCAL_MACHINE: 2,
    /** Retain the credential for the user across domain computers. */
    ENTERPRISE: 3,
};
/** Flags accepted by Credential Manager writes. */
export const CredWriteFlags = {
    /** Write all supplied fields. */
    NONE: 0,
    /** Preserve the existing credential blob. */
    PRESERVE_CREDENTIAL_BLOB: 1,
};
/** Flags accepted by Credential Manager enumeration. */
export const CredEnumerateFlags = {
    /** Interpret the filter as a target-name pattern. */
    NONE: 0,
    /** Enumerate every credential, ignoring the filter. */
    ALL_CREDENTIALS: 1,
};
/** Whether the current runtime is Windows. */
function vaelPlatformIsWindows() {
    const vael = globalThis.Vael;
    if (typeof vael?.getBuiltInModule !== "function")
        return false;
    try {
        const os = vael.getBuiltInModule("vael:os");
        return os?.platform === "windows";
    }
    catch {
        return false;
    }
}
export const WINDOWS = (typeof globalThis.Deno !== "undefined" && Deno.build.os === "windows") ||
    (typeof globalThis.process !== "undefined" && process.platform === "win32") ||
    vaelPlatformIsWindows() ||
    globalThis
        .navigator?.userAgentData?.platform === "Windows";
/**
 * Encodes a string as a null-terminated UTF-16LE buffer.
 * @param value String to encode.
 * @returns Null-terminated UTF-16LE bytes.
 * @example
 * ```ts
 * import { stringToWide } from "./types.ts";
 *
 * const buffer = stringToWide("credential");
 * ```
 */
export function stringToWide(value) {
    const buffer = new Uint8Array((value.length + 1) * 2);
    for (let index = 0; index < value.length; index++) {
        const code = value.charCodeAt(index);
        buffer[index * 2] = code & 0xff;
        buffer[index * 2 + 1] = code >> 8;
    }
    return buffer;
}
/**
 * Decodes UTF-16LE bytes through their first null terminator.
 * @param buffer UTF-16LE bytes.
 * @param byteLength Optional number of bytes to inspect.
 * @returns Decoded string.
 * @example
 * ```ts
 * import { stringToWide, wideToString } from "./types.ts";
 *
 * console.log(wideToString(stringToWide("credential")));
 * ```
 */
const wideDecoder = new TextDecoder("utf-16le");
export function wideToString(buffer, byteLength = buffer.length) {
    let end = byteLength;
    for (let index = 0; index < byteLength - 1; index += 2) {
        if (buffer[index] === 0 && buffer[index + 1] === 0) {
            end = index;
            break;
        }
    }
    return wideDecoder.decode(buffer.subarray(0, end));
}
