import { readFile, mkdir, writeFile } from "node:fs/promises";

const page = await readFile(new URL("../../collections/extensions/canvas/agent-squirrel-16bit/squirrel.html", import.meta.url), "utf8");
const start = page.indexOf('<g class="main-front">');
const end = page.indexOf('<g class="main-profile">', start);
if (start < 0 || end < 0) throw new Error("Cannot find squirrel artwork");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="45 70 210 210" shape-rendering="crispEdges"><style>.season { display: none; }</style>${page.slice(start, end)}</svg>`;
await mkdir(new URL("./src-tauri/icons/", import.meta.url), { recursive: true });
await writeFile(new URL("./src-tauri/icons/source.svg", import.meta.url), svg);
