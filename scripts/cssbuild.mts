import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import browserslist from "browserslist";
import { browserslistToTargets, transform } from "lightningcss";

import packageJson from "../package.json" with { type: "json" };

const targets = browserslistToTargets(browserslist(packageJson.browserslist));

const replaceBlockRegex =
  /\/\*\s*var-replace-start\s*\*\/.*?\/\*\s*var-replace-end\s*\*\//is;
const replaceItemRegex =
  /(?<match>--[^\s:]+)\s*:\s*(?<replace>[^\s;][^;]*?)\s*;/g;
const commentsRegex = /\/\*.*?\*\//g;

const findLookups = (block: string) => {
  const lookups = new Map(
    [...block.matchAll(replaceItemRegex)].flatMap(({ groups }) =>
      groups?.match != null && groups.replace != null
        ? [[groups.match, groups.replace] as const]
        : []
    )
  );
  const names = [...lookups.keys()].join("|");
  return {
    regex: new RegExp(String.raw`var\(\s*(${names})\s*\)`, "g"),
    lookups,
  };
};

const preprocessReplacements = (contents: string): string => {
  const block = replaceBlockRegex.exec(contents);
  if (block == null) return contents;

  const { regex, lookups } = findLookups(
    block[0].replaceAll(commentsRegex, "")
  );

  const resolve = (name: string): string => {
    const value = lookups.get(name);
    if (value == null) throw new Error(`Unknown css variable "${name}"`);
    return value.replaceAll(regex, (_match, nested: string) => resolve(nested));
  };
  lookups.forEach((_value, name) => resolve(name));

  return preprocessReplacements(
    (
      contents.slice(0, block.index) +
      contents.slice(block.index + block[0].length)
    ).replaceAll(regex, (_match, name: string) => resolve(name))
  );
};

const stylesFile = path.join(
  import.meta.dirname,
  "..",
  "templates",
  "styles.css"
);
const outFile = path.join("out", "static", "css", "styles.min.css");

export const buildCss = async () => {
  const contents = await readFile(stylesFile, "utf8");
  const { code } = transform({
    filename: stylesFile,
    code: Buffer.from(preprocessReplacements(contents)),
    minify: true,
    targets,
  });

  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, code);
};
