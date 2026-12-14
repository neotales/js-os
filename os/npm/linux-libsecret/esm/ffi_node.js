/** Node.js FFI bindings for Linux libsecret. */
import { GCancellableHandle, prepareGCancellable, prepareLibsecretError, releaseGCancellable, SecretPasswordHandle, SecretSchemaHandle, setLibsecretError, } from "./types.js";
import { copyExactBytes, detectEndianness, detectPointerWidth, readGSize, requireLibsecretAbi, } from "./abi.js";
import { decodeUtf8 } from "./encoding.js";
import { retainAlive, wipeSecret } from "./retain.js";
import { libsecretError } from "./errors.js";
// Fail closed before loading native code: every operation parses 64-bit
// little-endian GError and pointer structures. The gate runs inside the lazy
// library factories below, before the first dlopen, so merely importing this
// module on a 32-bit or big-endian host never throws.
function assertAbi() {
    requireLibsecretAbi(detectPointerWidth(), detectEndianness());
}
let ffiCache;
function nodeFfiMod() {
    if (ffiCache !== undefined)
        return ffiCache;
    const proc = globalThis.process;
    let mod = proc?.getBuiltinModule?.("node:ffi");
    if (!mod && typeof proc?.getBuiltinModule === "function") {
        const nodeModule = proc.getBuiltinModule("node:module");
        try {
            mod = nodeModule?.createRequire?.(globalThis[Symbol.for("import-meta-ponyfill-esmodule")](import.meta).url)?.("node:ffi");
        }
        catch {
            mod = undefined;
        }
    }
    if (!mod || typeof mod.dlopen !== "function") {
        throw libsecretError("VAEL_UNSUPPORTED_RUNTIME", "Unable to load node:ffi. Run Node.js >= 26 with --experimental-ffi.");
    }
    ffiCache = mod;
    return mod;
}
let libsecretCache;
function libsecretLib() {
    if (libsecretCache !== undefined)
        return libsecretCache;
    assertAbi();
    libsecretCache = nodeFfiMod().dlopen("libsecret-1.so.0", {
        secret_schema_new: {
            arguments: ["pointer", "u32", "pointer", "u32", "pointer", "u32", "pointer"],
            return: "pointer",
        },
        secret_password_lookup_sync: {
            arguments: ["pointer", "pointer", "pointer", "pointer", "pointer", "pointer", "pointer", "pointer"],
            return: "pointer",
        },
        secret_password_store_sync: {
            arguments: ["pointer", "pointer", "pointer", "pointer", "pointer", "pointer", "pointer", "pointer", "pointer", "pointer", "pointer"],
            return: "i32",
        },
        secret_password_clear_sync: {
            arguments: ["pointer", "pointer", "pointer", "pointer", "pointer", "pointer", "pointer", "pointer"],
            return: "i32",
        },
        secret_password_search_sync: {
            arguments: ["pointer", "u32", "pointer", "pointer", "pointer", "pointer", "pointer"],
            return: "pointer",
        },
        secret_retrievable_get_attributes: { arguments: ["pointer"], return: "pointer" },
        secret_retrievable_retrieve_secret_sync: {
            arguments: ["pointer", "pointer", "pointer"],
            return: "pointer",
        },
        secret_value_get: { arguments: ["pointer", "pointer"], return: "pointer" },
        secret_value_unref: { arguments: ["pointer"], return: "void" },
        secret_password_free: { arguments: ["pointer"], return: "void" },
    });
    return libsecretCache;
}
let glibCache;
function glibLib() {
    if (glibCache !== undefined)
        return glibCache;
    assertAbi();
    glibCache = nodeFfiMod().dlopen("libglib-2.0.so.0", {
        g_error_free: { arguments: ["pointer"], return: "void" },
        g_hash_table_lookup: { arguments: ["pointer", "pointer"], return: "pointer" },
        g_hash_table_unref: { arguments: ["pointer"], return: "void" },
        g_list_free: { arguments: ["pointer"], return: "void" },
    });
    return glibCache;
}
let gobjectCache;
function gobjectLib() {
    if (gobjectCache !== undefined)
        return gobjectCache;
    assertAbi();
    gobjectCache = nodeFfiMod().dlopen("libgobject-2.0.so.0", {
        g_object_unref: { arguments: ["pointer"], return: "void" },
    });
    return gobjectCache;
}
let gioCache;
let gioTried = false;
function gioLib() {
    if (gioTried)
        return gioCache;
    gioTried = true;
    assertAbi();
    try {
        gioCache = nodeFfiMod().dlopen("libgio-2.0.so.0", {
            g_cancellable_new: { arguments: [], return: "pointer" },
            g_cancellable_cancel: { arguments: ["pointer"], return: "void" },
        });
    }
    catch {
        gioCache = undefined;
    }
    return gioCache;
}
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const runtime = "node";
let listSchema = null;
function cstr(value) {
    const bytes = encoder.encode(value);
    const result = new Uint8Array(bytes.length + 1);
    result.set(bytes);
    return result;
}
function readCString(pointer) {
    const bytes = [];
    for (let index = 0;; index++) {
        const value = nodeFfiMod().getUint8(pointer, index);
        if (value === 0)
            return new Uint8Array(bytes);
        bytes.push(value);
    }
}
function schemaPointer(handle) {
    if (handle.runtime !== runtime || typeof handle.valueOf() !== "bigint")
        throw new TypeError("Secret schema handle belongs to a different runtime.");
    return handle.valueOf();
}
function passwordPointer(handle) {
    if (handle.runtime !== runtime || typeof handle.valueOf() !== "bigint")
        throw new TypeError("Secret password handle belongs to a different runtime.");
    return handle.valueOf();
}
function cancellablePointer(handle) {
    prepareGCancellable(handle, runtime);
    if (typeof handle.valueOf() !== "bigint")
        throw new TypeError("GCancellable handle belongs to a different runtime.");
    return handle.valueOf();
}
function throwIfError(errorOut) {
    const error = new DataView(errorOut.buffer, errorOut.byteOffset, errorOut.byteLength)
        .getBigUint64(0, true);
    if (error === 0n)
        return;
    const messagePointer = nodeFfiMod().getUint64(error, 8);
    const message = messagePointer
        ? decoder.decode(readCString(messagePointer))
        : "Unknown libsecret error";
    glibLib().functions.g_error_free(error);
    throw new Error(message);
}
function captureError(errorOut, errorStorage) {
    const error = new DataView(errorStorage.buffer, errorStorage.byteOffset, errorStorage.byteLength)
        .getBigUint64(0, true);
    if (error === 0n)
        return;
    let message = "Unknown libsecret error";
    try {
        const messagePointer = nodeFfiMod().getUint64(error, 8);
        message = messagePointer ? decoder.decode(readCString(messagePointer)) : message;
    }
    finally {
        glibLib().functions.g_error_free(error);
    }
    setLibsecretError(errorOut, new Error(message || "Unknown libsecret error"));
}
function secretSchemaNew(name, flags, attributeName1, attributeType1, attributeName2, attributeType2, terminator) {
    if (terminator !== null)
        throw new TypeError("The libsecret attribute terminator must be null.");
    const owners = [cstr(name), cstr(attributeName1), cstr(attributeName2)];
    const pointer = libsecretLib().functions.secret_schema_new(owners[0], flags, owners[1], attributeType1, owners[2], attributeType2, terminator);
    retainAlive(owners);
    return pointer ? new SecretSchemaHandle(runtime, pointer) : null;
}
function secretPasswordLookupSync(schema, cancellable, errorOut, attributeName1, attributeValue1, attributeName2, attributeValue2, terminator) {
    if (terminator !== null)
        throw new TypeError("The libsecret attribute terminator must be null.");
    prepareLibsecretError(errorOut, runtime);
    const errorStorage = new Uint8Array(8);
    const owners = [errorStorage, cstr(attributeName1), cstr(attributeValue1), cstr(attributeName2), cstr(attributeValue2)];
    const pointer = libsecretLib().functions.secret_password_lookup_sync(schemaPointer(schema), cancellable === null ? null : cancellablePointer(cancellable), owners[0], owners[1], owners[2], owners[3], owners[4], terminator);
    retainAlive(owners);
    captureError(errorOut, errorStorage);
    if (!pointer)
        return null;
    let text;
    try {
        text = decodeUtf8(readCString(pointer), "secret");
    }
    catch (error) {
        libsecretLib().functions.secret_password_free(pointer);
        throw error;
    }
    return new SecretPasswordHandle(runtime, pointer, text);
}
function secretPasswordStoreSync(schema, collection, label, password, cancellable, errorOut, attributeName1, attributeValue1, attributeName2, attributeValue2, terminator) {
    if (terminator !== null)
        throw new TypeError("The libsecret attribute terminator must be null.");
    prepareLibsecretError(errorOut, runtime);
    const errorStorage = new Uint8Array(8);
    const passwordBytes = cstr(password);
    const owners = [cstr(collection), cstr(label), passwordBytes, errorStorage, cstr(attributeName1), cstr(attributeValue1), cstr(attributeName2), cstr(attributeValue2)];
    let stored;
    try {
        stored = libsecretLib().functions.secret_password_store_sync(schemaPointer(schema), owners[0], owners[1], owners[2], cancellable === null ? null : cancellablePointer(cancellable), owners[3], owners[4], owners[5], owners[6], owners[7], terminator);
    }
    finally {
        // Keep the cstring copies alive across the call, then wipe the plaintext.
        retainAlive(owners);
        wipeSecret(passwordBytes);
    }
    captureError(errorOut, errorStorage);
    return Boolean(stored);
}
function secretPasswordClearSync(schema, cancellable, errorOut, attributeName1, attributeValue1, attributeName2, attributeValue2, terminator) {
    if (terminator !== null)
        throw new TypeError("The libsecret attribute terminator must be null.");
    prepareLibsecretError(errorOut, runtime);
    const errorStorage = new Uint8Array(8);
    const owners = [errorStorage, cstr(attributeName1), cstr(attributeValue1), cstr(attributeName2), cstr(attributeValue2)];
    const cleared = libsecretLib().functions.secret_password_clear_sync(schemaPointer(schema), cancellable === null ? null : cancellablePointer(cancellable), owners[0], owners[1], owners[2], owners[3], owners[4], terminator);
    retainAlive(owners);
    captureError(errorOut, errorStorage);
    return Boolean(cleared);
}
function secretPasswordFree(password) {
    libsecretLib().functions.secret_password_free(passwordPointer(password));
}
function cancellableNew() {
    if (gioLib() === undefined)
        throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
    const pointer = gioLib().functions.g_cancellable_new();
    if (!pointer)
        throw new Error("Failed to create GCancellable.");
    return new GCancellableHandle(runtime, pointer);
}
function cancellableCancel(cancellable) {
    if (gioLib() === undefined)
        throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
    gioLib().functions.g_cancellable_cancel(cancellablePointer(cancellable));
}
function cancellableRelease(cancellable) {
    if (gioLib() === undefined)
        throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
    const pointer = cancellablePointer(cancellable);
    releaseGCancellable(cancellable, runtime);
    gobjectLib().functions.g_object_unref(pointer);
}
function getListSchema() {
    if (listSchema === null) {
        const schema = secretSchemaNew("org.freedesktop.Secret.Generic", 0, "service", 0, "account", 0, null);
        if (schema === null)
            throw new Error("Failed to create libsecret schema.");
        listSchema = schema;
    }
    return listSchema;
}
function listDataPointer(list) {
    return nodeFfiMod().getUint64(list, 0);
}
function listNextPointer(list) {
    return nodeFfiMod().getUint64(list, 8);
}
function listSecretRecords(service) {
    const width = 64;
    const errorOut = new Uint8Array(8);
    const searchOwners = service === undefined ? [errorOut] : [errorOut, cstr("service"), cstr(service)];
    const list = libsecretLib().functions.secret_password_search_sync(schemaPointer(getListSchema()), 2, null, searchOwners[0], searchOwners.length > 1 ? searchOwners[1] : null, searchOwners.length > 2 ? searchOwners[2] : null, null);
    retainAlive(searchOwners);
    throwIfError(errorOut);
    if (!list)
        return [];
    const records = [];
    try {
        for (let node = list; node; node = listNextPointer(node)) {
            const retrievable = listDataPointer(node);
            if (!retrievable)
                continue;
            const attributes = libsecretLib().functions.secret_retrievable_get_attributes(retrievable);
            // NULL attributes must never reach g_hash_table_lookup/unref.
            if (!attributes)
                continue;
            try {
                const accountName = cstr("account");
                const account = glibLib().functions.g_hash_table_lookup(attributes, accountName);
                retainAlive([accountName]);
                const serviceName = cstr("service");
                const serviceAttr = glibLib().functions.g_hash_table_lookup(attributes, serviceName);
                retainAlive([serviceName]);
                const recordService = serviceAttr
                    ? decodeUtf8(readCString(serviceAttr), "service")
                    : (service ?? "");
                if (!account)
                    continue;
                const secretError = new Uint8Array(8);
                const value = libsecretLib().functions.secret_retrievable_retrieve_secret_sync(retrievable, null, secretError);
                throwIfError(secretError);
                if (!value)
                    continue;
                try {
                    const secretLength = new Uint8Array(width / 8);
                    const secret = libsecretLib().functions.secret_value_get(value, secretLength);
                    const length = readGSize(secretLength, 64);
                    if (!secret) {
                        if (length !== 0)
                            throw new Error("secret_value_get returned a null pointer with a non-zero length");
                        records.push({
                            service: recordService,
                            account: decodeUtf8(readCString(account), "account"),
                            secret: new Uint8Array(0),
                        });
                    }
                    else {
                        records.push({
                            service: recordService,
                            account: decodeUtf8(readCString(account), "account"),
                            secret: copyExactBytes(length, (index) => nodeFfiMod().getUint8(secret, index)),
                        });
                    }
                }
                finally {
                    libsecretLib().functions.secret_value_unref(value);
                }
            }
            finally {
                glibLib().functions.g_hash_table_unref(attributes);
            }
        }
    }
    finally {
        for (let node = list; node; node = listNextPointer(node)) {
            const retrievable = listDataPointer(node);
            if (retrievable)
                gobjectLib().functions.g_object_unref(retrievable);
        }
        glibLib().functions.g_list_free(list);
    }
    return records;
}
export const backend = {
    runtime,
    secretSchemaNew,
    secretPasswordLookupSync,
    secretPasswordStoreSync,
    secretPasswordClearSync,
    secretPasswordFree,
    get gio() {
        return gioLib() === undefined ? undefined : { cancellableNew, cancellableCancel, cancellableRelease };
    },
    listSecretRecords,
};
