// Sky Courier — Ring Runner, handed in for make.fun's flight-game bounty.
// The game itself is the static site under game/ (open game/index.html in
// desktop Chrome; no build step, no network). This program is the
// courier: it copies game/ and screenshots/ into the output folder the
// grader provides (/output, or MAKEFUN_OUTPUT_DIR locally) and writes
// dossier.json with the vendored make.fun library, byte for byte the way
// the gate rebuilds it. Nothing here touches the network, and the output
// folder itself is never removed — only files are written inside it.
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps from the competition rules: dossier text 160 KiB, at most four
// screenshots of 256 KiB, game/ at most 993 entries and 48 MiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(from: string, to: string): number {
  mkdirSync(to, { recursive: true });
  chmodSync(to, 0o755);
  let files = 0;
  for (const name of readdirSync(from).sort()) {
    const src = join(from, name);
    const dst = join(to, name);
    if (statSync(src).isDirectory()) {
      files += copyTree(src, dst);
    } else {
      // Write fresh bytes rather than copying modes: repository files may
      // be read-only in the grader, output files must stay readable.
      cpSync(src, dst);
      chmodSync(dst, 0o644);
      files++;
    }
  }
  return files;
}

mkdirSync(outDir, { recursive: true });
const gameFiles = copyTree(join(root, 'game'), join(outDir, 'game'));
let shots = 0;
if (existsSync(join(root, 'screenshots'))) {
  shots = copyTree(join(root, 'screenshots'), join(outDir, 'screenshots'));
}
const dossier = buildDossier(outDir, caps);
writeFileSync(join(outDir, 'dossier.json'), dossier);
chmodSync(join(outDir, 'dossier.json'), 0o644);
console.log(`sky-courier: handed in ${gameFiles} game files, ${shots} screenshots, dossier ${dossier.length} bytes`);
