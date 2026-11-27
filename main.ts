// Kestrel — Skies of Aurelia: the hand-in program.
//
// The game is this directory's game/ folder: plain static files that any static server can
// serve, desktop Chrome loads with no network request, and game/index.html opens directly.
// This program (Node 22, standard library only) copies game/ and screenshots/ into /output
// and writes /output/dossier.json with the kit's vendored builder, so the judge's dossier is
// always the one the library makes from the very bytes that were handed in.
//
// Run it outside the grader with MAKEFUN_OUTPUT_DIR standing in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the game locally to play it:
//   node serve.ts   (then open http://localhost:8080)

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps, as the gate states them: the text of the dossier, the number and size of
// the screenshots, and the size of game/ (993 entries, 48 MiB together, every path inside
// 1,000 bytes). Handing them to the builder makes an over-cap entry fail here, loudly,
// instead of at the gate.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function countFiles(directory) {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      const nested = countFiles(path);
      files += nested.files;
      bytes += nested.bytes;
    } else {
      files += 1;
      bytes += statSync(path).size;
    }
  }
  return { files, bytes };
}

if (!existsSync(join(here, 'game', 'index.html'))) {
  throw new Error('main.ts: game/index.html is missing — there is nothing to hand in.');
}

const gameSize = countFiles(join(here, 'game'));
if (gameSize.files > CAPS.game_max_files) {
  throw new Error(`main.ts: game/ holds ${gameSize.files} files, over the ${CAPS.game_max_files} cap.`);
}
if (gameSize.bytes > CAPS.game_max_bytes) {
  throw new Error(`main.ts: game/ is ${gameSize.bytes} bytes, over the ${CAPS.game_max_bytes} cap.`);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });

mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

writeFileSync(join(out, 'dossier.json'), buildDossier(out, CAPS));

console.log(
  `Kestrel handed in: game/ ${gameSize.files} files, ${(gameSize.bytes / 1024).toFixed(1)} KiB; `
  + `screenshots/ ${existsSync(join(here, 'screenshots')) ? readdirSync(join(here, 'screenshots')).length : 0} images; `
  + `dossier.json ${(statSync(join(out, 'dossier.json')).size / 1024).toFixed(1)} KiB -> ${out}`,
);
