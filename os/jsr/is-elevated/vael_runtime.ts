/** @internal Selects only verified elevation APIs exposed by Vael's accessor. */
export function vaelElevationMethod(
  getBuiltInModule: (specifier: string) => unknown,
): (() => boolean) | undefined {
  const nativeOsUser = getBuiltInModule("vael:os/user") as { isElevated?: () => boolean } | undefined;
  if (typeof nativeOsUser?.isElevated === "function")
    return () => nativeOsUser.isElevated!.call(nativeOsUser);

  const nativeOs = getBuiltInModule("vael:os") as { platform?: string } | undefined;
  if (nativeOs?.platform === "windows")
    return undefined;
  const nodeProcess = getBuiltInModule("node:process") as { geteuid?: () => number } | undefined;
  if (typeof nodeProcess?.geteuid === "function")
    return () => nodeProcess.geteuid!.call(nodeProcess) === 0;
  return undefined;
}
