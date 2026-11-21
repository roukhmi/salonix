import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(tsx?|css)$/.test(entry) ? [full] : [];
  });
}

/**
 * Physical-direction Tailwind utilities break the Arabic (RTL) layout. AGENTS.md requires the
 * logical ones (ms/me, ps/pe, start/end, text-start/end, border-s/e, rounded-s/e).
 */
const PHYSICAL = new RegExp(
  String.raw`(?<![\w-])-?(?:` +
    [
      String.raw`m[lr]-[\w.[\]/-]+`,
      String.raw`p[lr]-[\w.[\]/-]+`,
      String.raw`(?:left|right)-[\w.[\]/-]+`,
      String.raw`text-(?:left|right)`,
      String.raw`float-(?:left|right)`,
      String.raw`rounded-(?:[lr]|tl|tr|bl|br)(?:-[\w.[\]/-]+)?`,
      String.raw`border-[lr](?:-[\w.[\]/-]+)?`,
      String.raw`scroll-[mp][lr]-[\w.[\]/-]+`,
    ].join("|") +
    String.raw`)(?![\w-])`,
);

describe("RTL-safe styling", () => {
  it("uses no physical-direction utilities in class names", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, index) => {
        for (const match of line.matchAll(/(?:className=|cn\(|cva\(|")([^"]*)"/g)) {
          const classes = match[1] ?? "";
          const hit = PHYSICAL.exec(classes);
          if (hit) offenders.push(`${path.relative(SRC, file)}:${index + 1} ${hit[0]}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
