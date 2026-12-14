/**
 * Native Windows Credential Manager types and helpers. Internal: not a public
 * entrypoint.
 *
 * @module
 * @internal
 */
/** Windows Credential Manager credential types. */
export declare const CredType: {
    /** Generic application credential. */
    readonly GENERIC: 1;
    /** Domain password credential. */
    readonly DOMAIN_PASSWORD: 2;
    /** Domain certificate credential. */
    readonly DOMAIN_CERTIFICATE: 3;
    /** Domain credential visible to the user. */
    readonly DOMAIN_VISIBLE_PASSWORD: 4;
    /** Generic certificate credential. */
    readonly GENERIC_CERTIFICATE: 5;
    /** Extended domain credential. */
    readonly DOMAIN_EXTENDED: 6;
    /** Highest defined standard credential type. */
    readonly MAXIMUM: 7;
    /** Reserved range beginning after standard types. */
    readonly MAXIMUM_EX: 1007;
};
/** Union of {@linkcode CredType} values. */
export type CredType = (typeof CredType)[keyof typeof CredType];
/** Credential persistence scopes. */
export declare const CredPersist: {
    /** Retain the credential for the current logon session only. */
    readonly SESSION: 1;
    /** Retain the credential on the local computer. */
    readonly LOCAL_MACHINE: 2;
    /** Retain the credential for the user across domain computers. */
    readonly ENTERPRISE: 3;
};
/** Union of {@linkcode CredPersist} values. */
export type CredPersist = (typeof CredPersist)[keyof typeof CredPersist];
/** Flags accepted by Credential Manager writes. */
export declare const CredWriteFlags: {
    /** Write all supplied fields. */
    readonly NONE: 0;
    /** Preserve the existing credential blob. */
    readonly PRESERVE_CREDENTIAL_BLOB: 1;
};
/** Union of {@linkcode CredWriteFlags} values. */
export type CredWriteFlags = (typeof CredWriteFlags)[keyof typeof CredWriteFlags];
/** Flags accepted by Credential Manager enumeration. */
export declare const CredEnumerateFlags: {
    /** Interpret the filter as a target-name pattern. */
    readonly NONE: 0;
    /** Enumerate every credential, ignoring the filter. */
    readonly ALL_CREDENTIALS: 1;
};
/** Union of {@linkcode CredEnumerateFlags} values. */
export type CredEnumerateFlags = (typeof CredEnumerateFlags)[keyof typeof CredEnumerateFlags];
/** Native credential data returned by {@link WinCred}. */
export interface Credential {
    /** Credential target name. */ targetName: string;
    /** Credential type. */ type: number;
    /** Application comment. */ comment: string;
    /** Opaque credential bytes. */ credentialBlob: Uint8Array;
    /** Credential persistence scope. */ persist: number;
    /** Target alias. */ targetAlias: string;
    /** Associated user name. */ userName: string;
    /** Windows FILETIME write timestamp. */ lastWritten: bigint;
    /** Native credential flags. */ flags: number;
    /** Number of native attributes. */ attributeCount: number;
}
/** A root-API secret record. */
export interface SecretRecord {
    /** Service namespace. */ service: string;
    /** Account identifier. */ account: string;
    /** Opaque secret bytes. */ secret: Uint8Array;
}
export declare const WINDOWS: boolean;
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
export declare function stringToWide(value: string): Uint8Array;
export declare function wideToString(buffer: Uint8Array, byteLength?: number): string;
/** Raw `CREDENTIALW` data used by runtime-specific FFI backends. */
export interface RawCredential extends Credential {
    /** Size of {@link credentialBlob} in bytes. */ credentialBlobSize: number;
    /** Numeric persistence value returned by Windows. */ persist: number;
    /** Numeric credential type returned by Windows. */ type: number;
}
/** Native Credential Manager operations. */
export interface WinCredentials {
    /**
     * Writes or updates a credential.
     * @param credential Raw credential data.
     * @param flags Native write flags.
     * @returns Nothing.
     * @throws {Error} If Windows rejects the write.
     * @example
     * ```ts
     * import { CredType, WinCred } from "./ffi.ts";
     *
     * WinCred.write({ targetName: "target", type: CredType.GENERIC } as never, 0);
     * ```
     */
    write(credential: RawCredential, flags: number): void;
    /**
     * Reads a credential by target and type.
     * @param targetName Credential target name.
     * @param type Credential type.
     * @returns The credential, or `null` when missing.
     * @example
     * ```ts
     * import { CredType, WinCred } from "./ffi.ts";
     *
     * const credential = WinCred.read("target", CredType.GENERIC);
     * ```
     */
    read(targetName: string, type: number): RawCredential | null;
    /**
     * Deletes a credential.
     * @param targetName Credential target name.
     * @param type Credential type.
     * @returns Whether a credential was deleted.
     * @example
     * ```ts
     * import { CredType, WinCred } from "./ffi.ts";
     *
     * WinCred.delete("target", CredType.GENERIC);
     * ```
     */
    delete(targetName: string, type: number): boolean;
    /**
     * Enumerates credentials.
     * @param filter Target-name pattern, or `null`.
     * @param flags Native enumeration flags.
     * @returns Matching credentials.
     * @example
     * ```ts
     * import { CredEnumerateFlags, WinCred } from "./ffi.ts";
     *
     * const credentials = WinCred.enumerate(null, CredEnumerateFlags.ALL_CREDENTIALS);
     * ```
     */
    enumerate(filter: string | null, flags: number): RawCredential[];
}
/** Credential persistence scope matching `vael:win32/cred`. */
export type CredPersistence = "session" | "local-machine" | "enterprise";
/**
 * Target selector identifying a generic credential, either by explicit
 * `targetName` or by `service` + `account` (stored as `"{service}/{account}"`).
 */
export interface CredTarget {
    /** Explicit Credential Manager `TargetName` overriding `service`/`account`. */
    targetName?: string;
    /** Service namespace. */
    service?: string;
    /** Account identifier. */
    account?: string;
}
/** Options for `saveSecret`, extending {@linkcode CredTarget}. */
export interface SaveSecretOptions extends CredTarget {
    /** Optional `UserName` metadata (defaults to `account`). */
    userName?: string;
    /** Optional comment metadata. */
    comment?: string;
    /** Persistence scope. Defaults to `"local-machine"`. */
    persistence?: CredPersistence;
}
/** Metadata-only credential entry returned by `listSecrets` (never contains secret bytes). */
export interface CredEntry {
    /** Full Credential Manager `TargetName`. */
    readonly targetName: string;
    /** Parsed service prefix when `targetName` follows `"{service}/{account}"`. */
    readonly service: string | null;
    /** Parsed account suffix when `targetName` follows `"{service}/{account}"`. */
    readonly account: string | null;
    /** Stored `UserName` metadata field, or `null`. */
    readonly userName: string | null;
    /** Stored `Comment` metadata field, or `null`. */
    readonly comment: string | null;
    /** Credential persistence scope. */
    readonly persistence: CredPersistence;
    /** Last modification timestamp in Unix epoch milliseconds, or `null`. */
    readonly lastWrittenUnixMs: number | null;
}
/** Full credential returned by `getSecret`, extending {@linkcode CredEntry} with secret bytes. */
export interface CredSecret extends CredEntry {
    /**
     * Raw secret payload bytes (maximum 2,560 bytes).
     *
     * This is a caller-owned copy: the vault wipes its transient source buffer
     * before returning, but the array you receive is not wiped for you. Call
     * `secret.fill(0)` when you are done with it so plaintext does not linger on
     * the heap.
     */
    readonly secret: Uint8Array;
}
