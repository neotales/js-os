import { CredEnumerateFlags, CredPersist, CredType, CredWriteFlags } from "./types.js";
import { WinCredError, withCode } from "./errors.js";
export { WinCredError } from "./errors.js";
/** Maximum credential blob size enforced by Windows Credential Manager. */
export const MAX_CREDENTIAL_BLOB_BYTES = 2560;
const MAX_LIST_ENTRIES = 4096;
const encoder = new TextEncoder();
const fatalDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
function validateName(name, value) {
    if (typeof value !== "string") {
        throw new TypeError(`${name} must be a string.`);
    }
    if (!value)
        throw new RangeError(`${name} must not be empty.`);
    if (value.includes("\0")) {
        throw new TypeError(`${name} must not contain a NUL character.`);
    }
}
/**
 * Validates a service name for the `"{service}/{account}"` target encoding.
 *
 * `/` is reserved as the separator, so a service containing it would not
 * round-trip: `targetNameFor("a/b", "c")` parses back as service `"a"` and
 * account `"b/c"`. Rejecting it keeps the encoding injective.
 *
 * @param service The service name.
 * @throws {TypeError} When the service is not a non-empty string, contains a
 *   NUL, or contains `/`. The thrown error carries `.code`
 *   `"VAEL_WIN32_INVALID_TARGET"`.
 */
function validateService(service) {
    validateName("service", service);
    if (service.includes("/")) {
        throw withCode(new TypeError("service must not contain '/' so \"{service}/{account}\" round-trips."), "VAEL_WIN32_INVALID_TARGET");
    }
}
function validateTargetName(value) {
    if (value.includes("\0")) {
        throw new TypeError("targetName must not contain a NUL character.");
    }
}
/**
 * Builds the Credential Manager target name for `(service, account)`.
 *
 * Uses the `vael:win32/cred` convention `"{service}/{account}"` (the legacy
 * `neotales:win-cred:v1:<base64url>` encoding is no longer written).
 *
 * @param service The service name; must not contain `/` (the separator).
 * @param account The account name; may contain `/`.
 * @returns The `"{service}/{account}"` target name.
 * @throws {TypeError} With `.code` `"VAEL_WIN32_INVALID_TARGET"` when `service` contains `/`, or when either part is not a string or contains a NUL character.
 * @throws {RangeError} When `service` or `account` is empty.
 *
 * @example
 * ```ts
 * import { targetNameFor } from "@neotales/win-cred";
 *
 * console.log(targetNameFor("myapp", "token")); // "myapp/token"
 * ```
 */
export function targetNameFor(service, account) {
    validateService(service);
    validateName("account", account);
    return `${service}/${account}`;
}
/**
 * Parses a `"{service}/{account}"` target name at the first `/`.
 *
 * @param targetName The `"{service}/{account}"` target name to parse.
 * @returns The parsed `service` and `account`, each `null` when the name contains no `/`.
 * @throws {TypeError} When `targetName` is not a string.
 *
 * @example
 * ```ts
 * import { parseCredTargetName } from "@neotales/win-cred";
 *
 * console.log(parseCredTargetName("myapp/token"));
 * ```
 */
export function parseCredTargetName(targetName) {
    if (typeof targetName !== "string")
        throw new TypeError("targetName must be a string.");
    const slash = targetName.indexOf("/");
    if (slash === -1)
        return { service: null, account: null };
    return { service: targetName.slice(0, slash), account: targetName.slice(slash + 1) };
}
function resolveTarget(target) {
    if (typeof target !== "object" || target === null) {
        throw new TypeError("target must be an object with targetName or service/account.");
    }
    if (target.targetName !== undefined) {
        if (typeof target.targetName !== "string" || target.targetName.length === 0) {
            throw new RangeError("targetName must not be empty.");
        }
        validateTargetName(target.targetName);
        return { targetName: target.targetName, service: target.service, account: target.account };
    }
    if (target.service !== undefined || target.account !== undefined) {
        const service = target.service ?? "";
        const account = target.account ?? "";
        return { targetName: targetNameFor(service, account), service: target.service, account: target.account };
    }
    throw new TypeError("target must provide targetName or service/account.");
}
function resolveTargetArgs(first, second) {
    if (typeof first === "string") {
        if (typeof second !== "string") {
            throw new TypeError("account must be a string when service is given as a string.");
        }
        return { targetName: targetNameFor(first, second), service: first, account: second };
    }
    return resolveTarget(first);
}
function toPersistence(persist) {
    return persist === CredPersist.SESSION
        ? "session"
        : persist === CredPersist.ENTERPRISE
            ? "enterprise"
            : "local-machine";
}
function fromPersistence(persistence) {
    return persistence === "session"
        ? CredPersist.SESSION
        : persistence === "enterprise"
            ? CredPersist.ENTERPRISE
            : CredPersist.LOCAL_MACHINE;
}
function fileTimeToUnixMs(ticks) {
    if (ticks === 0n)
        return null;
    const ms = Number(ticks / 10000n) - 11644473600000;
    return Number.isFinite(ms) ? ms : null;
}
function entryFromCredential(credential) {
    const { service, account } = parseCredTargetName(credential.targetName);
    return {
        targetName: credential.targetName,
        service,
        account,
        userName: credential.userName || null,
        comment: credential.comment || null,
        persistence: toPersistence(credential.persist),
        lastWrittenUnixMs: fileTimeToUnixMs(credential.lastWritten),
    };
}
function assertBlobSize(bytes) {
    if (bytes.byteLength > MAX_CREDENTIAL_BLOB_BYTES) {
        throw withCode(new RangeError(`Credential secret exceeds the ${MAX_CREDENTIAL_BLOB_BYTES}-byte Credential Manager limit.`), "VAEL_WIN32_LIMIT_EXCEEDED");
    }
}
function encodeSecret(secret) {
    if (typeof secret === "string")
        return { bytes: encoder.encode(secret), owned: true };
    if (secret instanceof Uint8Array)
        return { bytes: secret, owned: false };
    throw new TypeError("secret must be a string or Uint8Array.");
}
function decodeSecret(bytes) {
    try {
        return fatalDecoder.decode(bytes);
    }
    catch (cause) {
        throw new WinCredError("VAEL_WIN32_INVALID_ARGUMENT", "Credential secret is not valid UTF-8.", {
            cause,
        });
    }
}
export function createFfiVaultBackend(backend) {
    return {
        read(target) {
            const credential = backend.read(target.targetName, CredType.GENERIC);
            if (credential === null)
                return null;
            // The backend already copied the blob out of native memory before its
            // CredFree; slice again defensively so callers own standalone bytes.
            const secret = credential.credentialBlob.slice();
            credential.credentialBlob.fill(0);
            return { ...entryFromCredential(credential), secret };
        },
        write(options, secret) {
            backend.write({
                flags: 0,
                type: CredType.GENERIC,
                targetName: options.targetName,
                comment: options.comment ?? "",
                lastWritten: 0n,
                credentialBlobSize: secret.length,
                credentialBlob: secret,
                persist: fromPersistence(options.persistence),
                attributeCount: 0,
                targetAlias: "",
                userName: options.userName ?? options.account ?? "",
            }, CredWriteFlags.NONE);
        },
        remove(target) {
            return backend.delete(target.targetName, CredType.GENERIC);
        },
        list(service) {
            const credentials = service === undefined
                ? backend.enumerate(null, CredEnumerateFlags.ALL_CREDENTIALS)
                : backend.enumerate(`${service}/*`, CredEnumerateFlags.NONE);
            try {
                if (credentials.length > MAX_LIST_ENTRIES) {
                    throw new WinCredError("VAEL_WIN32_LIMIT_EXCEEDED", `Credential listing exceeds ${MAX_LIST_ENTRIES} entries.`);
                }
                // Metadata only: strip (and scrub) every secret blob immediately.
                return credentials.map(entryFromCredential);
            }
            finally {
                for (const credential of credentials)
                    credential.credentialBlob.fill(0);
            }
        },
    };
}
/**
 * Creates the vault API bound to a lazy resolver.
 *
 * The resolved backend is cached on first use (bind-once dispatch):
 * subsequent calls reuse the cached backend directly without re-running
 * runtime detection.
 *
 * @internal
 */
export function createVaultApiFromResolver(resolver) {
    let syncBackend;
    let asyncBackend;
    let asyncBackendPromise;
    function resolveSyncCached() {
        syncBackend ??= resolver.resolveSync();
        return syncBackend;
    }
    async function resolveAsyncCached() {
        if (asyncBackend !== undefined)
            return asyncBackend;
        if (syncBackend !== undefined)
            return syncBackend;
        asyncBackendPromise ??= resolver.resolveAsync().then((backend) => {
            asyncBackend = backend;
            return backend;
        });
        try {
            return await asyncBackendPromise;
        }
        catch (error) {
            asyncBackendPromise = undefined;
            throw error;
        }
    }
    function isAvailable() {
        return resolver.isAvailable();
    }
    function getSecretSync(target, account) {
        const resolved = resolveTargetArgs(target, account);
        return resolveSyncCached().read(resolved);
    }
    async function getSecret(target, account) {
        const resolved = resolveTargetArgs(target, account);
        return (await resolveAsyncCached()).read(resolved);
    }
    function getSecretStringSync(target, account) {
        const result = getSecretSync(target, account);
        if (result === null)
            return null;
        try {
            return decodeSecret(result.secret);
        }
        finally {
            result.secret.fill(0);
        }
    }
    async function getSecretString(target, account) {
        const result = await getSecret(target, account);
        if (result === null)
            return null;
        try {
            return decodeSecret(result.secret);
        }
        finally {
            result.secret.fill(0);
        }
    }
    function resolveSaveArgs(args) {
        const [first, second, third, fourth] = args;
        if (typeof first === "string") {
            if (typeof second !== "string" || third === undefined) {
                throw new TypeError("saveSecret(service, account, secret) requires string service/account.");
            }
            const extra = fourth ?? {};
            if (extra.userName !== undefined)
                validateName("userName", extra.userName);
            if (extra.comment !== undefined && typeof extra.comment !== "string") {
                throw new TypeError("comment must be a string.");
            }
            if (extra.comment !== undefined)
                validateTargetName(extra.comment);
            return {
                options: {
                    ...extra,
                    targetName: targetNameFor(first, second),
                    service: first,
                    account: second,
                    userName: extra.userName ?? second,
                },
                secret: third,
            };
        }
        if (typeof first !== "object" || first === null) {
            throw new TypeError("saveSecret requires an options object or (service, account, secret).");
        }
        const target = resolveTarget(first);
        if (first.userName !== undefined)
            validateName("userName", first.userName);
        if (first.comment !== undefined && typeof first.comment !== "string") {
            throw new TypeError("comment must be a string.");
        }
        if (first.comment !== undefined)
            validateTargetName(first.comment);
        if (first.persistence !== undefined && !["session", "local-machine", "enterprise"].includes(first.persistence)) {
            throw new TypeError("persistence must be \"session\", \"local-machine\", or \"enterprise\".");
        }
        return {
            options: { ...first, targetName: target.targetName },
            secret: second,
        };
    }
    function saveSecretSync(first, second, third, fourth) {
        const { options, secret } = resolveSaveArgs([first, second, third, fourth]);
        const { bytes, owned } = encodeSecret(secret);
        assertBlobSize(bytes);
        try {
            resolveSyncCached().write(options, bytes);
        }
        finally {
            if (owned)
                bytes.fill(0);
        }
    }
    async function saveSecret(first, second, third, fourth) {
        const { options, secret } = resolveSaveArgs([first, second, third, fourth]);
        const { bytes, owned } = encodeSecret(secret);
        assertBlobSize(bytes);
        try {
            (await resolveAsyncCached()).write(options, bytes);
        }
        finally {
            if (owned)
                bytes.fill(0);
        }
    }
    function removeSecretSync(target, account) {
        const resolved = resolveTargetArgs(target, account);
        return resolveSyncCached().remove(resolved);
    }
    async function removeSecret(target, account) {
        const resolved = resolveTargetArgs(target, account);
        return (await resolveAsyncCached()).remove(resolved);
    }
    function listSecretsSync(service) {
        if (service !== undefined)
            validateName("service", service);
        return resolveSyncCached().list(service);
    }
    async function listSecrets(service) {
        if (service !== undefined)
            validateName("service", service);
        return (await resolveAsyncCached()).list(service);
    }
    function listAccountsSync(service) {
        validateName("service", service);
        return [...new Set(listSecretsSync(service).map((e) => e.account).filter((a) => a !== null))];
    }
    async function listAccounts(service) {
        validateName("service", service);
        const entries = await listSecrets(service);
        return [...new Set(entries.map((e) => e.account).filter((a) => a !== null))];
    }
    return {
        getSecret,
        getSecretString,
        getSecretStringSync,
        getSecretSync,
        isAvailable,
        listAccounts,
        listAccountsSync,
        listSecrets,
        listSecretsSync,
        removeSecret,
        removeSecretSync,
        saveSecret,
        saveSecretSync,
    };
}
