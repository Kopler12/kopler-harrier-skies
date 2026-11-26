// main.ts — the entry program for Harrier Skies.
// Node 22, standard library only. It gathers game/ and screenshots/ from
// this repository into the output directory and writes dossier.json with
// make.fun's own builder (vendor/makefun-game.ts), so the dossier the scorer
// rebuilds is byte-identical to the one handed in.

import { cpSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const gameDir = join(repoRoot, 'game');
const shotsDir = join(repoRoot, 'screenshots');

for (const [label, dir] of [['game', gameDir], ['screenshots', shotsDir]] as const) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    throw new Error(`main.ts: expected a ${label}/ directory beside main.ts, missing at ${dir}`);
  }
}

// Start from a clean output directory so stale files never leak in.
mkdirSync(outDir, { recursive: true });
cpSync(gameDir, join(outDir, 'game'), { recursive: true });
cpSync(shotsDir, join(outDir, 'screenshots'), { recursive: true });

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);

const gameBytes = statSync(join(outDir, 'game', 'index.html')).size;
console.log(`Harrier Skies dossier written: ${join(outDir, 'dossier.json')} (${dossier.length} bytes)`);
console.log(`game/index.html: ${gameBytes} bytes; output: ${outDir}`);
