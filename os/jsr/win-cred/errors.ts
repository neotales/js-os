/**
 * Coded errors for the Windows Credential Manager vault API.
 *
 * @module @neotales/win-cred
 * @internal
 */

/** Error thrown by Credential Manager operations, with a machine-readable `code`. */
export class WinCredError extends Error {
  readonly code: string;
  readonly status: number | undefined;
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
