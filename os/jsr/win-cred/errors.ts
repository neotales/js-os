/**
 * Coded errors for the Windows Credential Manager vault API.
 *
 * @module @neotales/win-cred
 * @internal
 */

/**
 * Error thrown by Credential Manager vault API operations, with a machine-readable `code`.
 *
 * @example
 * ```ts
 * import { WinCredError } from "@neotales/win-cred";
 *
 * const error = new WinCredError("VAEL_EXAMPLE", "example failure");
 * console.log(error.code);
 * ```
 */
export class WinCredError extends Error {
  /** Machine-readable `VAEL_WIN32_*` error code. */
  readonly code: string;
  /** Windows status code that produced this error, when applicable. */
  readonly status: number | undefined;
/**
 * Creates a {@linkcode WinCredError}.
 *
 * @param code Machine-readable error code, e.g. `"VAEL_WIN32_NOT_FOUND"`.
 * @param message Human-readable error message.
 * @param options Standard `ErrorOptions` (such as `cause`) plus an optional Windows `status` code.
 * @example
 * ```ts
 * import { WinCredError } from "@neotales/win-cred";
 *
 * const error = new WinCredError("VAEL_EXAMPLE", "example failure", { cause: new Error("root cause") });
 * console.log(error.message);
 * ```
 */
  constructor(code: string, message: string, options?: ErrorOptions & { status?: number }) {
    super(message, options);
    this.name = "WinCredError";
    this.code = code;
    this.status = options?.status;
  }
}

/** Creates a {@linkcode WinCredError}. @internal */
export function winCredError(
  code: string,
  message: string,
  options?: ErrorOptions & { status?: number },
): WinCredError {
  return new WinCredError(code, message, options);
}

/** Attaches a `VAEL_WIN32_*` code to an existing error object. @internal */
export function withCode<T extends Error>(error: T, code: string): T {
  Object.defineProperty(error, "code", { value: code, enumerable: true, configurable: true });
  return error;
}
