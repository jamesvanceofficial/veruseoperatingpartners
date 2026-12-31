// Lets `node --test` run the pure TypeScript modules directly: resolves
// "@/..." and imports without a file extension the way Next does.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const src = new URL("../src/", import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    const base = specifier.startsWith("@/") ? new URL(specifier.slice(2), src) : /^\.\.?\//.test(specifier) ? new URL(specifier, context.parentURL) : null;
    if (base) for (const ext of [".ts", ".tsx"]) if (existsSync(fileURLToPath(base) + ext)) return next(base.href + ext, context);
    // Next resolves this one without the extension; Node doesn't.
    return next(specifier === "next/server" ? "next/server.js" : specifier, context);
  },
});
