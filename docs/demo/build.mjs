// Builds the demo GIFs. Usage: node docs/demo/build.mjs [scene-id]
// Also writes <id>.mp4 with voice-over when audio/<id>.m4a exists (run voiceover.py first).
// Needs Google Chrome (set CHROME to override the path) and ffmpeg on PATH. No npm dependencies.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const SCENES = createRequire(import.meta.url)('./scenes.js');
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const only = process.argv[2];
const page = pathToFileURL(join(dir, 'demo.html')).href;
const work = mkdtempSync(join(tmpdir(), 'pocket-pixel-demo-'));

for (const scene of SCENES.filter((s) => !only || s.id === only)) {
  const lines = [];
  const pngs = [];
  scene.steps.forEach((step, i) => {
    const png = join(work, `${scene.id}-${i}.png`);
    // --allow-file-access-from-files lets demo.html edit the mock iframes (the "new transaction" row).
    execFileSync(
      chrome,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--allow-file-access-from-files',
        '--force-device-scale-factor=1',
        '--window-size=390,844',
        '--virtual-time-budget=4000',
        `--screenshot=${png}`,
        `${page}#${scene.id}/${i}`,
      ],
      { stdio: 'ignore' },
    );
    lines.push(`file '${png}'`, `duration ${step.ms / 1000}`);
    pngs.push(png);
  });
  lines.push(lines[lines.length - 2]); // concat needs the last file repeated for its duration to count
  const list = join(work, `${scene.id}.txt`);
  writeFileSync(list, lines.join('\n'));
  const out = join(dir, `${scene.id}.gif`);
  execFileSync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    list,
    '-vf',
    'fps=10,split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
    '-loop',
    '0',
    out,
  ]);
  console.log(out);
}

