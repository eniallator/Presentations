import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { browserslistToTargets, transform } from "lightningcss";

import rawTargets from "./targets.json" with { type: "json" };

const targets = browserslistToTargets(
  rawTargets.map(({ browser, version }) => `${browser} ${version}`),
);

const stylesFile = path.join(
  import.meta.dirname,
  "templates",
  "styles.css",
);
const outFile = path.join("out", "static", "css", "styles.min.css");

export const buildCss = async () => {
  const contents = await readFile(stylesFile);
  const { code } = transform({
    filename: stylesFile,
    code: contents,
    minify: true,
    targets,
  });

  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, code);
};
