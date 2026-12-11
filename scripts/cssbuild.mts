import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import browserslist from "browserslist";
import { browserslistToTargets, transform } from "lightningcss";

import packageJson from "../package.json" with { type: "json" };

const targets = browserslistToTargets(browserslist(packageJson.browserslist));

const stylesFile = path.join(
  import.meta.dirname,
  "..",
  "templates",
  "styles.css"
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
