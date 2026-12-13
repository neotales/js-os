/** Linux libsecret vault helpers. @module @neotales/linux-libsecret */
import { getLibsecretBindingsAsync, getLibsecretBindingsSync, LibsecretErrorHandle, linuxLibsecretUnavailableError, } from "./ffi.js";
import { LibsecretError, withCode } from "./errors.js";
import { assertText, decodeSecretText, decodeUtf8 } from "./encoding.js";
export { LibsecretError } from "./errors.js";
const textEncoder = new TextEncoder();
const MAX_SECRET_BYTES = 1024 * 1024;
const MAX_LIST_ENTRIES = 4096;
function vaelGetter() {
    const vael = globalThis.Vael;
    return typeof vael?.getBuiltInModule === "function"
        ? (specifier) => vael.getBuiltInModule(specifier)
        : undefined;
}
function vaelModule(forced) {
    const getter = vaelGetter();
    if (getter === undefined) {
        if (forced === "vael") {
            throw new LibsecretError("VAEL_UNSUPPORTED_RUNTIME", "vael:linux/libsecret requires the VaelJS runtime (Vael.getBuiltInModule is unavailable).");
        }
        return undefined;
    }
    const mod = getter("vael:linux/libsecret");
    if (mod && typeof mod.getSecretSync === "function")
        return mod;
    // Explicit capability denial: never bypass via process.getBuiltinModule.
    throw new LibsecretError("VAEL_UNSUPPORTED_RUNTIME", "vael:linux/libsecret was denied by the VaelJS capability accessor.");
}
function wrapVaelError(error) {
    if (error instanceof LibsecretError)
        return error;
    const code = error?.code;
    if (code === "VAEL_UNSUPPORTED_PLATFORM")
        return linuxLibsecretUnavailableError();
    const message = error instanceof Error ? error.message : String(error);
    return new LibsecretError(typeof code === "string" ? code : "VAEL_LINUX_SYSTEM", message, { cause: error });
}
function vaelBackend(mod) {
    return {
        getSecret(service, account) {
            try {
                return mod.getSecretSync(service, account);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
        },
        saveSecret(service, account, secret, options) {
            try {
                mod.saveSecretSync(service, account, secret, options);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
        },
        removeSecret(service, account) {
            try {
                return mod.removeSecretSync(service, account);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
        },
        listEntries(service) {
            let entries;
            try {
                entries = mod.listSecretsSync(service);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
            if (entries.length > MAX_LIST_ENTRIES) {
                throw new LibsecretError("VAEL_LINUX_LIMIT_EXCEEDED", `libsecret listing exceeds ${MAX_LIST_ENTRIES} entries.`);
            }
            return [...entries].map((e) => ({
                service: e.service,
                account: e.account,
                label: e.label ?? null,
                created: e.created ?? null,
                modified: e.modified ?? null,
            }));
        },
    };
}
function ffiBackend(bindings) {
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
function resolveSync(forced) {
    if (forced === "vael" || forced === "auto") {
        const mod = vaelModule(forced === "vael" ? "vael" : "auto");
        if (mod !== undefined)
            return vaelBackend(mod);
    }
    if ("tjs" in globalThis) {
        throw new LibsecretError("VAEL_UNSUPPORTED_RUNTIME", "txiki.js FFI is async-only: use the async API (getSecret, saveSecret, …) instead of the *Sync methods.");
    }
    return ffiBackend(getLibsecretBindingsSync(forced === "auto" ? undefined : forced));
}
async function resolveAsync(forced) {
    if (forced === "vael" || forced === "auto") {
        const mod = vaelModule(forced === "vael" ? "vael" : "auto");
        if (mod !== undefined)
            return vaelBackend(mod);
    }
    if (forced === "txiki") {
        return ffiBackend(await getLibsecretBindingsAsync());
    }
    if ("tjs" in globalThis && forced === "auto") {
        return ffiBackend(await getLibsecretBindingsAsync());
    }
    return ffiBackend(getLibsecretBindingsSync(forced === "auto" ? undefined : forced));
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
export function createVaultApi(forced = "auto") {
    function isAvailable() {
        try {
            if (forced === "vael" || forced === "auto") {
                const mod = vaelModule(forced);
                if (mod !== undefined)
                    return mod.isAvailable?.() ?? true;
            }
            resolveSync(forced);
            return true;
        }
        catch {
            return false;
        }
    }
    function getSecretSync(service, account) {
        validatePart("service", service);
        validatePart("account", account);
        return resolveSync(forced).getSecret(service, account);
    }
    async function getSecret(service, account) {
        validatePart("service", service);
        validatePart("account", account);
        return (await resolveAsync(forced)).getSecret(service, account);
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
        resolveSync(forced).saveSecret(service, account, text, options);
    }
    async function saveSecret(service, account, secret, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        const text = secretAsText(secret);
        (await resolveAsync(forced)).saveSecret(service, account, text, options);
    }
    function removeSecretSync(service, account) {
        validatePart("service", service);
        validatePart("account", account);
        return resolveSync(forced).removeSecret(service, account);
    }
    async function removeSecret(service, account) {
        validatePart("service", service);
        validatePart("account", account);
        return (await resolveAsync(forced)).removeSecret(service, account);
    }
    function listSecretsSync(service) {
        if (service !== undefined)
            validatePart("service", service);
        if (forced === "auto" || forced === "vael") {
            return resolveSync(forced).listEntries(service);
        }
        return resolveSync(forced).listEntries(service);
    }
    async function listSecrets(service) {
        if (service !== undefined)
            validatePart("service", service);
        return (await resolveAsync(forced)).listEntries(service);
    }
    function listAccountsSync(service) {
        validatePart("service", service);
        return [...new Set(listSecretsSync(service).map((e) => e.account))];
    }
    async function listAccounts(service) {
        validatePart("service", service);
        return [...new Set((await listSecrets(service)).map((e) => e.account))];
    }
    void linuxLibsecretUnavailableError;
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
const api = createVaultApi("auto");
/** Returns whether libsecret is available in the current runtime. */
export const isAvailable = api.isAvailable;
/** Asynchronously reads a stored secret as raw bytes, or `null` when missing. */
export const getSecret = api.getSecret;
/** Synchronously reads a stored secret as raw bytes, or `null` when missing. */
export const getSecretSync = api.getSecretSync;
/** Asynchronously reads and decodes a stored secret. */
export const getSecretString = api.getSecretString;
/** Synchronously reads and decodes a stored secret. */
export const getSecretStringSync = api.getSecretStringSync;
/** Asynchronously stores or updates a secret record. */
export const saveSecret = api.saveSecret;
/** Synchronously stores or updates a secret record. */
export const saveSecretSync = api.saveSecretSync;
/** Asynchronously deletes a secret record. */
export const removeSecret = api.removeSecret;
/** Synchronously deletes a secret record. */
export const removeSecretSync = api.removeSecretSync;
/** Asynchronously lists metadata-only entries (never secret bytes). */
export const listSecrets = api.listSecrets;
/** Synchronously lists metadata-only entries (never secret bytes). */
export const listSecretsSync = api.listSecretsSync;
/** Asynchronously lists distinct account names stored under `service`. */
export const listAccounts = api.listAccounts;
/** Synchronously lists distinct account names stored under `service`. */
export const listAccountsSync = api.listAccountsSync;
