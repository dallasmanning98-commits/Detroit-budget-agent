import { access, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Plugin } from "vite";

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

export function sites(): Plugin {
  let root = process.cwd();

  return {
    name: "sites",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      root = config.root;
    },
    async closeBundle() {
      const outputDirectory = resolve(root, "dist", ".openai");
      const hostingConfig = resolve(root, ".openai", "hosting.json");
      const drizzleSource = resolve(root, "drizzle");
      const serverIndex = resolve(root, "dist", "server", "index.mjs");
      const serverIndexCompat = resolve(root, "dist", "server", "index.js");

      await rm(outputDirectory, { recursive: true, force: true });
      await mkdir(outputDirectory, { recursive: true });

      if (await exists(hostingConfig)) {
        await cp(hostingConfig, resolve(outputDirectory, "hosting.json"));
      }
      if (await exists(drizzleSource)) {
        await cp(drizzleSource, resolve(outputDirectory, "drizzle"), {
          recursive: true,
        });
      }
      if ((await exists(serverIndex)) && !(await exists(serverIndexCompat))) {
        const entrypoint = await readFile(serverIndex, "utf8");
        const workerEntrypoint = entrypoint
          .replace(
            "createRequire(import.meta.url)",
            'createRequire("file:///dist/server/index.js")',
          )
          .replace(
            "export { _virtual_vinext_rsc_entry_default as default, generateStaticParamsMap };",
            [
              "const __sitesVinextHandler = _virtual_vinext_rsc_entry_default;",
              "const __sitesWorkerEntrypoint = {",
              "  fetch(request, env, ctx) {",
              "    return __sitesVinextHandler(request, ctx);",
              "  },",
              "};",
              "export { __sitesWorkerEntrypoint as default, generateStaticParamsMap };",
            ].join("\n"),
          );
        await writeFile(serverIndexCompat, workerEntrypoint);
      }
    },
  };
}
