/** @internal Selects only verified elevation APIs exposed by Vael's accessor. */

/**
 * Returns the Vael native elevation method when the Vael capability accessor
 * explicitly grants `vael:os/user` (or, on Unix, `node:process` through Vael).
 *
 * Capability-denial rule: when a `getBuiltInModule` accessor is supplied, an
 * `undefined` result is an explicit denial. The global `process` host is
 * never consulted in that case, so a VaelJS native-only sandbox cannot be
 * bypassed through `process.getBuiltinModule`. The `processHost` parameter is
 * accepted only for source compatibility and is intentionally unused when
 * `getBuiltInModule` is present.
 */
export function vaelElevationMethod(
  getBuiltInModule?: (specifier: string) => unknown,
  _processHost?: { getBuiltinModule?: (specifier: string) => unknown },
): (() => boolean) | undefined {
  if (getBuiltInModule === undefined) return undefined;
  const nativeOsUser = getBuiltInModule?.("vael:os/user") as { isElevated?: () => boolean } | undefined;
  if (typeof nativeOsUser?.isElevated === "function")
    return () => nativeOsUser.isElevated!.call(nativeOsUser);

  const nativeOs = getBuiltInModule?.("vael:os") as { platform?: string } | undefined;
  if (
    nativeOs?.platform !== "linux" && nativeOs?.platform !== "darwin" &&
    nativeOs?.platform !== "freebsd" && nativeOs?.platform !== "netbsd" &&
    nativeOs?.platform !== "aix" && nativeOs?.platform !== "solaris" &&
    nativeOs?.platform !== "illumos" && nativeOs?.platform !== "android"
  )
    return undefined;
  const nodeProcess = getBuiltInModule?.("node:process") as { geteuid?: () => number } | undefined;
  if (typeof nodeProcess?.geteuid === "function")
    return () => nodeProcess!.geteuid!.call(nodeProcess) === 0;
  return undefined;
}
