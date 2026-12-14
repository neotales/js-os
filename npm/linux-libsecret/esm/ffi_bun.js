import { GCancellableHandle, LibsecretErrorHandle, prepareGCancellable, prepareLibsecretError, releaseGCancellable, SecretPasswordHandle, SecretSchemaHandle, setLibsecretError, } from "./types.js";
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
function bunFfiMod() {
    if (ffiCache !== undefined)
        return ffiCache;
    const proc = globalThis.process;
    const mod = proc?.getBuiltinModule?.("bun:ffi");
    if (!mod || typeof mod.dlopen !== "function") {
        throw libsecretError("VAEL_UNSUPPORTED_RUNTIME", "Unable to load bun:ffi. Run this backend in Bun.");
    }
    ffiCache = mod;
    return mod;
}
function bunPtr(value) {
    return bunFfiMod().ptr(value);
}
function bunRead() {
    return bunFfiMod().read;
}
let libsecretCache;
function libsecretLib() {
    if (libsecretCache !== undefined)
        return libsecretCache;
    assertAbi();
    libsecretCache = bunFfiMod().dlopen("libsecret-1.so.0", {
        secret_schema_new: { args: ["ptr", "u32", "ptr", "u32", "ptr", "u32", "ptr"], returns: "ptr" },
        secret_password_lookup_sync: {
            args: ["ptr", "ptr", "ptr", "ptr", "ptr", "ptr", "ptr", "ptr"],
            returns: "ptr",
        },
        secret_password_store_sync: {
            args: ["ptr", "ptr", "ptr", "ptr", "ptr", "ptr", "ptr", "ptr", "ptr", "ptr", "ptr"],
            returns: "i32",
        },
        secret_password_clear_sync: {
            args: ["ptr", "ptr", "ptr", "ptr", "ptr", "ptr", "ptr", "ptr"],
            returns: "i32",
        },
        secret_password_search_sync: {
            args: ["ptr", "u32", "ptr", "ptr", "ptr", "ptr", "ptr"],
            returns: "ptr",
        },
        secret_password_free: { args: ["ptr"], returns: "void" },
    });
    return libsecretCache;
}
let listingCache;
function listingLib() {
    if (listingCache !== undefined)
        return listingCache;
    assertAbi();
    listingCache = bunFfiMod().dlopen("libsecret-1.so.0", {
        secret_retrievable_get_attributes: { args: ["ptr"], returns: "ptr" },
        secret_retrievable_retrieve_secret_sync: { args: ["ptr", "ptr", "ptr"], returns: "ptr" },
        secret_value_get: { args: ["ptr", "ptr"], returns: "ptr" },
        secret_value_unref: { args: ["ptr"], returns: "void" },
    });
    return listingCache;
}
let glibCache;
function glibLib() {
    if (glibCache !== undefined)
        return glibCache;
    assertAbi();
    glibCache = bunFfiMod().dlopen("libglib-2.0.so.0", {
        g_error_free: { args: ["ptr"], returns: "void" },
        g_hash_table_lookup: { args: ["ptr", "ptr"], returns: "ptr" },
        g_hash_table_unref: { args: ["ptr"], returns: "void" },
        g_list_free: { args: ["ptr"], returns: "void" },
    });
    return glibCache;
}
let gioCache;
let gioTried = false;
function gioLib() {
    if (gioTried)
        return gioCache;
    gioTried = true;
    assertAbi();
    try {
        gioCache = bunFfiMod().dlopen("libgio-2.0.so.0", {
            g_cancellable_new: { args: [], returns: "ptr" },
            g_cancellable_cancel: { args: ["ptr"], returns: "void" },
        });
    }
    catch {
        gioCache = undefined;
    }
    return gioCache;
}
let gobjectCache;
function gobjectLib() {
    if (gobjectCache !== undefined)
        return gobjectCache;
    assertAbi();
    gobjectCache = bunFfiMod().dlopen("libgobject-2.0.so.0", {
        g_object_unref: { args: ["ptr"], returns: "void" },
    });
    return gobjectCache;
}
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const runtime = "bun";
function cstr(value) {
    const bytes = encoder.encode(value);
    const result = new Uint8Array(bytes.length + 1);
    result.set(bytes);
    return result;
}
function readCString(pointer) {
    const bytes = [];
    for (let index = 0;; index++) {
        const value = bunRead().u8(pointer, index);
        if (value === 0)
            return new Uint8Array(bytes);
        bytes.push(value);
    }
}
function schemaPointer(handle) {
    const pointer = handle.valueOf();
    if (handle.runtime !== runtime || typeof pointer !== "number")
        throw new TypeError("Secret schema handle belongs to a different runtime.");
    return pointer;
}
function passwordPointer(handle) {
    const pointer = handle.valueOf();
    if (handle.runtime !== runtime || typeof pointer !== "number")
        throw new TypeError("Secret password handle belongs to a different runtime.");
    return pointer;
}
function cancellablePointer(handle) {
    prepareGCancellable(handle, runtime);
    const pointer = handle.valueOf();
    if (typeof pointer !== "number")
        throw new TypeError("GCancellable handle belongs to a different runtime.");
    return pointer;
}
function captureError(errorOut, errorStorage) {
    const error = new DataView(errorStorage.buffer, errorStorage.byteOffset, errorStorage.byteLength)
        .getBigUint64(0, true);
    if (error === 0n)
        return;
    const pointer = Number(error);
    let message = "Unknown libsecret error";
    try {
        const messagePointer = bunRead().ptr(pointer, 8);
        message = messagePointer === null ? message : decoder.decode(readCString(messagePointer));
    }
    finally {
        glibLib().symbols.g_error_free(pointer);
    }
    setLibsecretError(errorOut, new Error(message || "Unknown libsecret error"));
}
function secretSchemaNew(name, flags, attributeName1, attributeType1, attributeName2, attributeType2, terminator) {
    if (terminator !== null)
        throw new TypeError("The libsecret attribute terminator must be null.");
    const owners = [cstr(name), cstr(attributeName1), cstr(attributeName2)];
    const pointer = libsecretLib().symbols.secret_schema_new(bunPtr(owners[0]), flags, bunPtr(owners[1]), attributeType1, bunPtr(owners[2]), attributeType2, terminator);
    retainAlive(owners);
    return pointer === null ? null : new SecretSchemaHandle(runtime, pointer);
}
function secretPasswordLookupSync(schema, cancellable, errorOut, attributeName1, attributeValue1, attributeName2, attributeValue2, terminator) {
    if (terminator !== null)
        throw new TypeError("The libsecret attribute terminator must be null.");
    prepareLibsecretError(errorOut, runtime);
    const errorStorage = new Uint8Array(8);
    const owners = [
        errorStorage,
        cstr(attributeName1),
        cstr(attributeValue1),
        cstr(attributeName2),
        cstr(attributeValue2),
    ];
    const pointer = libsecretLib().symbols.secret_password_lookup_sync(schemaPointer(schema), cancellable === null ? null : cancellablePointer(cancellable), bunPtr(owners[0]), bunPtr(owners[1]), bunPtr(owners[2]), bunPtr(owners[3]), bunPtr(owners[4]), terminator);
    retainAlive(owners);
    captureError(errorOut, errorStorage);
    if (pointer === null)
        return null;
    let text;
    try {
        text = decodeUtf8(readCString(pointer), "secret");
    }
    catch (error) {
        libsecretLib().symbols.secret_password_free(pointer);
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
    const owners = [
        cstr(collection),
        cstr(label),
        passwordBytes,
        errorStorage,
        cstr(attributeName1),
        cstr(attributeValue1),
        cstr(attributeName2),
        cstr(attributeValue2),
    ];
    let stored;
    try {
        stored = libsecretLib().symbols.secret_password_store_sync(schemaPointer(schema), bunPtr(owners[0]), bunPtr(owners[1]), bunPtr(owners[2]), cancellable === null ? null : cancellablePointer(cancellable), bunPtr(owners[3]), bunPtr(owners[4]), bunPtr(owners[5]), bunPtr(owners[6]), bunPtr(owners[7]), terminator);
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
    const owners = [
        errorStorage,
        cstr(attributeName1),
        cstr(attributeValue1),
        cstr(attributeName2),
        cstr(attributeValue2),
    ];
    const cleared = libsecretLib().symbols.secret_password_clear_sync(schemaPointer(schema), cancellable === null ? null : cancellablePointer(cancellable), bunPtr(owners[0]), bunPtr(owners[1]), bunPtr(owners[2]), bunPtr(owners[3]), bunPtr(owners[4]), terminator);
    retainAlive(owners);
    captureError(errorOut, errorStorage);
    return Boolean(cleared);
}
function secretPasswordFree(password) {
    libsecretLib().symbols.secret_password_free(passwordPointer(password));
}
function cancellableNew() {
    if (gioLib() === undefined)
        throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
    const pointer = gioLib().symbols.g_cancellable_new();
    if (pointer === null)
        throw new Error("Failed to create GCancellable.");
    return new GCancellableHandle(runtime, pointer);
}
function cancellableCancel(cancellable) {
    if (gioLib() === undefined)
        throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
    gioLib().symbols.g_cancellable_cancel(cancellablePointer(cancellable));
}
function cancellableRelease(cancellable) {
    if (gioLib() === undefined)
        throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
    const pointer = cancellablePointer(cancellable);
    releaseGCancellable(cancellable, runtime);
    gobjectLib().symbols.g_object_unref(pointer);
}
let listSchema = null;
function getListSchema() {
    if (listSchema === null) {
        const schema = secretSchemaNew("org.freedesktop.Secret.Generic", 0, "service", 0, "account", 0, null);
        if (schema === null)
            throw new Error("Failed to create libsecret schema.");
        listSchema = schema;
    }
    return listSchema;
}
function listDataPointer(node) {
    return bunRead().ptr(node, 0);
}
function listNextPointer(node) {
    return bunRead().ptr(node, 8);
}
function listSecretRecords(service) {
    const width = 64;
    const errorOut = new LibsecretErrorHandle();
    prepareLibsecretError(errorOut, runtime);
    const errorStorage = new Uint8Array(8);
    const owners = service === undefined ? [] : [cstr("service"), cstr(service)];
    const list = libsecretLib().symbols.secret_password_search_sync(schemaPointer(getListSchema()), 2, null, bunPtr(errorStorage), owners.length === 0 ? null : bunPtr(owners[0]), owners.length === 0 ? null : bunPtr(owners[1]), null);
    retainAlive(owners);
    captureError(errorOut, errorStorage);
    const error = errorOut.error();
    if (error !== null)
        throw error;
    if (list === null)
        return [];
    const records = [];
    try {
        for (let node = list; node !== null; node = listNextPointer(node)) {
            const retrievable = listDataPointer(node);
            if (retrievable === null)
                continue;
            const attributes = listingLib().symbols.secret_retrievable_get_attributes(retrievable);
            if (attributes === null)
                continue;
            try {
                const name = cstr("account");
                const account = glibLib().symbols.g_hash_table_lookup(attributes, bunPtr(name));
                retainAlive([name]);
                const serviceName = cstr("service");
                const serviceAttr = glibLib().symbols.g_hash_table_lookup(attributes, bunPtr(serviceName));
                retainAlive([serviceName]);
                const recordService = serviceAttr !== null
                    ? decodeUtf8(readCString(serviceAttr), "service")
                    : (service ?? "");
                if (account === null)
                    continue;
                const secretError = new Uint8Array(8);
                const value = listingLib().symbols.secret_retrievable_retrieve_secret_sync(retrievable, null, bunPtr(secretError));
                captureError(errorOut, secretError);
                const secretFailure = errorOut.error();
                if (secretFailure !== null)
                    throw secretFailure;
                if (value === null)
                    continue;
                try {
                    const secretLength = new Uint8Array(width / 8);
                    const secret = listingLib().symbols.secret_value_get(value, bunPtr(secretLength));
                    const length = readGSize(secretLength, 64);
                    if (secret === null) {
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
                            secret: copyExactBytes(length, (index) => bunRead().u8(secret, index)),
                        });
                    }
                }
                finally {
                    listingLib().symbols.secret_value_unref(value);
                }
            }
            finally {
                glibLib().symbols.g_hash_table_unref(attributes);
            }
        }
    }
    finally {
        for (let node = list; node !== null; node = listNextPointer(node)) {
            const retrievable = listDataPointer(node);
            if (retrievable !== null)
                gobjectLib().symbols.g_object_unref(retrievable);
        }
        glibLib().symbols.g_list_free(list);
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
