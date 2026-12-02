// VELVET APEX — make.fun entry program (Node 22, standard library only).
//
// The game is the static files in game/ beside this file. This program:
//   1. empties the output directory's contents (never the directory itself —
//      the grader bind-mounts it) and copies game/ and screenshots/ into it,
//   2. writes dossier.json there via the vendored make.fun library.
//
// Paths are anchored to this file, never the current working directory, so it
// runs the same from any cwd. Outside the grader, MAKEFUN_OUTPUT_DIR stands in
// for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---------------------------------------------------------------- staging

mkdirSync(out, { recursive: true });
for (const entry of readdirSync(out)) rmSync(join(out, entry), { recursive: true, force: true });

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
const shotsSrc = join(here, 'screenshots');
if (existsSync(shotsSrc)) cpSync(shotsSrc, join(out, 'screenshots'), { recursive: true });

// ---------------------------------------------------------------- dossier

// The scorer's caps, passed so this program fails only where the scorer would.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  for (const line of collectRefusals(out, caps)) console.error(line);
  console.error(`main.ts: buildDossier refused the dossier (${err.message})`);
  process.exitCode = 1;
}

// ---------------------------------------------------------------- refusals

/**
 * Every problem this entry would draw from the caps, one line each — buildDossier
 * itself stops at the first refusal, so we list them all before exiting.
 * Each line names the offending path and the cap it is over where a cap is
 * involved. Only directory listings and small stat reads; nothing is parsed.
 */
function collectRefusals(dir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  const fmt = (n: number): string => n.toLocaleString('en-US');

  // --- game/ tree: entry count, byte total, path lengths, index.html
  const gameDir = join(dir, 'game');
  const maxFiles = caps.game_max_files ?? Infinity;
  const maxBytes = caps.game_max_bytes ?? Infinity;
  const maxPath = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;

  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) {
    problems.push('game/: missing or not a directory (the game is a directory of static files)');
  } else {
    let entries = 0;
    let bytes = 0;
    const longPaths: string[] = [];
    const stack: string[] = [''];
    let indexBytes = -1;
    while (stack.length > 0) {
      const rel = stack.pop()!;
      const abs = rel === '' ? gameDir : join(gameDir, rel);
      for (const name of readdirSync(abs)) {
        const relPath = rel === '' ? name : `${rel}/${name}`;
        const absPath = join(abs, name);
        entries++;
        const pathBytes = Buffer.byteLength(relPath, 'utf8');
        if (pathBytes > maxPath) longPaths.push(`game/${relPath} — path is ${fmt(pathBytes)} bytes (max ${fmt(maxPath)})`);
        const st = lstatSync(absPath);
        if (st.isDirectory()) stack.push(relPath);
        else if (st.isFile()) {
          bytes += st.size;
          if (relPath === 'index.html') indexBytes = st.size;
        }
      }
    }
    if (entries > maxFiles) problems.push(`game/: ${fmt(entries)} files and directories (max ${fmt(maxFiles)})`);
    if (bytes > maxBytes) problems.push(`game/: files total ${fmt(bytes)} bytes (max ${fmt(maxBytes)})`);
    problems.push(...longPaths.slice(0, 5));
    if (indexBytes < 0) problems.push('game/index.html: missing — the game page must sit at game/index.html');
    else if (indexBytes > INDEX_HTML_MAX_BYTES) problems.push(`game/index.html: ${fmt(indexBytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
  }

  // --- screenshots/: count, bytes, format
  const shotDir = join(dir, 'screenshots');
  const shotMax = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const shotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!existsSync(shotDir) || !lstatSync(shotDir).isDirectory()) {
    problems.push('screenshots/: missing or not a directory');
  } else {
    const images = readdirSync(shotDir)
      .filter((n) => !n.startsWith('.') && statSync(join(shotDir, n)).isFile())
      .sort();
    if (images.length === 0) problems.push('screenshots/: holds no image (the first by name is the cover)');
    if (images.length > shotMax) problems.push(`screenshots/: ${fmt(images.length)} files (max ${fmt(shotMax)}): ${images.join(', ')}`);
    for (const name of images) {
      const size = statSync(join(shotDir, name)).size;
      if (size > shotBytes) problems.push(`screenshots/${name}: ${fmt(size)} bytes (max ${fmt(shotBytes)})`);
    }
  }

  return problems;
}
