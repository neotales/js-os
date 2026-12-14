import {
  GCancellableHandle,
  type LibsecretBindings,
  LibsecretErrorHandle,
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

type Pointer = number;
interface LibsecretLibrary {
  symbols: {
    secret_schema_new(...args: unknown[]): Pointer | null;
    secret_password_lookup_sync(...args: unknown[]): Pointer | null;
    secret_password_store_sync(...args: unknown[]): number;
    secret_password_clear_sync(...args: unknown[]): number;
    secret_password_search_sync(...args: unknown[]): Pointer | null;
    secret_password_free(pointer: Pointer): void;
  };
}
interface ListingLibrary {
  symbols: {
    secret_retrievable_get_attributes(pointer: Pointer): Pointer | null;
    secret_retrievable_retrieve_secret_sync(...args: unknown[]): Pointer | null;
    secret_value_get(...args: unknown[]): Pointer | null;
    secret_value_unref(pointer: Pointer): void;
  };
}
interface GlibLibrary {
  symbols: {
    g_error_free(pointer: Pointer): void;
    g_hash_table_lookup(...args: unknown[]): Pointer | null;
    g_hash_table_unref(pointer: Pointer): void;
    g_list_free(pointer: Pointer): void;
  };
}
interface GioLibrary {
  symbols: {
    g_cancellable_new(): Pointer | null;
    g_cancellable_cancel(pointer: Pointer): void;
  };
}
interface GobjectLibrary {
  symbols: { g_object_unref(pointer: Pointer): void };
}
interface BunFfiModule {
  dlopen(name: "libsecret-1.so.0", symbols: object): LibsecretLibrary;
  dlopen(name: "libglib-2.0.so.0", symbols: object): GlibLibrary;
  dlopen(name: "libgio-2.0.so.0", symbols: object): GioLibrary;
  dlopen(name: "libgobject-2.0.so.0", symbols: object): GobjectLibrary;
  ptr(value: Uint8Array): Pointer;
  read: {
    u8(pointer: Pointer, offset: number): number;
    ptr(pointer: Pointer, offset: number): Pointer | null;
    u64(pointer: Pointer, offset: number): bigint;
  };
}

// Fail closed before loading native code: every operation parses 64-bit
// little-endian GError and pointer structures. The gate runs inside the lazy
// library factories below, before the first dlopen, so merely importing this
// module on a 32-bit or big-endian host never throws.
function assertAbi(): void {
  requireLibsecretAbi(detectPointerWidth(), detectEndianness());
}

let ffiCache: BunFfiModule | undefined;
function bunFfiMod(): BunFfiModule {
  if (ffiCache !== undefined) return ffiCache;
  const proc = (globalThis as { process?: { getBuiltinModule?: (s: string) => unknown } }).process;
  const mod = proc?.getBuiltinModule?.("bun:ffi") as BunFfiModule | undefined;
  if (!mod || typeof mod.dlopen !== "function") {
    throw libsecretError("VAEL_UNSUPPORTED_RUNTIME", "Unable to load bun:ffi. Run this backend in Bun.");
  }
  ffiCache = mod;
  return mod;
}
function bunPtr(value: Uint8Array): Pointer {
  return bunFfiMod().ptr(value);
}
function bunRead(): BunFfiModule["read"] {
  return bunFfiMod().read;
}

let libsecretCache: LibsecretLibrary | undefined;
function libsecretLib(): LibsecretLibrary {
  if (libsecretCache !== undefined) return libsecretCache;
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
let listingCache: ListingLibrary | undefined;
function listingLib(): ListingLibrary {
  if (listingCache !== undefined) return listingCache;
  assertAbi();
  listingCache = bunFfiMod().dlopen("libsecret-1.so.0", {
    secret_retrievable_get_attributes: { args: ["ptr"], returns: "ptr" },
    secret_retrievable_retrieve_secret_sync: { args: ["ptr", "ptr", "ptr"], returns: "ptr" },
    secret_value_get: { args: ["ptr", "ptr"], returns: "ptr" },
    secret_value_unref: { args: ["ptr"], returns: "void" },
  }) as unknown as ListingLibrary;
  return listingCache;
}
let glibCache: GlibLibrary | undefined;
function glibLib(): GlibLibrary {
  if (glibCache !== undefined) return glibCache;
  assertAbi();
  glibCache = bunFfiMod().dlopen("libglib-2.0.so.0", {
    g_error_free: { args: ["ptr"], returns: "void" },
    g_hash_table_lookup: { args: ["ptr", "ptr"], returns: "ptr" },
    g_hash_table_unref: { args: ["ptr"], returns: "void" },
    g_list_free: { args: ["ptr"], returns: "void" },
  });
  return glibCache;
}
let gioCache: GioLibrary | undefined;
let gioTried = false;
function gioLib(): GioLibrary | undefined {
  if (gioTried) return gioCache;
  gioTried = true;
  assertAbi();
  try {
    gioCache = bunFfiMod().dlopen("libgio-2.0.so.0", {
      g_cancellable_new: { args: [], returns: "ptr" },
      g_cancellable_cancel: { args: ["ptr"], returns: "void" },
    });
  } catch {
    gioCache = undefined;
  }
  return gioCache;
}
let gobjectCache: GobjectLibrary | undefined;
function gobjectLib(): GobjectLibrary {
  if (gobjectCache !== undefined) return gobjectCache;
  assertAbi();
  gobjectCache = bunFfiMod().dlopen("libgobject-2.0.so.0", {
    g_object_unref: { args: ["ptr"], returns: "void" },
  });
  return gobjectCache;
}
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const runtime = "bun" as const;

function cstr(value: string): Uint8Array {
  const bytes = encoder.encode(value);
  const result = new Uint8Array(bytes.length + 1);
  result.set(bytes);
  return result;
}

function readCString(pointer: Pointer): Uint8Array {
  const bytes: number[] = [];
  for (let index = 0;; index++) {
    const value = bunRead().u8(pointer, index);
    if (value === 0)
      return new Uint8Array(bytes);
    bytes.push(value);
  }
}

function schemaPointer(handle: SecretSchemaHandle): Pointer {
  const pointer = handle.valueOf();
  if (handle.runtime !== runtime || typeof pointer !== "number")
    throw new TypeError("Secret schema handle belongs to a different runtime.");
  return pointer;
}

function passwordPointer(handle: SecretPasswordHandle): Pointer {
  const pointer = handle.valueOf();
  if (handle.runtime !== runtime || typeof pointer !== "number")
    throw new TypeError("Secret password handle belongs to a different runtime.");
  return pointer;
}

function cancellablePointer(handle: GCancellableHandle): Pointer {
  prepareGCancellable(handle, runtime);
  const pointer = handle.valueOf();
  if (typeof pointer !== "number")
    throw new TypeError("GCancellable handle belongs to a different runtime.");
  return pointer;
}

function captureError(errorOut: LibsecretErrorHandle, errorStorage: Uint8Array): void {
  const error = new DataView(errorStorage.buffer, errorStorage.byteOffset, errorStorage.byteLength)
    .getBigUint64(0, true);
  if (error === 0n)
    return;
  const pointer = Number(error) as Pointer;
  let message = "Unknown libsecret error";
  try {
    const messagePointer = bunRead().ptr(pointer, 8);
    message = messagePointer === null ? message : decoder.decode(readCString(messagePointer));
  } finally {
    glibLib().symbols.g_error_free(pointer);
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
  const pointer = libsecretLib().symbols.secret_schema_new(
    bunPtr(owners[0]),
    flags,
    bunPtr(owners[1]),
    attributeType1,
    bunPtr(owners[2]),
    attributeType2,
    terminator,
  );
  retainAlive(owners);
  return pointer === null ? null : new SecretSchemaHandle(runtime, pointer);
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
  const owners = [
    errorStorage,
    cstr(attributeName1),
    cstr(attributeValue1),
    cstr(attributeName2),
    cstr(attributeValue2),
  ];
  const pointer = libsecretLib().symbols.secret_password_lookup_sync(
    schemaPointer(schema),
    cancellable === null ? null : cancellablePointer(cancellable),
    bunPtr(owners[0]),
    bunPtr(owners[1]),
    bunPtr(owners[2]),
    bunPtr(owners[3]),
    bunPtr(owners[4]),
    terminator,
  );
  retainAlive(owners);
  captureError(errorOut, errorStorage);
  if (pointer === null) return null;
  let text: string;
  try {
    text = decodeUtf8(readCString(pointer), "secret");
  } catch (error) {
    libsecretLib().symbols.secret_password_free(pointer);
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
  let stored: number;
  try {
    stored = libsecretLib().symbols.secret_password_store_sync(
      schemaPointer(schema),
      bunPtr(owners[0]),
      bunPtr(owners[1]),
      bunPtr(owners[2]),
      cancellable === null ? null : cancellablePointer(cancellable),
      bunPtr(owners[3]),
      bunPtr(owners[4]),
      bunPtr(owners[5]),
      bunPtr(owners[6]),
      bunPtr(owners[7]),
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
  const owners = [
    errorStorage,
    cstr(attributeName1),
    cstr(attributeValue1),
    cstr(attributeName2),
    cstr(attributeValue2),
  ];
  const cleared = libsecretLib().symbols.secret_password_clear_sync(
    schemaPointer(schema),
    cancellable === null ? null : cancellablePointer(cancellable),
    bunPtr(owners[0]),
    bunPtr(owners[1]),
    bunPtr(owners[2]),
    bunPtr(owners[3]),
    bunPtr(owners[4]),
    terminator,
  );
  retainAlive(owners);
  captureError(errorOut, errorStorage);
  return Boolean(cleared);
}

function secretPasswordFree(password: SecretPasswordHandle): void {
  libsecretLib().symbols.secret_password_free(passwordPointer(password));
}

function cancellableNew(): GCancellableHandle {
  if (gioLib() === undefined)
    throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
  const pointer = gioLib()!.symbols.g_cancellable_new();
  if (pointer === null)
    throw new Error("Failed to create GCancellable.");
  return new GCancellableHandle(runtime, pointer);
}

function cancellableCancel(cancellable: GCancellableHandle): void {
  if (gioLib() === undefined)
    throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
  gioLib()!.symbols.g_cancellable_cancel(cancellablePointer(cancellable));
}

function cancellableRelease(cancellable: GCancellableHandle): void {
  if (gioLib() === undefined)
    throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
  const pointer = cancellablePointer(cancellable);
  releaseGCancellable(cancellable, runtime);
  gobjectLib().symbols.g_object_unref(pointer);
}

let listSchema: SecretSchemaHandle | null = null;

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
    if (schema === null) throw new Error("Failed to create libsecret schema.");
    listSchema = schema;
  }
  return listSchema;
}

function listDataPointer(node: Pointer): Pointer | null {
  return bunRead().ptr(node, 0);
}

function listNextPointer(node: Pointer): Pointer | null {
  return bunRead().ptr(node, 8);
}

function listSecretRecords(service?: string): SecretRecord[] {
  const width = 64 as const;
  const errorOut = new LibsecretErrorHandle();
  prepareLibsecretError(errorOut, runtime);
  const errorStorage = new Uint8Array(8);
  const owners = service === undefined ? [] : [cstr("service"), cstr(service)];
  const list = libsecretLib().symbols.secret_password_search_sync(
    schemaPointer(getListSchema()),
    2,
    null,
    bunPtr(errorStorage),
    owners.length === 0 ? null : bunPtr(owners[0]),
    owners.length === 0 ? null : bunPtr(owners[1]),
    null,
  );
  retainAlive(owners);
  captureError(errorOut, errorStorage);
  const error = errorOut.error();
  if (error !== null) throw error;
  if (list === null) return [];
  const records: SecretRecord[] = [];
  try {
    for (let node: Pointer | null = list; node !== null; node = listNextPointer(node)) {
      const retrievable = listDataPointer(node);
      if (retrievable === null) continue;
      const attributes = listingLib().symbols.secret_retrievable_get_attributes(retrievable);
      if (attributes === null) continue;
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
        if (account === null) continue;
        const secretError = new Uint8Array(8);
        const value = listingLib().symbols.secret_retrievable_retrieve_secret_sync(
          retrievable,
          null,
          bunPtr(secretError),
        );
        captureError(errorOut, secretError);
        const secretFailure = errorOut.error();
        if (secretFailure !== null) throw secretFailure;
        if (value === null) continue;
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
          } else {
            records.push({
              service: recordService,
              account: decodeUtf8(readCString(account), "account"),
              secret: copyExactBytes(length, (index) => bunRead().u8(secret, index)),
            });
          }
        } finally {
          listingLib().symbols.secret_value_unref(value);
        }
      } finally {
        glibLib().symbols.g_hash_table_unref(attributes);
      }
    }
  } finally {
    for (let node: Pointer | null = list; node !== null; node = listNextPointer(node)) {
      const retrievable = listDataPointer(node);
      if (retrievable !== null) gobjectLib().symbols.g_object_unref(retrievable);
    }
    glibLib().symbols.g_list_free(list);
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
