import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { marpCli } from "@marp-team/marp-cli";
import ejs from "ejs";
import { parse as parseYaml } from "yaml";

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
  thumbnailUrl: string;
  links: DeckLink[];
  slides: number;
  sections: string[];
  tags: string[];
}

const thumbnailsDir = "thumbnails";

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
    url: `./${deckName}/`,
    thumbnailUrl: `./${thumbnailsDir}/${deckName}.png`,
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

// Render each deck's first slide as a listing thumbnail named after its deck.
const deckNames = await listDeckNames();
for (const deckName of deckNames) {
  const thumbnailCode = await marpCli([
    "--image",
    "png",
    "--image-scale",
    "2",
    "--allow-local-files",
    path.join(decksDir, deckName, "index.md"),
    "-o",
    path.join(outDir, thumbnailsDir, `${deckName}.png`),
  ]);
  if (thumbnailCode !== 0) {
    throw new Error(
      `marp thumbnail for ${deckName} exited with code ${thumbnailCode}`
    );
  }
}

await buildCss();

await copyAssets(deckNames);

const decks = await Promise.all(deckNames.map(readDeckMeta));
await buildIndex(decks);
await buildDirectoryJson(decks);
