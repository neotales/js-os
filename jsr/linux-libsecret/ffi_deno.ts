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
const deno = (globalThis as typeof globalThis & { Deno?: any }).Deno;

function requireDeno(): any {
  if (!deno || typeof deno.dlopen !== "function") {
    throw libsecretError("VAEL_UNSUPPORTED_RUNTIME", "Deno FFI is unavailable in this runtime.");
  }
  return deno;
}

type DenoLib = ReturnType<ReturnType<typeof requireDeno>["dlopen"]>;
let libsecretCache: DenoLib | undefined;
function libsecretLib(): DenoLib {
  if (libsecretCache !== undefined) return libsecretCache;
  assertAbi();
  libsecretCache = requireDeno().dlopen(
    "libsecret-1.so.0",
    {
      secret_schema_new: {
        parameters: ["buffer", "u32", "buffer", "u32", "buffer", "u32", "pointer"],
        result: "pointer",
      },
      secret_password_lookup_sync: {
        parameters: ["pointer", "pointer", "buffer", "buffer", "buffer", "buffer", "buffer", "pointer"],
        result: "pointer",
      },
      secret_password_store_sync: {
        parameters: ["pointer", "buffer", "buffer", "buffer", "pointer", "buffer", "buffer", "buffer", "buffer", "buffer", "pointer"],
        result: "i32",
      },
      secret_password_clear_sync: {
        parameters: ["pointer", "pointer", "buffer", "buffer", "buffer", "buffer", "buffer", "pointer"],
        result: "i32",
      },
      secret_password_search_sync: {
        parameters: ["pointer", "u32", "pointer", "buffer", "buffer", "buffer", "pointer"],
        result: "pointer",
      },
      secret_password_free: { parameters: ["pointer"], result: "void" },
    } as const,
  );
  return libsecretCache;
}
let glibCache: DenoLib | undefined;
function glibLib(): DenoLib {
  if (glibCache !== undefined) return glibCache;
  assertAbi();
  glibCache = requireDeno().dlopen(
    "libglib-2.0.so.0",
    {
      g_error_free: { parameters: ["pointer"], result: "void" },
      g_hash_table_lookup: { parameters: ["pointer", "buffer"], result: "pointer" },
      g_hash_table_unref: { parameters: ["pointer"], result: "void" },
      g_list_free: { parameters: ["pointer"], result: "void" },
    } as const,
  );
  return glibCache;
}
let gobjectCache: DenoLib | undefined;
function gobjectLib(): DenoLib {
  if (gobjectCache !== undefined) return gobjectCache;
  assertAbi();
  gobjectCache = requireDeno().dlopen(
    "libgobject-2.0.so.0",
    { g_object_unref: { parameters: ["pointer"], result: "void" } } as const,
  );
  return gobjectCache;
}
let gioCache: DenoLib | undefined;
let gioTried = false;
function gioLib(): DenoLib | undefined {
  if (gioTried) return gioCache;
  gioTried = true;
  assertAbi();
  try {
    gioCache = requireDeno().dlopen(
      "libgio-2.0.so.0",
      {
        g_cancellable_new: { parameters: [], result: "pointer" },
        g_cancellable_cancel: { parameters: ["pointer"], result: "void" },
      } as const,
    );
  } catch {
    gioCache = undefined;
  }
  return gioCache;
}
let listingCache: DenoLib | undefined;
function listingLib(): DenoLib {
  if (listingCache !== undefined) return listingCache;
  assertAbi();
  listingCache = requireDeno().dlopen(
    "libsecret-1.so.0",
    {
      secret_retrievable_get_attributes: { parameters: ["pointer"], result: "pointer" },
      secret_retrievable_retrieve_secret_sync: {
        parameters: ["pointer", "pointer", "buffer"],
        result: "pointer",
      },
      secret_value_get: { parameters: ["pointer", "buffer"], result: "pointer" },
      secret_value_unref: { parameters: ["pointer"], result: "void" },
    } as const,
  );
  return listingCache;
}

const encoder = new TextEncoder();
const runtime = "deno" as const;
let listSchema: SecretSchemaHandle | null = null;

function cstr(value: string): Uint8Array {
  const bytes = encoder.encode(value);
  const result = new Uint8Array(bytes.length + 1);
  result.set(bytes);
  return result;
}

function pointerValue(pointer: unknown): bigint {
  return BigInt(deno.UnsafePointer.value(pointer));
}

function nativePointer(handle: SecretSchemaHandle | SecretPasswordHandle): unknown {
  if (handle.runtime !== runtime || typeof handle.valueOf() !== "bigint")
    throw new TypeError("Libsecret handle belongs to a different runtime.");
  return deno.UnsafePointer.create(handle.valueOf() as bigint);
}

function cancellablePointer(handle: GCancellableHandle): unknown {
  prepareGCancellable(handle, runtime);
  if (typeof handle.valueOf() !== "bigint")
    throw new TypeError("GCancellable handle belongs to a different runtime.");
  return deno.UnsafePointer.create(handle.valueOf() as bigint);
}

function readCString(pointer: bigint): string {
  return new deno.UnsafePointerView(deno.UnsafePointer.create(pointer)).getCString();
}

function readCStringBytes(pointer: bigint): Uint8Array {
  const view = new deno.UnsafePointerView(deno.UnsafePointer.create(pointer));
  const bytes: number[] = [];
  for (let index = 0;; index++) {
    const value = view.getUint8(index);
    if (value === 0) return new Uint8Array(bytes);
    bytes.push(value);
  }
}

function readPointer(buffer: Uint8Array): bigint {
  return new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength).getBigUint64(0, true);
}

function readU64(view: InstanceType<typeof deno.UnsafePointerView>, offset: number): bigint {
  const low = view.getUint8(offset) | (view.getUint8(offset + 1) << 8) |
    (view.getUint8(offset + 2) << 16) | (view.getUint8(offset + 3) << 24);
  const high = view.getUint8(offset + 4) | (view.getUint8(offset + 5) << 8) |
    (view.getUint8(offset + 6) << 16) | (view.getUint8(offset + 7) << 24);
  return (BigInt(high >>> 0) << 32n) | BigInt(low >>> 0);
}

function listDataPointer(node: bigint): bigint {
  return readU64(new deno.UnsafePointerView(deno.UnsafePointer.create(node)), 0);
}

function listNextPointer(node: bigint): bigint {
  return readU64(new deno.UnsafePointerView(deno.UnsafePointer.create(node)), 8);
}

function throwIfError(errorOut: Uint8Array): void {
  const error = readPointer(errorOut);
  if (error === 0n)
    return;
  const messagePointer = readU64(new deno.UnsafePointerView(deno.UnsafePointer.create(error)), 8);
  const message = messagePointer === 0n ? "Unknown libsecret error" : readCString(messagePointer);
  glibLib().symbols.g_error_free(deno.UnsafePointer.create(error));
  throw new Error(message || "Unknown libsecret error");
}

function captureError(errorOut: LibsecretErrorHandle, errorStorage: Uint8Array): void {
  const error = readPointer(errorStorage);
  if (error === 0n)
    return;
  let message = "Unknown libsecret error";
  try {
    const messagePointer = readU64(new deno.UnsafePointerView(deno.UnsafePointer.create(error)), 8);
    message = messagePointer === 0n ? message : readCString(messagePointer);
  } finally {
    glibLib().symbols.g_error_free(deno.UnsafePointer.create(error));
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
  const value = libsecretLib().symbols.secret_schema_new(
    owners[0],
    flags,
    owners[1],
    attributeType1,
    owners[2],
    attributeType2,
    terminator,
  );
  retainAlive(owners);
  if (value === null)
    return null;
  return new SecretSchemaHandle(runtime, pointerValue(value));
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
  const value = libsecretLib().symbols.secret_password_lookup_sync(
    nativePointer(schema),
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
  if (value === null)
    return null;
  const pointer = pointerValue(value);
  let text: string;
  try {
    text = decodeUtf8(readCStringBytes(pointer), "secret");
  } catch (error) {
    libsecretLib().symbols.secret_password_free(deno.UnsafePointer.create(pointer));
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
    stored = libsecretLib().symbols.secret_password_store_sync(
      nativePointer(schema),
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
  const cleared = libsecretLib().symbols.secret_password_clear_sync(
    nativePointer(schema),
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
  libsecretLib().symbols.secret_password_free(nativePointer(password));
}

function cancellableNew(): GCancellableHandle {
  if (gioLib() === undefined)
    throw new Error("GIO is unavailable; install libgio-2.0 to use GCancellable operations.");
  const cancellable = gioLib()!.symbols.g_cancellable_new();
  if (cancellable === null)
    throw new Error("Failed to create GCancellable.");
  return new GCancellableHandle(runtime, pointerValue(cancellable));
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

function listSecretRecords(service?: string): SecretRecord[] {
  const width = 64 as const;
  const errorOut = new Uint8Array(8);
  const searchOwners = service === undefined ? [errorOut] : [errorOut, cstr("service"), cstr(service)];
  const list = libsecretLib().symbols.secret_password_search_sync(
    nativePointer(getListSchema()),
    2,
    null,
    searchOwners[0],
    searchOwners.length > 1 ? searchOwners[1] : null,
    searchOwners.length > 2 ? searchOwners[2] : null,
    null,
  );
  retainAlive(searchOwners);
  throwIfError(errorOut);
  if (list === null)
    return [];
  const listPointer = pointerValue(list);
  const records: SecretRecord[] = [];
  try {
    for (let node = listPointer; node !== 0n; node = listNextPointer(node)) {
      const retrievable = listDataPointer(node);
      if (retrievable === 0n)
        continue;
      const attributes = listingLib().symbols.secret_retrievable_get_attributes(
        deno.UnsafePointer.create(retrievable),
      );
      // NULL attributes must never reach g_hash_table_lookup/unref.
      if (attributes === null) continue;
      try {
        const accountName = cstr("account");
        const account = glibLib().symbols.g_hash_table_lookup(attributes, accountName);
        retainAlive([accountName]);
        const serviceName = cstr("service");
        const serviceAttr = glibLib().symbols.g_hash_table_lookup(attributes, serviceName);
        retainAlive([serviceName]);
        const recordService = serviceAttr !== null
          ? decodeUtf8(readCStringBytes(pointerValue(serviceAttr)), "service")
          : (service ?? "");
        if (account === null)
          continue;
        const accountPointer = pointerValue(account);
        const secretError = new Uint8Array(8);
        const value = listingLib().symbols.secret_retrievable_retrieve_secret_sync(
          deno.UnsafePointer.create(retrievable),
          null,
          secretError,
        );
        throwIfError(secretError);
        if (value === null)
          continue;
        try {
          const lengthBuffer = new Uint8Array(width / 8);
          const secret = listingLib().symbols.secret_value_get(value, lengthBuffer);
          const length = readGSize(lengthBuffer, 64);
          if (secret === null) {
            if (length !== 0)
              throw new Error("secret_value_get returned a null pointer with a non-zero length");
            records.push({ service: recordService, account: decodeUtf8(readCStringBytes(accountPointer), "account"), secret: new Uint8Array(0) });
          } else {
            const pointer = pointerValue(secret);
            const pointerView = new deno.UnsafePointerView(deno.UnsafePointer.create(pointer));
            records.push({
              service: recordService,
              account: decodeUtf8(readCStringBytes(accountPointer), "account"),
              secret: copyExactBytes(length, (index) => pointerView.getUint8(index)),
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
    for (let node = listPointer; node !== 0n; node = listNextPointer(node)) {
      const retrievable = listDataPointer(node);
      if (retrievable !== 0n)
        gobjectLib().symbols.g_object_unref(deno.UnsafePointer.create(retrievable));
    }
    glibLib().symbols.g_list_free(deno.UnsafePointer.create(listPointer));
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
