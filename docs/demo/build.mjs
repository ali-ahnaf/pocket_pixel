// Builds the demo GIFs. Usage: node docs/demo/build.mjs [scene-id] [--no-gif]
// Also writes out/<id>.mp4 with voice-over when out/audio/<id>.m4a exists (run voiceover.py first).
// --no-gif skips the GIF. The MP4 still needs the audio, so without it nothing is written.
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
const noGif = process.argv.includes('--no-gif');
const only = process.argv.slice(2).find((a) => !a.startsWith('--'));
const page = pathToFileURL(join(dir, 'demo.html')).href;
const work = mkdtempSync(join(tmpdir(), 'pocket-pixel-demo-'));

// --allow-file-access-from-files lets demo.html edit the mock iframes (the "new transaction" row).
const shot = (png, hash) =>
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
      `${page}#${hash}`,
    ],
    { stdio: 'ignore' },
  );

for (const scene of SCENES.filter((s) => !only || s.id === only)) {
  const lines = [];
  const pngs = [];
  scene.steps.forEach((step, i) => {
    const png = join(work, `${scene.id}-${i}.png`);
    shot(png, `${scene.id}/${i}`);
    lines.push(`file '${png}'`, `duration ${step.ms / 1000}`);
    pngs.push(png);
  });
  lines.push(lines[lines.length - 2]); // concat needs the last file repeated for its duration to count
  const list = join(work, `${scene.id}.txt`);
  writeFileSync(list, lines.join('\n'));
  if (!noGif) {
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

  const audio = join(dir, 'out', 'audio', `${scene.id}.m4a`);
  if (existsSync(audio)) {
    // Step lengths are stretched by voiceover.py so each spoken line fits.
    const ms = JSON.parse(readFileSync(join(dir, 'out', 'audio', 'timings.json'), 'utf8'))[scene.id];
    // A step with `anim: true` gets one screenshot per 0.1 s (demo.html reads the frame number from the hash). The GIF keeps its still.
    const mp4List = pngs.flatMap((png, i) => {
      if (!scene.steps[i].anim) return [`file '${png}'`, `duration ${ms[i] / 1000}`];
      const n = Math.ceil(ms[i] / 100);
      return Array.from({ length: n }, (_, k) => {
        const frame = join(work, `${scene.id}-${i}-${k}.png`);
        shot(frame, `${scene.id}/${i}/${k}`);
        return [`file '${frame}'`, `duration ${k === n - 1 ? (ms[i] - k * 100) / 1000 : 0.1}`];
      }).flat();
    });
    mp4List.push(mp4List[mp4List.length - 2]);
    const listMp4 = join(work, `${scene.id}-voice.txt`);
    writeFileSync(listMp4, mp4List.join('\n'));
    const mp4 = join(dir, 'out', `${scene.id}.mp4`);
    execFileSync('ffmpeg', [
      '-y',
      '-v',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listMp4,
      '-i',
      audio,
      '-vf',
      'fps=30,format=yuv420p',
      '-c:v',
      'libx264',
      '-crf',
      '20',
      '-c:a',
      'copy',
      '-shortest',
      '-movflags',
      '+faststart',
      mp4,
    ]);
    console.log(mp4);
  }
}
