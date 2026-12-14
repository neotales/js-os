/** Bun FFI backend for Windows Credential Manager. */
import { stringToWide } from "./types.js";
import { codeUnitsToString, retainAlive, WIN_CRED_ERROR_NOT_FOUND, win32Failure } from "./win32.js";
let ffiCache;
function bunFfiMod() {
    if (ffiCache !== undefined)
        return ffiCache;
    const proc = globalThis.process;
    const mod = proc?.getBuiltinModule?.("bun:ffi");
    if (!mod || typeof mod.dlopen !== "function") {
        throw new Error("Unable to load bun:ffi. Run this backend in Bun.");
    }
    ffiCache = mod;
    return mod;
}
function bunPtr(value) {
    return bunFfiMod().ptr(value);
}
let advCache;
function advapi32Lib() {
    advCache ??= bunFfiMod().dlopen("advapi32.dll", {
        CredWriteW: { args: ["ptr", "u32"], returns: "i32" },
        CredReadW: { args: ["ptr", "u32", "u32", "ptr"], returns: "i32" },
        CredDeleteW: { args: ["ptr", "u32", "u32"], returns: "i32" },
        CredEnumerateW: { args: ["ptr", "u32", "ptr", "ptr"], returns: "i32" },
        CredFree: { args: ["ptr"], returns: "void" },
    });
    return advCache;
}
let kernCache;
function kernel32Lib() {
    kernCache ??= bunFfiMod().dlopen("kernel32.dll", {
        GetLastError: { args: [], returns: "u32" },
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
    if (pointer === 0)
        return "";
    const characters = [];
    for (let offset = 0;; offset += 2) {
        const low = bunFfiMod().read.u8(pointer, offset);
        const high = bunFfiMod().read.u8(pointer, offset + 1);
        if (low === 0 && high === 0)
            break;
        characters.push(low | (high << 8));
    }
    return codeUnitsToString(characters);
}
function readBytes(pointer, length) {
    if (pointer === 0 || length === 0)
        return new Uint8Array();
    // CRITICAL (C-1): bun:ffi's toArrayBuffer is zero-copy over native memory.
    // Copy BEFORE any CredFree in callers' finally blocks can run.
    return new Uint8Array(bunFfiMod().toArrayBuffer(pointer, 0, length)).slice();
}
function parseCredential(pointer) {
    const credentialBlobSize = bunFfiMod().read.u32(pointer, OFF_BLOB_SIZE);
    return {
        flags: bunFfiMod().read.u32(pointer, OFF_FLAGS),
        type: bunFfiMod().read.u32(pointer, OFF_TYPE),
        targetName: readWideString(Number(bunFfiMod().read.ptr(pointer, OFF_TARGET_NAME))),
        comment: readWideString(Number(bunFfiMod().read.ptr(pointer, OFF_COMMENT))),
        lastWritten: bunFfiMod().read.u64(pointer, OFF_LAST_WRITTEN),
        credentialBlobSize,
        credentialBlob: readBytes(Number(bunFfiMod().read.ptr(pointer, OFF_BLOB)), credentialBlobSize),
        persist: bunFfiMod().read.u32(pointer, OFF_PERSIST),
        attributeCount: bunFfiMod().read.u32(pointer, OFF_ATTR_COUNT),
        targetAlias: readWideString(Number(bunFfiMod().read.ptr(pointer, OFF_TARGET_ALIAS))),
        userName: readWideString(Number(bunFfiMod().read.ptr(pointer, OFF_USER_NAME))),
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
    view.setBigUint64(OFF_TARGET_NAME, BigInt(bunPtr(targetName)), true);
    const comment = stringToWide(credential.comment);
    references.push(comment);
    view.setBigUint64(OFF_COMMENT, BigInt(bunPtr(comment)), true);
    view.setBigUint64(OFF_LAST_WRITTEN, credential.lastWritten, true);
    view.setUint32(OFF_BLOB_SIZE, credential.credentialBlob.length, true);
    references.push(credential.credentialBlob);
    if (credential.credentialBlob.length > 0)
        view.setBigUint64(OFF_BLOB, BigInt(bunPtr(credential.credentialBlob)), true);
    view.setUint32(OFF_PERSIST, credential.persist, true);
    view.setUint32(OFF_ATTR_COUNT, 0, true);
    const targetAlias = stringToWide(credential.targetAlias);
    references.push(targetAlias);
    if (credential.targetAlias)
        view.setBigUint64(OFF_TARGET_ALIAS, BigInt(bunPtr(targetAlias)), true);
    const userName = stringToWide(credential.userName);
    references.push(userName);
    if (credential.userName)
        view.setBigUint64(OFF_USER_NAME, BigInt(bunPtr(userName)), true);
    return { buffer, references };
}
/** Raw Credential Manager operations implemented through Bun FFI. */
export const backend = {
    write(credential, flags) {
        const native = credentialBuffer(credential);
        const success = advapi32Lib().symbols.CredWriteW(bunPtr(native.buffer), flags);
        retainAlive([native.buffer, ...native.references]);
        if (!success)
            throw win32Failure("CredWriteW", kernel32Lib().symbols.GetLastError());
    },
    read(targetName, type) {
        const target = stringToWide(targetName);
        const output = new Uint8Array(8);
        const success = advapi32Lib().symbols.CredReadW(bunPtr(target), type, 0, bunPtr(output));
        retainAlive([target, output]);
        if (!success) {
            const code = kernel32Lib().symbols.GetLastError();
            if (code === WIN_CRED_ERROR_NOT_FOUND)
                return null;
            throw win32Failure("CredReadW", code);
        }
        const pointer = Number(new DataView(output.buffer).getBigUint64(0, true));
        try {
            return parseCredential(pointer);
        }
        finally {
            advapi32Lib().symbols.CredFree(pointer);
        }
    },
    delete(targetName, type) {
        const wide = stringToWide(targetName);
        const deleted = advapi32Lib().symbols.CredDeleteW(bunPtr(wide), type, 0);
        retainAlive([wide]);
        if (deleted)
            return true;
        const code = kernel32Lib().symbols.GetLastError();
        if (code === WIN_CRED_ERROR_NOT_FOUND)
            return false;
        throw win32Failure("CredDeleteW", code);
    },
    enumerate(filter, flags) {
        const countBuffer = new Uint8Array(4);
        const output = new Uint8Array(8);
        const filterBuffer = filter === null ? null : stringToWide(filter);
        const success = advapi32Lib().symbols.CredEnumerateW(filterBuffer === null ? null : bunPtr(filterBuffer), flags, bunPtr(countBuffer), bunPtr(output));
        retainAlive([countBuffer, output, ...(filterBuffer === null ? [] : [filterBuffer])]);
        if (!success) {
            const code = kernel32Lib().symbols.GetLastError();
            if (code === WIN_CRED_ERROR_NOT_FOUND)
                return [];
            throw win32Failure("CredEnumerateW", code);
        }
        const count = new DataView(countBuffer.buffer).getUint32(0, true);
        const pointers = Number(new DataView(output.buffer).getBigUint64(0, true));
        const credentials = [];
        try {
            for (let index = 0; index < count; index++)
                credentials.push(parseCredential(Number(bunFfiMod().read.ptr(pointers, index * 8))));
        }
        finally {
            advapi32Lib().symbols.CredFree(pointers);
        }
        return credentials;
    },
};
