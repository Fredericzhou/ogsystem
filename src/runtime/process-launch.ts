import { extname } from "node:path";

/**
 * Windows command launchers are commonly exposed as .cmd/.bat shims. Native
 * executables do not need a shell and should keep argument boundaries intact.
 * A bare command keeps the historical Windows lookup behavior for installed
 * launcher shims; callers that resolved a concrete .exe get shell:false.
 */
export function defaultShellForCommand(command: string): boolean {
  if (process.platform !== "win32") return false;
  const extension = extname(command).toLowerCase();
  return extension === "" || extension === ".cmd" || extension === ".bat";
}

export function shellForCommand(command: string, requested?: boolean): boolean {
  return requested ?? defaultShellForCommand(command);
}
