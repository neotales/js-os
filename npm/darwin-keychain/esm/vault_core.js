/**
 * macOS keychain vault helpers.
 *
 * Async-first API matching `vael:darwin/keychain`, with `*Sync` counterparts.
 * `listSecrets` returns metadata only — secret bytes are never exposed (and
 * any internally-read secret buffers are scrubbed immediately).
 *
 * @module @neotales/darwin-keychain (vault_core, pure shared logic)
 */
import { KeychainError, withCode } from "./errors.js";
export { KeychainError } from "./errors.js";
const MAX_SECRET_BYTES = 1024 * 1024;
const MAX_LIST_ENTRIES = 4096;
const fatalDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const encoder = new TextEncoder();
export function createFfiVaultBackend(backend) {
    return {
        getSecret(service, account) {
            return backend.getSecretBytes(service, account);
        },
        saveSecret(service, account, secret) {
            backend.saveSecretBytes(service, account, secret);
        },
        removeSecret(service, account) {
            return backend.removeSecret(service, account);
        },
        listItems(service) {
            if (backend.listItems !== undefined) {
                const items = backend.listItems(service);
                if (items.length > MAX_LIST_ENTRIES) {
                    throw new KeychainError("VAEL_DARWIN_LIMIT_EXCEEDED", `Keychain listing exceeds ${MAX_LIST_ENTRIES} entries.`);
                }
                return items;
            }
            if (service === undefined) {
                // FFI search needs a service attribute; listing everything is only
                // supported through vael:darwin/keychain.
                throw new KeychainError("VAEL_DARWIN_UNAVAILABLE", "Listing all Keychain items requires vael:darwin/keychain; pass a service on FFI runtimes.");
            }
            if (backend.listSecrets === undefined) {
                throw new KeychainError("VAEL_DARWIN_UNAVAILABLE", "Keychain enumeration is unavailable in this runtime.");
            }
            const records = backend.listSecrets(service);
            try {
                if (records.length > MAX_LIST_ENTRIES) {
                    throw new KeychainError("VAEL_DARWIN_LIMIT_EXCEEDED", `Keychain listing exceeds ${MAX_LIST_ENTRIES} entries.`);
                }
                return records.map((record) => ({
                    service: record.service,
                    account: record.account,
                    label: null,
                    comment: null,
                    accessGroup: null,
                }));
            }
            finally {
                for (const record of records)
                    record.secret.fill(0);
            }
        },
    };
}
function validatePart(name, value) {
    if (typeof value !== "string") {
        throw new TypeError(`${name} must be a string.`);
    }
    if (!value)
        throw new RangeError(`${name} must not be empty.`);
    if (value.includes("\0")) {
        throw new TypeError(`${name} must not contain a NUL character.`);
    }
}
function validateOptions(options) {
    if (options === undefined)
        return;
    for (const key of ["label", "comment", "accessGroup"]) {
        const value = options[key];
        if (value === undefined)
            continue;
        if (typeof value !== "string")
            throw new TypeError(`${key} must be a string.`);
        if (value.includes("\0"))
            throw new TypeError(`${key} must not contain a NUL character.`);
    }
}
function encodeSecret(secret) {
    if (typeof secret === "string") {
        if (secret.length === 0) {
            // Empty secrets are storable bytes; only identifiers must be non-empty.
        }
        return { bytes: encoder.encode(secret), owned: true };
    }
    if (secret instanceof Uint8Array)
        return { bytes: secret, owned: false };
    throw new TypeError("secret must be a string or Uint8Array.");
}
function assertSecretSize(bytes) {
    if (bytes.byteLength > MAX_SECRET_BYTES) {
        throw withCode(new RangeError(`Secret exceeds the ${MAX_SECRET_BYTES}-byte limit.`), "VAEL_DARWIN_LIMIT_EXCEEDED");
    }
}
function decodeSecret(bytes) {
    try {
        return fatalDecoder.decode(bytes);
    }
    catch (cause) {
        throw new KeychainError("VAEL_DARWIN_INVALID_FORMAT", "Secret is not valid UTF-8.", { cause });
    }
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
    function getSecretSync(service, account, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        const bytes = resolveSyncCached().getSecret(service, account, options);
        if (bytes !== null)
            assertSecretSize(bytes);
        return bytes;
    }
    async function getSecret(service, account, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        const bytes = (await resolveAsyncCached()).getSecret(service, account, options);
        if (bytes !== null)
            assertSecretSize(bytes);
        return bytes;
    }
    function getSecretStringSync(service, account, options) {
        const bytes = getSecretSync(service, account, options);
        if (bytes === null)
            return null;
        try {
            return decodeSecret(bytes);
        }
        finally {
            bytes.fill(0);
        }
    }
    async function getSecretString(service, account, options) {
        const bytes = await getSecret(service, account, options);
        if (bytes === null)
            return null;
        try {
            return decodeSecret(bytes);
        }
        finally {
            bytes.fill(0);
        }
    }
    function saveSecretSync(service, account, secret, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        const { bytes, owned } = encodeSecret(secret);
        assertSecretSize(bytes);
        try {
            resolveSyncCached().saveSecret(service, account, bytes, options);
        }
        finally {
            if (owned)
                bytes.fill(0);
        }
    }
    async function saveSecret(service, account, secret, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        const { bytes, owned } = encodeSecret(secret);
        assertSecretSize(bytes);
        try {
            (await resolveAsyncCached()).saveSecret(service, account, bytes, options);
        }
        finally {
            if (owned)
                bytes.fill(0);
        }
    }
    function removeSecretSync(service, account, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        return resolveSyncCached().removeSecret(service, account, options);
    }
    async function removeSecret(service, account, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        return (await resolveAsyncCached()).removeSecret(service, account, options);
    }
    function listSecretsSync(service, options) {
        if (service !== undefined)
            validatePart("service", service);
        validateOptions(options);
        return resolveSyncCached().listItems(service, options);
    }
    async function listSecrets(service, options) {
        if (service !== undefined)
            validatePart("service", service);
        validateOptions(options);
        return (await resolveAsyncCached()).listItems(service, options);
    }
    function listAccountsSync(service, options) {
        validatePart("service", service);
        validateOptions(options);
        return [...new Set(listSecretsSync(service, options).map((e) => e.account))];
    }
    async function listAccounts(service, options) {
        validatePart("service", service);
        validateOptions(options);
        return [...new Set((await listSecrets(service, options)).map((e) => e.account))];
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
