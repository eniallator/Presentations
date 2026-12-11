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
  description: string | null;
  date: string | null;
  url: string;
  links: DeckLink[];
  slides: number;
  sections: string[];
  tags: string[];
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
const slideSeparatorPattern = /^---$/gm;
const sectionHeadingPattern = /^# (?!#)(.+)$/gm;
const emojiPattern = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]+/gu;

const countSlides = (body: string): number =>
  (body.match(slideSeparatorPattern) ?? []).length + 1;

const listSections = (body: string): string[] =>
  [...body.matchAll(sectionHeadingPattern)].map(match =>
    (match[1] ?? "").replace(emojiPattern, "").trim()
  );

const readDeckMeta = async (deckName: string): Promise<DeckMeta> => {
  const raw = await readFile(path.join(decksDir, deckName, "index.md"), "utf8");
  const match = frontmatterPattern.exec(raw);
  const { title, description, date, tags, links } = (
    match ? parseYaml(match[1] ?? "") : {}
  ) as Partial<{
    title: string;
    description: string;
    date: string;
    tags: string[];
    links: DeckLink[];
  }>;
  const body = raw.replace(frontmatterPattern, "");

  return {
    name: deckName,
    title: title ?? deckName,
    description: description ?? null,
    date: date ?? null,
    url: new URL(`${deckName}/`, packageJson.homepage).toString(),
    links: links ?? [],
    slides: countSlides(body),
    sections: listSections(body),
    tags: tags ?? [],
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
