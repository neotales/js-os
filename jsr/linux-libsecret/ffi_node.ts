/** Node.js FFI bindings for Linux libsecret. */

import {
  GCancellableHandle,
  type LibsecretBindings,
  type LibsecretErrorHandle,
  prepareGCancellable,
  prepareLibsecretError,
  releaseGCancellable,
  SecretPasswordHandle,
  type SecretRecord,
  SecretSchemaHandle,
  setLibsecretError,
} from "./types.ts";
import {
  copyExactBytes,
  detectEndianness,
  detectPointerWidth,
  readGSize,
  requireLibsecretAbi,
} from "./abi.ts";
import { decodeUtf8 } from "./encoding.ts";
import { retainAlive, wipeSecret } from "./retain.ts";
import { libsecretError } from "./errors.ts";

// Fail closed before loading native code: every operation parses 64-bit
// little-endian GError and pointer structures. The gate runs inside the lazy
// library factories below, before the first dlopen, so merely importing this
// module on a 32-bit or big-endian host never throws.
function assertAbi(): void {
  requireLibsecretAbi(detectPointerWidth(), detectEndianness());
}

// deno-lint-ignore no-explicit-any
type NodeFfi = any;
let ffiCache: NodeFfi | undefined;
function nodeFfiMod(): NodeFfi {
  if (ffiCache !== undefined) return ffiCache;
  const proc = (globalThis as { process?: { getBuiltinModule?: (s: string) => unknown } }).process;
  let mod = proc?.getBuiltinModule?.("node:ffi") as NodeFfi | undefined;
  if (!mod && typeof proc?.getBuiltinModule === "function") {
    const nodeModule = proc.getBuiltinModule("node:module") as
      | { createRequire?: (url: string) => (id: string) => unknown }
      | undefined;
    try {
      mod = nodeModule?.createRequire?.(import.meta.url)?.("node:ffi") as NodeFfi | undefined;
    } catch {
      mod = undefined;
    }
  }
  if (!mod || typeof mod.dlopen !== "function") {
    throw libsecretError("VAEL_UNSUPPORTED_RUNTIME", "Unable to load node:ffi. Run Node.js >= 26 with --experimental-ffi.");
  }
  ffiCache = mod;
  return mod;
}

let libsecretCache: any;
function libsecretLib(): any {
  if (libsecretCache !== undefined) return libsecretCache;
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
let glibCache: any;
function glibLib(): any {
  if (glibCache !== undefined) return glibCache;
  assertAbi();
  glibCache = nodeFfiMod().dlopen("libglib-2.0.so.0", {
    g_error_free: { arguments: ["pointer"], return: "void" },
    g_hash_table_lookup: { arguments: ["pointer", "pointer"], return: "pointer" },
    g_hash_table_unref: { arguments: ["pointer"], return: "void" },
    g_list_free: { arguments: ["pointer"], return: "void" },
  });
  return glibCache;
}
let gobjectCache: any;
function gobjectLib(): any {
  if (gobjectCache !== undefined) return gobjectCache;
  assertAbi();
  gobjectCache = nodeFfiMod().dlopen("libgobject-2.0.so.0", {
    g_object_unref: { arguments: ["pointer"], return: "void" },
  });
  return gobjectCache;
}
let gioCache: any;
let gioTried = false;
function gioLib(): any {
  if (gioTried) return gioCache;
  gioTried = true;
  assertAbi();
  try {
    gioCache = nodeFfiMod().dlopen("libgio-2.0.so.0", {
      g_cancellable_new: { arguments: [], return: "pointer" },
      g_cancellable_cancel: { arguments: ["pointer"], return: "void" },
    });
  } catch {
    gioCache = undefined;
  }
  return gioCache;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const runtime = "node" as const;
let listSchema: SecretSchemaHandle | null = null;

function cstr(value: string): Uint8Array {
  const bytes = encoder.encode(value);
  const result = new Uint8Array(bytes.length + 1);
  result.set(bytes);
  return result;
}

function readCString(pointer: bigint): Uint8Array {
  const bytes: number[] = [];
  for (let index = 0;; index++) {
    const value = nodeFfiMod().getUint8(pointer, index);
    if (value === 0)
      return new Uint8Array(bytes);
    bytes.push(value);
  }
}

function schemaPointer(handle: SecretSchemaHandle): bigint {
  if (handle.runtime !== runtime || typeof handle.valueOf() !== "bigint")
    throw new TypeError("Secret schema handle belongs to a different runtime.");
  return handle.valueOf() as bigint;
}

function passwordPointer(handle: SecretPasswordHandle): bigint {
  if (handle.runtime !== runtime || typeof handle.valueOf() !== "bigint")
    throw new TypeError("Secret password handle belongs to a different runtime.");
  return handle.valueOf() as bigint;
}

function cancellablePointer(handle: GCancellableHandle): bigint {
  prepareGCancellable(handle, runtime);
  if (typeof handle.valueOf() !== "bigint")
    throw new TypeError("GCancellable handle belongs to a different runtime.");
  return handle.valueOf() as bigint;
}

function throwIfError(errorOut: Uint8Array): void {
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

function captureError(errorOut: LibsecretErrorHandle, errorStorage: Uint8Array): void {
  const error = new DataView(errorStorage.buffer, errorStorage.byteOffset, errorStorage.byteLength)
    .getBigUint64(0, true);
  if (error === 0n)
    return;
  let message = "Unknown libsecret error";
  try {
    const messagePointer = nodeFfiMod().getUint64(error, 8);
    message = messagePointer ? decoder.decode(readCString(messagePointer)) : message;
  } finally {
    glibLib().functions.g_error_free(error);
  }
  setLibsecretError(errorOut, new Error(message || "Unknown libsecret error"));
}

function secretSchemaNew(
  name: string,
  flags: number,
  attributeName1: string,
  attributeType1: number,
  attributeName2: string,
  attributeType2: number,
  terminator: null,
): SecretSchemaHandle | null {
  if (terminator !== null)
    throw new TypeError("The libsecret attribute terminator must be null.");
  const owners = [cstr(name), cstr(attributeName1), cstr(attributeName2)];
  const pointer = libsecretLib().functions.secret_schema_new(
    owners[0],
    flags,
    owners[1],
    attributeType1,
    owners[2],
    attributeType2,
    terminator,
  );
  retainAlive(owners);
  return pointer ? new SecretSchemaHandle(runtime, pointer) : null;
}

function secretPasswordLookupSync(
  schema: SecretSchemaHandle,
  cancellable: GCancellableHandle | null,
  errorOut: LibsecretErrorHandle,
  attributeName1: string,
  attributeValue1: string,
  attributeName2: string,
  attributeValue2: string,
  terminator: null,
): SecretPasswordHandle | null {
  if (terminator !== null)
    throw new TypeError("The libsecret attribute terminator must be null.");
  prepareLibsecretError(errorOut, runtime);
  const errorStorage = new Uint8Array(8);
  const owners = [errorStorage, cstr(attributeName1), cstr(attributeValue1), cstr(attributeName2), cstr(attributeValue2)];
  const pointer = libsecretLib().functions.secret_password_lookup_sync(
    schemaPointer(schema),
    cancellable === null ? null : cancellablePointer(cancellable),
    owners[0],
    owners[1],
    owners[2],
    owners[3],
    owners[4],
    terminator,
  );
  retainAlive(owners);
  captureError(errorOut, errorStorage);
  if (!pointer) return null;
  let text: string;
  try {
    text = decodeUtf8(readCString(pointer), "secret");
  } catch (error) {
    libsecretLib().functions.secret_password_free(pointer);
    throw error;
  }
  return new SecretPasswordHandle(runtime, pointer, text);
}

function secretPasswordStoreSync(
  schema: SecretSchemaHandle,
  collection: string,
  label: string,
  password: string,
  cancellable: GCancellableHandle | null,
  errorOut: LibsecretErrorHandle,
  attributeName1: string,
  attributeValue1: string,
  attributeName2: string,
  attributeValue2: string,
  terminator: null,
): boolean {
  if (terminator !== null)
    throw new TypeError("The libsecret attribute terminator must be null.");
  prepareLibsecretError(errorOut, runtime);
  const errorStorage = new Uint8Array(8);
  const passwordBytes = cstr(password);
  const owners = [cstr(collection), cstr(label), passwordBytes, errorStorage, cstr(attributeName1), cstr(attributeValue1), cstr(attributeName2), cstr(attributeValue2)];
  let stored: number;
  try {
    stored = libsecretLib().functions.secret_password_store_sync(
      schemaPointer(schema),
      owners[0],
      owners[1],
      owners[2],
      cancellable === null ? null : cancellablePointer(cancellable),
      owners[3],
      owners[4],
      owners[5],
      owners[6],
      owners[7],
      terminator,
    );
  } finally {
    // Keep the cstring copies alive across the call, then wipe the plaintext.
    retainAlive(owners);
    wipeSecret(passwordBytes);
  }
  captureError(errorOut, errorStorage);
  return Boolean(stored);
}

function secretPasswordClearSync(
  schema: SecretSchemaHandle,
  cancellable: GCancellableHandle | null,
  errorOut: LibsecretErrorHandle,
  attributeName1: string,
  attributeValue1: string,
  attributeName2: string,
  attributeValue2: string,
  terminator: null,
): boolean {
  if (terminator !== null)
    throw new TypeError("The libsecret attribute terminator must be null.");
  prepareLibsecretError(errorOut, runtime);
  const errorStorage = new Uint8Array(8);
  const owners = [errorStorage, cstr(attributeName1), cstr(attributeValue1), cstr(attributeName2), cstr(attributeValue2)];
  const cleared = libsecretLib().functions.secret_password_clear_sync(
    schemaPointer(schema),
    cancellable === null ? null : cancellablePointer(cancellable),
    owners[0],
    owners[1],
    owners[2],
    owners[3],
    owners[4],
    terminator,
  );
  retainAlive(owners);
  captureError(errorOut, errorStorage);
  return Boolean(cleared);
}

function secretPasswordFree(password: SecretPasswordHandle): void {
  libsecretLib().functions.secret_password_free(passwordPointer(password));
}

function cancellableNew(): GCancellableHandle {
  if (gioLib() === undefined)
    throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
  const pointer = gioLib().functions.g_cancellable_new();
  if (!pointer)
    throw new Error("Failed to create GCancellable.");
  return new GCancellableHandle(runtime, pointer);
}

function cancellableCancel(cancellable: GCancellableHandle): void {
  if (gioLib() === undefined)
    throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
  gioLib().functions.g_cancellable_cancel(cancellablePointer(cancellable));
}

function cancellableRelease(cancellable: GCancellableHandle): void {
  if (gioLib() === undefined)
    throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
  const pointer = cancellablePointer(cancellable);
  releaseGCancellable(cancellable, runtime);
  gobjectLib().functions.g_object_unref(pointer);
}

function getListSchema(): SecretSchemaHandle {
  if (listSchema === null) {
    const schema = secretSchemaNew(
      "org.freedesktop.Secret.Generic",
      0,
      "service",
      0,
      "account",
      0,
      null,
    );
    if (schema === null)
      throw new Error("Failed to create libsecret schema.");
    listSchema = schema;
  }
  return listSchema;
}

function listDataPointer(list: bigint): bigint {
  return nodeFfiMod().getUint64(list, 0);
}

function listNextPointer(list: bigint): bigint {
  return nodeFfiMod().getUint64(list, 8);
}

function listSecretRecords(service?: string): SecretRecord[] {
  const width = 64 as const;
  const errorOut = new Uint8Array(8);
  const searchOwners = service === undefined ? [errorOut] : [errorOut, cstr("service"), cstr(service)];
  const list = libsecretLib().functions.secret_password_search_sync(
    schemaPointer(getListSchema()),
    2,
    null,
    searchOwners[0],
    searchOwners.length > 1 ? searchOwners[1] : null,
    searchOwners.length > 2 ? searchOwners[2] : null,
    null,
  );
  retainAlive(searchOwners);
  throwIfError(errorOut);
  if (!list)
    return [];
  const records: SecretRecord[] = [];
  try {
    for (let node = list; node; node = listNextPointer(node)) {
      const retrievable = listDataPointer(node);
      if (!retrievable)
        continue;
      const attributes = libsecretLib().functions.secret_retrievable_get_attributes(retrievable);
      // NULL attributes must never reach g_hash_table_lookup/unref.
      if (!attributes) continue;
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
        const value = libsecretLib().functions.secret_retrievable_retrieve_secret_sync(
          retrievable,
          null,
          secretError,
        );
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
          } else {
            records.push({
              service: recordService,
              account: decodeUtf8(readCString(account), "account"),
              secret: copyExactBytes(length, (index) => nodeFfiMod().getUint8(secret, index)),
            });
          }
        } finally {
          libsecretLib().functions.secret_value_unref(value);
        }
      } finally {
        glibLib().functions.g_hash_table_unref(attributes);
      }
    }
  } finally {
    for (let node = list; node; node = listNextPointer(node)) {
      const retrievable = listDataPointer(node);
      if (retrievable)
        gobjectLib().functions.g_object_unref(retrievable);
    }
    glibLib().functions.g_list_free(list);
  }
  return records;
}

export const backend: LibsecretBindings = {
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
