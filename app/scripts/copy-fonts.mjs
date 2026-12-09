// Copia i font (Oswald e Barlow) da node_modules dentro www/fonts, così l'app funziona anche offline.
import { mkdirSync, copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const out = "www/fonts";
mkdirSync(out, { recursive: true });
const files = [
  ["@fontsource/oswald/files/oswald-latin-500-normal.woff2", "oswald-500.woff2"],
  ["@fontsource/oswald/files/oswald-latin-700-normal.woff2", "oswald-700.woff2"],
  ["@fontsource/barlow/files/barlow-latin-400-normal.woff2", "barlow-400.woff2"],
  ["@fontsource/barlow/files/barlow-latin-600-normal.woff2", "barlow-600.woff2"],
  ["@fontsource/barlow/files/barlow-latin-600-italic.woff2", "barlow-600-italic.woff2"]
];
for (const [src, dst] of files) {
  const p = join("node_modules", src);
  if (existsSync(p)) copyFileSync(p, join(out, dst));
  else console.warn("Font non trovato:", p);
}
console.log("Font copiati in", out);
