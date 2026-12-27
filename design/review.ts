import { localDefaults } from "../src/desktop/desktop-policy";
import { catalog } from "../src/shared/catalog";
import { brand } from "../src/shared/brand";
import { styles as tokens, svg, image } from "../ui/identity";
import { html } from "../ui/page";
import { marks, orbits, glyphs, icon } from "./marks";
import { defaults } from "../src/shared/limits";
import { join } from "node:path";
const dest = join(import.meta.dir, "../dist/review");
const pages = [
  "Pair",
  "Approve",
  "Choose",
  "Online",
  "Generating",
  "Paused",
  "Offline",
  "No engine",
  "Recovery",
  "Manual pairing",
  "Limits",
  "App key",
  "Startup",
  "Tray",
  "RoleCall",
  "Relay",
  "Identity",
];
const color = (role: string) =>
  tokens.split("--" + role + ": ")[1]!.split(";")[0]!;
const vector = (path: string[]) =>
  icon(path, 256)
    .replaceAll("var(--footlight)", color("brand"))
    .replace('aria-hidden="true"', `color="${color("paper")}"`);
const options = Object.entries({ ...marks, ...orbits }).map(([name, path]) => ({
  name,
  art: vector(path),
}));
const defaultMark = Object.keys(marks).length;
options.splice(defaultMark, 0, { name: brand.mark, art: svg });
const cards = options.map(
  ({ name, art }, i) =>
    `<button data-mark="${i}">${image(art, 86)}<strong>${name}</strong><span><b>${image(art, 30)}${brand.name}</b>${image(art, 16)}</span></button>`,
);
const style = await Bun.file(join(import.meta.dir, "review.css")).text();
const logic = (
  await Bun.file(join(import.meta.dir, "simulate.js")).text()
).replaceAll("%%name%%", brand.name);
const review = `<aside><small>${brand.publisher} / ${brand.name}</small><h2>Review room</h2><p>Offline wireframe<br>Sample data only</p><nav>${pages.map((name, i) => `${[0, 6, 10, 14, 16].includes(i) ? "<small>" + ({ 0: "Setup & sharing", 6: "Exceptions", 10: "Controls", 14: "Connections", 16: "Brand" } as Record<number, string>)[i] + "</small>" : ""}<button data-page="${i}">${name}</button>`).join("")}</nav></aside>
<div class="room"><div class="rail"><strong id="caption"></strong><button id="prev">Back</button><button id="nextPage">Next</button><button id="reset">Reset</button></div>
<section id="brand" hidden><small>IDENTITY / SELECT TO AUDITION</small><h1>${brand.name}</h1><p>${brand.mark} is the ${brand.name} logo. Select another mark to compare it in this preview.</p><div id="orbitBoard"><h2>Orbit studies</h2><div class="logos">${cards.slice(Object.keys(marks).length).join("")}</div></div><button id="return">Try on desktop</button><h2>Originals</h2><div class="logos">${cards.slice(0, Object.keys(marks).length).join("")}</div><h2>Footlights / ${brand.name}</h2><div class="logos">${Object.entries(
  glyphs,
)
  .map(([name, path]) => `<div>${icon(path, 38)}${name}</div>`)
  .join("")}</div></section>
<section id="other" hidden></section>`;
let source = html
  .replaceAll(' nonce="%%nonce%%"', "")
  .replace("<body>", "<body>" + review)
  .replace("</main>", "</main></div>")
  .replace("</style>", style + "</style>")
  .replace(" | Local models</title>", " / Review room</title>");
source = source
  .replace(
    '<script type="module">',
    () =>
      `<script>const launcherMs=${localDefaults.launcherMs},previewCatalog=${JSON.stringify(catalog)},defaultMark=${defaultMark},pages=${JSON.stringify(pages)},defaults=${JSON.stringify(defaults)},marks=${JSON.stringify(options.map(({ art }) => image(art, 30)))},relayGlyph=${JSON.stringify(icon(glyphs.Relay, 40))};${logic}</script><script type="module">`,
  )
  .replace(/history\.replaceState\([^;]+;/g, "")
  .replaceAll("sessionStorage", "previewStorage")
  .replace(
    "<head>",
    `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">`,
  );
await Bun.write(join(dest, brand.name + ".html"), source);
for (const { name, art } of [
  ...options,
  ...Object.entries(glyphs).map(([name, path]) => ({
    name,
    art: vector(path),
  })),
])
  await Bun.write(join(dest, name.replaceAll(" ", "-") + ".svg"), art);
