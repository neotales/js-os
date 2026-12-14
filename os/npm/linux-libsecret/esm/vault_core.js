/** Linux libsecret vault helpers. @module @neotales/linux-libsecret (vault_core, pure shared logic)
 */
import { LibsecretError, withCode } from "./errors.js";
import { LibsecretErrorHandle } from "./types.js";
import { assertText, decodeSecretText, decodeUtf8 } from "./encoding.js";
export { LibsecretError } from "./errors.js";
const textEncoder = new TextEncoder();
const MAX_SECRET_BYTES = 1024 * 1024;
const MAX_LIST_ENTRIES = 4096;
export function createFfiVaultBackend(bindings) {
    let schema = null;
    function getSchema() {
        if (schema !== null)
            return schema;
        const value = bindings.secretSchemaNew("org.freedesktop.Secret.Generic", 0, "service", 0, "account", 0, null);
        if (value === null) {
            throw new LibsecretError("VAEL_LINUX_SYSTEM", "Failed to create libsecret schema.");
        }
        schema = value;
        return value;
    }
    return {
        getSecret(service, account) {
            const errorOut = new LibsecretErrorHandle();
            const password = bindings.secretPasswordLookupSync(getSchema(), null, errorOut, "service", service, "account", account, null);
            const error = errorOut.error();
            if (error !== null)
                throw withCode(error, "VAEL_LINUX_SYSTEM");
            if (password === null)
                return null;
            try {
                const bytes = textEncoder.encode(password.text());
                if (bytes.byteLength > MAX_SECRET_BYTES) {
                    throw new LibsecretError("VAEL_LINUX_LIMIT_EXCEEDED", `Secret exceeds the ${MAX_SECRET_BYTES}-byte limit.`);
                }
                return bytes;
            }
            finally {
                password.forgetText();
                bindings.secretPasswordFree(password);
            }
        },
        saveSecret(service, account, secret, options) {
            const errorOut = new LibsecretErrorHandle();
            const stored = bindings.secretPasswordStoreSync(getSchema(), options?.collection ?? "default", options?.label ?? `${service}/${account}`, secret, null, errorOut, "service", service, "account", account, null);
            const error = errorOut.error();
            if (error !== null)
                throw withCode(error, "VAEL_LINUX_SYSTEM");
            if (!stored) {
                throw new LibsecretError("VAEL_LINUX_SYSTEM", "Failed to store secret.");
            }
        },
        removeSecret(service, account) {
            const errorOut = new LibsecretErrorHandle();
            const cleared = bindings.secretPasswordClearSync(getSchema(), null, errorOut, "service", service, "account", account, null);
            const error = errorOut.error();
            if (error !== null)
                throw withCode(error, "VAEL_LINUX_SYSTEM");
            return cleared;
        },
        listEntries(service) {
            if (bindings.listSecretRecords === undefined) {
                throw new LibsecretError("VAEL_LINUX_UNAVAILABLE", "Linux keyring enumeration is unavailable in this runtime.");
            }
            // Metadata-only listing: the internal enumeration reads secret bytes;
            // strip them and scrub the temporary buffers immediately.
            const records = bindings.listSecretRecords(service);
            try {
                if (records.length > MAX_LIST_ENTRIES) {
                    throw new LibsecretError("VAEL_LINUX_LIMIT_EXCEEDED", `libsecret listing exceeds ${MAX_LIST_ENTRIES} entries.`);
                }
                return records.map((record) => ({
                    service: record.service,
                    account: record.account,
                    label: null,
                    created: null,
                    modified: null,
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
    assertText(name, value);
}
function validateOptionalPart(name, value) {
    if (value === undefined)
        return;
    if (typeof value !== "string")
        throw new TypeError(`${name} must be a string.`);
    assertText(name, value);
}
function validateOptions(options) {
    if (options === undefined)
        return;
    validateOptionalPart("label", options.label);
    validateOptionalPart("collection", options.collection);
}
function secretAsText(secret) {
    let text;
    if (typeof secret === "string") {
        assertText("secret", secret);
        text = secret;
    }
    else if (secret instanceof Uint8Array) {
        text = decodeSecretText(secret);
    }
    else {
        throw new TypeError("secret must be a string or Uint8Array.");
    }
    if (textEncoder.encode(text).byteLength > MAX_SECRET_BYTES) {
        throw withCode(new RangeError(`Secret exceeds the ${MAX_SECRET_BYTES}-byte limit.`), "VAEL_LINUX_LIMIT_EXCEEDED");
    }
    return text;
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
    function getSecretSync(service, account) {
        validatePart("service", service);
        validatePart("account", account);
        return resolveSyncCached().getSecret(service, account);
    }
    async function getSecret(service, account) {
        validatePart("service", service);
        validatePart("account", account);
        return (await resolveAsyncCached()).getSecret(service, account);
    }
    function getSecretStringSync(service, account) {
        const secret = getSecretSync(service, account);
        if (secret === null)
            return null;
        try {
            return decodeUtf8(secret, "secret");
        }
        finally {
            secret.fill(0);
        }
    }
    async function getSecretString(service, account) {
        const bytes = await getSecret(service, account);
        if (bytes === null)
            return null;
        try {
            return decodeUtf8(bytes, "secret");
        }
        finally {
            bytes.fill(0);
        }
    }
    function saveSecretSync(service, account, secret, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        const text = secretAsText(secret);
        resolveSyncCached().saveSecret(service, account, text, options);
    }
    async function saveSecret(service, account, secret, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        const text = secretAsText(secret);
        (await resolveAsyncCached()).saveSecret(service, account, text, options);
    }
    function removeSecretSync(service, account) {
        validatePart("service", service);
        validatePart("account", account);
        return resolveSyncCached().removeSecret(service, account);
    }
    async function removeSecret(service, account) {
        validatePart("service", service);
        validatePart("account", account);
        return (await resolveAsyncCached()).removeSecret(service, account);
    }
    function listSecretsSync(service) {
        if (service !== undefined)
            validatePart("service", service);
        return resolveSyncCached().listEntries(service);
    }
    async function listSecrets(service) {
        if (service !== undefined)
            validatePart("service", service);
        return (await resolveAsyncCached()).listEntries(service);
    }
    function listAccountsSync(service) {
        validatePart("service", service);
        return [...new Set(listSecretsSync(service).map((e) => e.account))];
    }
    async function listAccounts(service) {
        validatePart("service", service);
        return [...new Set((await listSecrets(service)).map((e) => e.account))];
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
