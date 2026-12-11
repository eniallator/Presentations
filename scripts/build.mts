import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { marpCli } from "@marp-team/marp-cli";
import ejs from "ejs";
import { parse as parseYaml } from "yaml";

import packageJson from "../package.json" with { type: "json" };
import { buildCss } from "./cssbuild.mts";

const decksDir = "decks";
const outDir = "out";
const indexTemplate = path.join(
  import.meta.dirname,
  "..",
  "templates",
  "index.ejs"
);

interface DeckLink {
  text: string;
  url: string;
}

interface DeckMeta {
  name: string;
  title: string;
  date: string | null;
  url: string;
  links: DeckLink[];
}

const listDeckNames = async (): Promise<string[]> =>
  (await readdir(decksDir, { withFileTypes: true }))
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name);

const copyAssets = async (deckNames: string[]) => {
  const deckJobs = deckNames.map(async (deckName: string) => {
    const deckDir = path.join(decksDir, deckName);
    const deckOutDir = path.join(outDir, deckName);
    await mkdir(deckOutDir, { recursive: true });

    const files = (await readdir(deckDir, { withFileTypes: true })).filter(
      entry => entry.isFile() && !entry.name.endsWith(".md")
    );

    await Promise.all(
      files.map(file =>
        cp(path.join(deckDir, file.name), path.join(deckOutDir, file.name))
      )
    );
  });

  await Promise.all(deckJobs);
};

const frontmatterPattern = /^---\n([\s\S]*?)\n---/;

const readDeckMeta = async (deckName: string): Promise<DeckMeta> => {
  const raw = await readFile(path.join(decksDir, deckName, "index.md"), "utf8");
  const match = frontmatterPattern.exec(raw);
  const { title, date, links } = (
    match ? parseYaml(match[1] ?? "") : {}
  ) as Partial<{
    title: string;
    date: string;
    links: DeckLink[];
  }>;

  return {
    name: deckName,
    title: title ?? deckName,
    date: date ?? null,
    url: new URL(`${deckName}/`, packageJson.homepage).toString(),
    links: links ?? [],
  };
};

const buildIndex = async (decks: DeckMeta[]) => {
  const html = await ejs.renderFile(indexTemplate, { decks });
  await writeFile(path.join(outDir, "index.html"), html);
};

const buildDirectoryJson = async (decks: DeckMeta[]) => {
  await writeFile(
    path.join(outDir, "index.json"),
    JSON.stringify(decks, null, 2)
  );
};

const exitCode = await marpCli(["--html", "-I", decksDir, "-o", outDir]);
if (exitCode !== 0) throw new Error(`marp exited with code ${exitCode}`);

await buildCss();

const deckNames = await listDeckNames();
await copyAssets(deckNames);

const decks = await Promise.all(deckNames.map(readDeckMeta));
await buildIndex(decks);
await buildDirectoryJson(decks);
