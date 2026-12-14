/** Node.js FFI backend for Windows Credential Manager. */
import { stringToWide } from "./types.js";
import { codeUnitsToString, retainAlive, WIN_CRED_ERROR_NOT_FOUND, win32Failure } from "./win32.js";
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
        throw new Error("Unable to load node:ffi. Run Node.js >= 26 with --experimental-ffi.");
    }
    ffiCache = mod;
    return mod;
}
let advCache;
function advapi32Lib() {
    advCache ??= nodeFfiMod().dlopen("advapi32.dll", {
        CredWriteW: { arguments: ["pointer", "u32"], return: "i32" },
        CredReadW: { arguments: ["pointer", "u32", "u32", "pointer"], return: "i32" },
        CredDeleteW: { arguments: ["pointer", "u32", "u32"], return: "i32" },
        CredEnumerateW: { arguments: ["pointer", "u32", "pointer", "pointer"], return: "i32" },
        CredFree: { arguments: ["pointer"], return: "void" },
    });
    return advCache;
}
let kernCache;
function kernel32Lib() {
    kernCache ??= nodeFfiMod().dlopen("kernel32.dll", {
        GetLastError: { arguments: [], return: "u32" },
    });
    return kernCache;
}
const SIZEOF_CREDENTIALW = 80;
const OFF_FLAGS = 0;
const OFF_TYPE = 4;
const OFF_TARGET_NAME = 8;
const OFF_COMMENT = 16;
const OFF_LAST_WRITTEN = 24;
const OFF_BLOB_SIZE = 32;
const OFF_BLOB = 40;
const OFF_PERSIST = 48;
const OFF_ATTR_COUNT = 52;
const OFF_TARGET_ALIAS = 64;
const OFF_USER_NAME = 72;
function readWideString(pointer) {
    if (pointer === 0n)
        return "";
    const characters = [];
    for (let offset = 0;; offset += 2) {
        const low = nodeFfiMod().getUint8(pointer, offset);
        const high = nodeFfiMod().getUint8(pointer, offset + 1);
        if (low === 0 && high === 0)
            break;
        characters.push(low | (high << 8));
    }
    return codeUnitsToString(characters);
}
function readBytes(pointer, length) {
    if (pointer === 0n || length === 0)
        return new Uint8Array();
    // Explicit copy: never hand out a view over native memory that a later
    // CredFree could invalidate.
    return new Uint8Array(nodeFfiMod().toArrayBuffer(pointer, length)).slice();
}
function parseCredential(pointer) {
    const buffer = new Uint8Array(nodeFfiMod().toArrayBuffer(pointer, SIZEOF_CREDENTIALW)).slice();
    const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    const credentialBlobSize = view.getUint32(OFF_BLOB_SIZE, true);
    return {
        flags: view.getUint32(OFF_FLAGS, true),
        type: view.getUint32(OFF_TYPE, true),
        targetName: readWideString(view.getBigUint64(OFF_TARGET_NAME, true)),
        comment: readWideString(view.getBigUint64(OFF_COMMENT, true)),
        lastWritten: view.getBigUint64(OFF_LAST_WRITTEN, true),
        credentialBlobSize,
        credentialBlob: readBytes(view.getBigUint64(OFF_BLOB, true), credentialBlobSize),
        persist: view.getUint32(OFF_PERSIST, true),
        attributeCount: view.getUint32(OFF_ATTR_COUNT, true),
        targetAlias: readWideString(view.getBigUint64(OFF_TARGET_ALIAS, true)),
        userName: readWideString(view.getBigUint64(OFF_USER_NAME, true)),
    };
}
function credentialBuffer(credential) {
    const references = [];
    const buffer = new Uint8Array(SIZEOF_CREDENTIALW);
    const view = new DataView(buffer.buffer);
    view.setUint32(OFF_FLAGS, credential.flags, true);
    view.setUint32(OFF_TYPE, credential.type, true);
    const targetName = stringToWide(credential.targetName);
    references.push(targetName);
    view.setBigUint64(OFF_TARGET_NAME, nodeFfiMod().getRawPointer(targetName), true);
    const comment = stringToWide(credential.comment);
    references.push(comment);
    view.setBigUint64(OFF_COMMENT, nodeFfiMod().getRawPointer(comment), true);
    view.setBigUint64(OFF_LAST_WRITTEN, credential.lastWritten, true);
    view.setUint32(OFF_BLOB_SIZE, credential.credentialBlob.length, true);
    references.push(credential.credentialBlob);
    if (credential.credentialBlob.length > 0)
        view.setBigUint64(OFF_BLOB, nodeFfiMod().getRawPointer(credential.credentialBlob), true);
    view.setUint32(OFF_PERSIST, credential.persist, true);
    view.setUint32(OFF_ATTR_COUNT, 0, true);
    const targetAlias = stringToWide(credential.targetAlias);
    references.push(targetAlias);
    if (credential.targetAlias)
        view.setBigUint64(OFF_TARGET_ALIAS, nodeFfiMod().getRawPointer(targetAlias), true);
    const userName = stringToWide(credential.userName);
    references.push(userName);
    if (credential.userName)
        view.setBigUint64(OFF_USER_NAME, nodeFfiMod().getRawPointer(userName), true);
    return { buffer, references };
}
/** Raw Credential Manager operations implemented through Node.js FFI. */
export const backend = {
    write(credential, flags) {
        const native = credentialBuffer(credential);
        const success = advapi32Lib().functions.CredWriteW(native.buffer, flags);
        retainAlive([native.buffer, ...native.references]);
        if (!success)
            throw win32Failure("CredWriteW", kernel32Lib().functions.GetLastError());
    },
    read(targetName, type) {
        const target = stringToWide(targetName);
        const output = new Uint8Array(8);
        const success = advapi32Lib().functions.CredReadW(target, type, 0, output);
        retainAlive([target, output]);
        if (!success) {
            const code = kernel32Lib().functions.GetLastError();
            if (code === WIN_CRED_ERROR_NOT_FOUND)
                return null;
            throw win32Failure("CredReadW", code);
        }
        const pointer = new DataView(output.buffer).getBigUint64(0, true);
        try {
            return parseCredential(pointer);
        }
        finally {
            advapi32Lib().functions.CredFree(pointer);
        }
    },
    delete(targetName, type) {
        const wide = stringToWide(targetName);
        const deleted = advapi32Lib().functions.CredDeleteW(wide, type, 0);
        retainAlive([wide]);
        if (deleted)
            return true;
        const code = kernel32Lib().functions.GetLastError();
        if (code === WIN_CRED_ERROR_NOT_FOUND)
            return false;
        throw win32Failure("CredDeleteW", code);
    },
    enumerate(filter, flags) {
        const countBuffer = new Uint8Array(4);
        const output = new Uint8Array(8);
        const filterBuffer = filter === null ? null : stringToWide(filter);
        const success = advapi32Lib().functions.CredEnumerateW(filterBuffer, flags, countBuffer, output);
        retainAlive([countBuffer, output, ...(filterBuffer === null ? [] : [filterBuffer])]);
        if (!success) {
            const code = kernel32Lib().functions.GetLastError();
            if (code === WIN_CRED_ERROR_NOT_FOUND)
                return [];
            throw win32Failure("CredEnumerateW", code);
        }
        const count = new DataView(countBuffer.buffer).getUint32(0, true);
        const pointers = new DataView(output.buffer).getBigUint64(0, true);
        const credentials = [];
        try {
            for (let index = 0; index < count; index++)
                credentials.push(parseCredential(nodeFfiMod().getUint64(pointers, index * 8)));
        }
        finally {
            advapi32Lib().functions.CredFree(pointers);
        }
        return credentials;
    },
};
