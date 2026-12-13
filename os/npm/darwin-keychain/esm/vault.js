/**
 * macOS keychain vault helpers.
 *
 * Async-first API matching `vael:darwin/keychain`, with `*Sync` counterparts.
 * `listSecrets` returns metadata only — secret bytes are never exposed (and
 * any internally-read secret buffers are scrubbed immediately).
 *
 * @module @neotales/darwin-keychain
 */
import { darwinKeychainUnavailableError, getDarwinBackendAsync, getDarwinBackendSync, isDarwinKeychainAvailable, } from "./ffi.js";
import { KeychainError, withCode } from "./errors.js";
export { KeychainError } from "./errors.js";
const MAX_SECRET_BYTES = 1024 * 1024;
const MAX_LIST_ENTRIES = 4096;
const fatalDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const encoder = new TextEncoder();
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
            throw new KeychainError("VAEL_UNSUPPORTED_RUNTIME", "vael:darwin/keychain requires the VaelJS runtime (Vael.getBuiltInModule is unavailable).");
        }
        return undefined;
    }
    const mod = getter("vael:darwin/keychain");
    if (mod && typeof mod.getSecretSync === "function")
        return mod;
    throw new KeychainError("VAEL_UNSUPPORTED_RUNTIME", "vael:darwin/keychain was denied by the VaelJS capability accessor.");
}
function wrapVaelError(error) {
    if (error instanceof KeychainError)
        return error;
    const code = error?.code;
    if (code === "VAEL_UNSUPPORTED_PLATFORM")
        return darwinKeychainUnavailableError();
    const message = error instanceof Error ? error.message : String(error);
    return new KeychainError(typeof code === "string" ? code : "VAEL_DARWIN_SYSTEM", message, { cause: error });
}
function vaelBackend(mod) {
    return {
        getSecret(service, account, options) {
            try {
                return mod.getSecretSync(service, account, options);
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
        removeSecret(service, account, options) {
            try {
                return mod.removeSecretSync(service, account, options);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
        },
        listItems(service, options) {
            let items;
            try {
                items = mod.listSecretsSync(service, options);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
            if (items.length > MAX_LIST_ENTRIES) {
                throw new KeychainError("VAEL_DARWIN_LIMIT_EXCEEDED", `Keychain listing exceeds ${MAX_LIST_ENTRIES} entries.`);
            }
            return [...items].map((item) => ({
                service: item.service,
                account: item.account,
                label: item.label ?? null,
                comment: item.comment ?? null,
                accessGroup: item.accessGroup ?? null,
            }));
        },
    };
}
function ffiBackend(backend) {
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
function resolveSync(forced) {
    if (forced === "vael" || forced === "auto") {
        const mod = vaelModule(forced);
        if (mod !== undefined)
            return vaelBackend(mod);
    }
    if (forced === "txiki") {
        throw new KeychainError("VAEL_UNSUPPORTED_RUNTIME", "txiki.js FFI is async-only: use the async API instead of the *Sync methods.");
    }
    return ffiBackend(getDarwinBackendSync());
}
async function resolveAsync(forced) {
    if (forced === "vael" || forced === "auto") {
        const mod = vaelModule(forced);
        if (mod !== undefined)
            return vaelBackend(mod);
    }
    return ffiBackend(await getDarwinBackendAsync());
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
export function createVaultApi(forced = "auto") {
    function isAvailable() {
        try {
            if (forced === "vael" || forced === "auto") {
                const mod = vaelModule(forced);
                if (mod !== undefined)
                    return mod.isAvailable?.() ?? true;
            }
            return isDarwinKeychainAvailable();
        }
        catch {
            return false;
        }
    }
    function getSecretSync(service, account, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        const bytes = resolveSync(forced).getSecret(service, account, options);
        if (bytes !== null)
            assertSecretSize(bytes);
        return bytes;
    }
    async function getSecret(service, account, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        const bytes = (await resolveAsync(forced)).getSecret(service, account, options);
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
            resolveSync(forced).saveSecret(service, account, bytes, options);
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
            (await resolveAsync(forced)).saveSecret(service, account, bytes, options);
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
        return resolveSync(forced).removeSecret(service, account, options);
    }
    async function removeSecret(service, account, options) {
        validatePart("service", service);
        validatePart("account", account);
        validateOptions(options);
        return (await resolveAsync(forced)).removeSecret(service, account, options);
    }
    function listSecretsSync(service, options) {
        if (service !== undefined)
            validatePart("service", service);
        validateOptions(options);
        return resolveSync(forced).listItems(service, options);
    }
    async function listSecrets(service, options) {
        if (service !== undefined)
            validatePart("service", service);
        validateOptions(options);
        return (await resolveAsync(forced)).listItems(service, options);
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
    void darwinKeychainUnavailableError;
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
/** Returns whether a macOS keychain backend is available in the current runtime. */
export const isAvailable = api.isAvailable;
/** Asynchronously reads a stored secret as raw bytes, or `null` when missing. */
export const getSecret = api.getSecret;
/** Synchronously reads a stored secret as raw bytes, or `null` when missing. */
export const getSecretSync = api.getSecretSync;
/** Asynchronously reads and decodes a stored secret. */
export const getSecretString = api.getSecretString;
/** Synchronously reads and decodes a stored secret. */
export const getSecretStringSync = api.getSecretStringSync;
/** Asynchronously stores or updates a generic password record. */
export const saveSecret = api.saveSecret;
/** Synchronously stores or updates a generic password record. */
export const saveSecretSync = api.saveSecretSync;
/** Asynchronously deletes a generic password record. */
export const removeSecret = api.removeSecret;
/** Synchronously deletes a generic password record. */
export const removeSecretSync = api.removeSecretSync;
/** Asynchronously lists metadata-only items (never secret bytes). */
export const listSecrets = api.listSecrets;
/** Synchronously lists metadata-only items (never secret bytes). */
export const listSecretsSync = api.listSecretsSync;
/** Asynchronously lists distinct account names stored under `service`. */
export const listAccounts = api.listAccounts;
/** Synchronously lists distinct account names stored under `service`. */
export const listAccountsSync = api.listAccountsSync;
