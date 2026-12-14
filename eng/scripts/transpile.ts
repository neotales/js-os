// Generate an npm package from a JSR module with dnt. The JSR tree is the source.
// Do not hand-edit os/npm.

import { emptyDir, build } from "jsr:@deno/dnt@0.44.0";
import { walk } from "jsr:@std/fs@1.0.19/walk";
import { join } from "jsr:@std/path@1.1.2";

const root = join(import.meta.dirname!, "../..");
const modules = [
  ["os", "darwin-keychain"],
  ["os", "is-elevated"],
  ["os", "linux-libsecret"],
  ["os", "win-cred"],
  ["os", "win-registry"],
] as const;

for (const [area, name] of modules) {
  await transpile(area, name);
}

async function transpile(area: string, name: string): Promise<void> {
  const source = join(root, area, "jsr", name);
  const outDir = join(root, area, "npm", name);
  const config = JSON.parse(await Deno.readTextFile(join(source, "deno.json"))) as {
    name: string;
    version: string;
    license?: string;
    exports: Record<string, string>;
  };
  const entryPoints = Object.entries(config.exports).map(([entryName, path]) => ({
    name: entryName,
    path,
  }));
  const mappings = await workspaceMappings(source);
  const configFile = await writeImportMap(area, name, mappings);
  await emptyDir(outDir);
  const previous = Deno.cwd();
  try {
    Deno.chdir(source);
    await build({
      entryPoints,
      outDir,
      declaration: "separate",
      esModule: true,
      scriptModule: false,
      skipSourceOutput: true,
      test: false,
      typeCheck: false,
      skipNpmInstall: true,
      packageManager: "pnpm",
      configFile,
      shims: { deno: false },
      package: {
        name: config.name,
        version: config.version,
        license: config.license ?? "MIT",
        type: "module",
        engines: { node: ">=22" },
        repository: {
          type: "git",
          url: "git+https://github.com/neotales/js-os.git",
          directory: `${area}/npm/${name}`,
        },
        keywords: runtimeKeywords(name),
        dependencies: workspaceDependencies(mappings),
        optionalDependencies: name === "is-elevated" ? { koffi: "^2.9.0" } : undefined,
      },
      async postBuild() {
        await Deno.copyFile(join(source, "README.md"), join(outDir, "README.md"));
        await Deno.copyFile(join(source, "LICENSE.md"), join(outDir, "LICENSE.md"));
        await Deno.copyFile(join(source, "logo.png"), join(outDir, "logo.png"));
        await rewriteConditionalExports(outDir);
      },
    });
  } finally {
    Deno.chdir(previous);
  }
  await removeNodeModules(outDir);
  console.log(`transpiled ${area}/${name}`);
}

async function workspaceMappings(source: string): Promise<Record<string, { name: string; version: string; subPath?: string }>> {
  const mappings: Record<string, { name: string; version: string; subPath?: string }> = {};
  for await (const entry of walk(source, { exts: [".ts"], includeDirs: false })) {
    if (entry.name.includes(".test.") || entry.name.includes("_test.")) continue;
    const text = await Deno.readTextFile(entry.path);
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("*") || trimmed.startsWith("//") || trimmed.startsWith("/*")) continue;
      const spec = trimmed.match(/from\s+["'](@neotales\/[^"']+)["']/);
      if (!spec) continue;
      const specifier = spec[1];
      if (mappings[specifier]) continue;
      const packageName = specifier.split("/").slice(0, 2).join("/");
      const subPath = specifier.slice(packageName.length + 1);
      if (!(await exportExists(packageName, subPath))) continue;
      const version = await packageVersion(packageName);
      mappings[specifier] = subPath
        ? { name: packageName, version, subPath }
        : { name: packageName, version };
    }
  }
  return mappings;
}

async function writeImportMap(
  area: string,
  name: string,
  mappings: Record<string, { name: string; version: string; subPath?: string }>,
): Promise<string | false> {
  if (Object.keys(mappings).length === 0) return false;
  const imports: Record<string, string> = {};
  for (const [specifier, mapping] of Object.entries(mappings)) {
    const target = mapping.subPath
      ? `npm:${mapping.name}@${mapping.version}/${mapping.subPath}`
      : `npm:${mapping.name}@${mapping.version}`;
    imports[specifier] = target;
  }
  const dir = join(root, ".build", "transpile");
  await Deno.mkdir(dir, { recursive: true });
  const file = join(dir, `${area}-${name}.json`);
  await Deno.writeTextFile(file, JSON.stringify({ imports }));
  return file;
}

function workspaceDependencies(
  mappings: Record<string, { name: string; version: string; subPath?: string }>,
): Record<string, string> | undefined {
  const dependencies: Record<string, string> = {};
  for (const mapping of Object.values(mappings)) {
    dependencies[mapping.name] = mapping.name.startsWith("@neotales/") ? "workspace:*" : mapping.version;
  }
  return Object.keys(dependencies).length ? dependencies : undefined;
}

function runtimeKeywords(name: string): string[] | undefined {
  if (name === "is-elevated") return ["is-elevated", "deno", "node", "bun", "ende", "workerd", "txiki"];
  if (name === "win-registry") return ["win-registry", "windows", "deno", "node", "bun", "txiki", "ffi"];
  if (name === "win-cred") return ["win-cred", "windows", "credentials", "deno", "node", "bun", "txiki", "ffi"];
  if (name === "darwin-keychain") return ["darwin-keychain", "macos", "keychain", "deno", "node", "bun", "txiki", "ffi"];
  if (name === "linux-libsecret") return ["linux-libsecret", "linux", "libsecret", "keyring", "deno", "node", "bun", "txiki", "ffi"];
  return undefined;
}

async function exportExists(packageName: string, subPath: string): Promise<boolean> {
  const module = packageName.slice("@neotales/".length);
  try {
    const json = JSON.parse(await Deno.readTextFile(join(root, "os", "jsr", module, "deno.json"))) as {
      exports?: Record<string, string>;
    };
    const key = subPath ? `./${subPath}` : ".";
    return Boolean(json.exports?.[key]);
  } catch {
    return false;
  }
}

async function packageVersion(packageName: string): Promise<string> {
  const module = packageName.slice("@neotales/".length);
  const manifest = join(root, "os", "jsr", module, "deno.json");
  try {
    const json = JSON.parse(await Deno.readTextFile(manifest)) as { version?: string };
    if (json.version) return json.version;
  } catch {
    // Fall through to the error below.
  }
  throw new Error(`no version for ${packageName}`);
}

/**
 * Rewrites the generated `package.json` `exports["."]` to the canonical
 * conditional form: `vael`/`bun`/`deno` before `node` (Bun and Deno both
 * match `node`, so `node` must not come first), then `import`/`default`
 * pointing at the universal bind-once `mod.js`. `types` is first in every
 * nested condition. Explicit subpaths (`./vael`, `./bun`, …) are preserved.
 */
async function rewriteConditionalExports(outDir: string): Promise<void> {
  const pkgPath = join(outDir, "package.json");
  const pkg = JSON.parse(await Deno.readTextFile(pkgPath)) as {
    exports?: Record<string, unknown>;
  };
  const entry = (types: string, defaultPath: string): Record<string, string> => ({
    types,
    default: defaultPath,
  });
  pkg.exports = {
    ...(pkg.exports ?? {}),
    ".": {
      vael: entry("./types/vael.d.ts", "./esm/vael.js"),
      bun: entry("./types/bun.d.ts", "./esm/bun.js"),
      deno: entry("./types/deno.d.ts", "./esm/deno.js"),
      node: entry("./types/node.d.ts", "./esm/node.js"),
      import: entry("./types/mod.d.ts", "./esm/mod.js"),
      default: entry("./types/mod.d.ts", "./esm/mod.js"),
    },
  };
  await Deno.writeTextFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
}

async function removeNodeModules(dir: string): Promise<void> {
  try {
    await Deno.remove(join(dir, "node_modules"), { recursive: true });
  } catch {
    // dnt did not install.
  }
}
