/** Bun FFI backend for macOS Keychain. */
import { retaining, retainAlive } from "./retain.js";
let bunFfiCache;
function bunFfiMod() {
    if (bunFfiCache !== undefined)
        return bunFfiCache;
    const proc = globalThis.process;
    const mod = proc?.getBuiltinModule?.("bun:ffi");
    if (!mod || typeof mod.dlopen !== "function") {
        throw new Error("Unable to load bun:ffi. Run this backend in Bun.");
    }
    bunFfiCache = mod;
    return mod;
}
function bunPtr(value) {
    return bunFfiMod().ptr(value);
}
function bunRead() {
    return bunFfiMod().read;
}
let secCache;
function secLib() {
    secCache ??= bunFfiMod().dlopen("/System/Library/Frameworks/Security.framework/Security", {
        SecKeychainFindGenericPassword: {
            args: ["ptr", "u32", "ptr", "u32", "ptr", "ptr", "ptr", "ptr"],
            returns: "i32",
        },
        SecKeychainAddGenericPassword: {
            args: ["ptr", "u32", "ptr", "u32", "ptr", "u32", "ptr", "ptr"],
            returns: "i32",
        },
        SecKeychainItemModifyAttributesAndData: { args: ["ptr", "ptr", "u32", "ptr"], returns: "i32" },
        SecKeychainItemDelete: { args: ["ptr"], returns: "i32" },
        SecKeychainItemFreeContent: { args: ["ptr", "ptr"], returns: "i32" },
        SecKeychainSearchCreateFromAttributes: { args: ["ptr", "i32", "ptr", "ptr"], returns: "i32" },
        SecKeychainSearchCopyNext: { args: ["ptr", "ptr"], returns: "i32" },
        SecKeychainItemCopyAttributesAndData: {
            args: ["ptr", "ptr", "ptr", "ptr", "ptr", "ptr"],
            returns: "i32",
        },
        SecKeychainItemFreeAttributesAndData: { args: ["ptr", "ptr"], returns: "i32" },
    });
    return secCache;
}
let cfCache;
function cfLib() {
    cfCache ??= bunFfiMod().dlopen("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation", {
        CFRelease: { args: ["ptr"], returns: "void" },
    });
    return cfCache;
}
const ERR_ITEM_NOT_FOUND = -25300;
const ITEM_CLASS_GENERIC_PASSWORD = 0x67656e70;
const ATTR_SERVICE = 0x73766365;
const ATTR_ACCOUNT = 0x61636374;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
function check(status, operation) {
    if (status !== 0)
        throw new Error(`${operation} failed (${status})`);
}
function readPointer(buffer) {
    return Number(new DataView(buffer.buffer).getBigUint64(0, true));
}
function find(service, account) {
    const serviceBytes = encoder.encode(service);
    const accountBytes = encoder.encode(account);
    const length = new Uint8Array(4);
    const data = new Uint8Array(8);
    const item = new Uint8Array(8);
    const owners = [serviceBytes, accountBytes, length, data, item];
    const status = retaining(owners, () => secLib().symbols.SecKeychainFindGenericPassword(null, serviceBytes.length, bunPtr(serviceBytes), accountBytes.length, bunPtr(accountBytes), bunPtr(length), bunPtr(data), bunPtr(item)));
    if (status === ERR_ITEM_NOT_FOUND)
        return null;
    check(status, "SecKeychainFindGenericPassword");
    return {
        data: readPointer(data),
        item: readPointer(item),
        length: new DataView(length.buffer).getUint32(0, true),
    };
}
function release(found) {
    if (!found)
        return;
    if (found.data)
        secLib().symbols.SecKeychainItemFreeContent(null, found.data);
    if (found.item)
        cfLib().symbols.CFRelease(found.item);
}
function serviceAttributes(service) {
    const serviceBytes = encoder.encode(service);
    const attribute = new Uint8Array(16);
    const attributeView = new DataView(attribute.buffer);
    attributeView.setUint32(0, ATTR_SERVICE, true);
    attributeView.setUint32(4, serviceBytes.length, true);
    attributeView.setBigUint64(8, BigInt(bunPtr(serviceBytes)), true);
    const list = new Uint8Array(16);
    const listView = new DataView(list.buffer);
    listView.setUint32(0, 1, true);
    listView.setBigUint64(8, BigInt(bunPtr(attribute)), true);
    return { serviceBytes, attribute, list };
}
function accountForItem(item) {
    const tag = new Uint8Array(4);
    new DataView(tag.buffer).setUint32(0, ATTR_ACCOUNT, true);
    const format = new Uint8Array(4);
    const info = new Uint8Array(24);
    const infoView = new DataView(info.buffer);
    infoView.setUint32(0, 1, true);
    infoView.setBigUint64(8, BigInt(bunPtr(tag)), true);
    infoView.setBigUint64(16, BigInt(bunPtr(format)), true);
    const attributes = new Uint8Array(8);
    const length = new Uint8Array(4);
    const owners = [tag, format, info, attributes, length];
    const status = retaining(owners, () => secLib().symbols.SecKeychainItemCopyAttributesAndData(item, bunPtr(info), null, bunPtr(attributes), bunPtr(length), null));
    if (status === ERR_ITEM_NOT_FOUND)
        return null;
    check(status, "SecKeychainItemCopyAttributesAndData");
    const attributeList = readPointer(attributes);
    if (!attributeList)
        throw new Error("SecKeychainItemCopyAttributesAndData returned no attribute list");
    try {
        if (bunRead().u32(attributeList, 0) === 0)
            return "";
        const attribute = Number(bunRead().ptr(attributeList, 8));
        if (!attribute || bunRead().u32(attribute, 0) !== ATTR_ACCOUNT)
            throw new Error("SecKeychainItemCopyAttributesAndData returned a malformed account attribute");
        const byteLength = bunRead().u32(attribute, 4);
        const data = Number(bunRead().ptr(attribute, 8));
        if (!data && byteLength > 0)
            throw new Error("SecKeychainItemCopyAttributesAndData returned a null account value");
        if (byteLength === 0)
            return "";
        const account = new Uint8Array(byteLength);
        for (let index = 0; index < byteLength; index++)
            account[index] = bunRead().u8(data, index);
        return decoder.decode(account);
    }
    finally {
        secLib().symbols.SecKeychainItemFreeAttributesAndData(attributeList, null);
    }
}
/** Raw generic-password operations implemented through Bun FFI. */
export const backend = {
    getSecretBytes(service, account) {
        const found = find(service, account);
        if (!found)
            return null;
        try {
            const secret = new Uint8Array(found.length);
            for (let index = 0; index < found.length; index++)
                secret[index] = bunRead().u8(found.data, index);
            return secret;
        }
        finally {
            release(found);
        }
    },
    saveSecretBytes(service, account, secret) {
        const found = find(service, account);
        try {
            if (found) {
                check(secLib().symbols.SecKeychainItemModifyAttributesAndData(found.item, null, secret.length, bunPtr(secret)), "SecKeychainItemModifyAttributesAndData");
                return;
            }
            const serviceBytes = encoder.encode(service);
            const accountBytes = encoder.encode(account);
            const item = new Uint8Array(8);
            retaining([serviceBytes, accountBytes, secret, item], () => check(secLib().symbols.SecKeychainAddGenericPassword(null, serviceBytes.length, bunPtr(serviceBytes), accountBytes.length, bunPtr(accountBytes), secret.length, bunPtr(secret), bunPtr(item)), "SecKeychainAddGenericPassword"));
            const pointer = readPointer(item);
            if (pointer)
                cfLib().symbols.CFRelease(pointer);
        }
        finally {
            release(found);
        }
    },
    removeSecret(service, account) {
        const found = find(service, account);
        if (!found)
            return false;
        try {
            check(secLib().symbols.SecKeychainItemDelete(found.item), "SecKeychainItemDelete");
            return true;
        }
        finally {
            release(found);
        }
    },
    listSecrets(service) {
        const owners = serviceAttributes(service);
        const search = new Uint8Array(8);
        const status = secLib().symbols.SecKeychainSearchCreateFromAttributes(null, ITEM_CLASS_GENERIC_PASSWORD, bunPtr(owners.list), bunPtr(search));
        retainAlive([owners.serviceBytes, owners.attribute, owners.list, search]);
        if (status === ERR_ITEM_NOT_FOUND)
            return [];
        check(status, "SecKeychainSearchCreateFromAttributes");
        const searchPointer = readPointer(search);
        if (!searchPointer)
            return [];
        const records = [];
        try {
            while (true) {
                const item = new Uint8Array(8);
                const next = secLib().symbols.SecKeychainSearchCopyNext(searchPointer, bunPtr(item));
                if (next === ERR_ITEM_NOT_FOUND)
                    break;
                check(next, "SecKeychainSearchCopyNext");
                const itemPointer = readPointer(item);
                if (!itemPointer)
                    break;
                try {
                    const account = accountForItem(itemPointer);
                    if (account === null)
                        continue;
                    const secret = this.getSecretBytes(service, account);
                    if (secret !== null)
                        records.push({ service, account, secret });
                }
                finally {
                    cfLib().symbols.CFRelease(itemPointer);
                }
            }
        }
        finally {
            cfLib().symbols.CFRelease(searchPointer);
        }
        return records;
    },
};
