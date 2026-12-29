import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import gifenc from 'gifenc';
import { PNG } from 'pngjs';

const { GIFEncoder, applyPalette, quantize } = gifenc;

const run = (command, args, env = {}) => {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

await mkdir('public/icons', { recursive: true });
await mkdir('docs/assets', { recursive: true });

for (const size of [16, 32, 48, 128]) {
  const png = new PNG({ width: size, height: size });
  const radius = size * 0.22;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const edgeX = Math.min(x, size - 1 - x);
      const edgeY = Math.min(y, size - 1 - y);
      const corner = edgeX < radius && edgeY < radius;
      const dx = radius - edgeX;
      const dy = radius - edgeY;
      const inside = !corner || dx * dx + dy * dy <= radius * radius;
      const offset = (y * size + x) * 4;
      const play =
        x > size * 0.38 && x < size * 0.7 && Math.abs(y - size * 0.5) < (x - size * 0.34) * 0.72;
      const color = play ? [217, 242, 111] : [23, 63, 53];
      png.data[offset] = color[0];
      png.data[offset + 1] = color[1];
      png.data[offset + 2] = color[2];
      png.data[offset + 3] = inside ? 255 : 0;
    }
  }
  await writeFile(`public/icons/icon-${size}.png`, PNG.sync.write(png));
}

run('pnpm', ['build:test']);
run('pnpm', ['test:e2e'], { CAPTURE_ASSETS: '1' });

const framePaths = ['guide', 'ask', 'quiz', 'transcript', 'lyrics'].map(
  (name) => `docs/assets/${name}.png`,
);
const frames = await Promise.all(
  framePaths.map(async (file) => PNG.sync.read(await readFile(file))),
);
const { width, height } = frames[0];
if (frames.some((frame) => frame.width !== width || frame.height !== height)) {
  throw new Error('Demo frames must have identical dimensions.');
}
const gif = GIFEncoder();
for (const frame of [...frames, ...frames]) {
  const palette = quantize(frame.data, 128);
  gif.writeFrame(applyPalette(frame.data, palette), width, height, {
    palette,
    delay: 2_000,
    repeat: 0,
  });
}
gif.finish();
await writeFile('docs/assets/demo.gif', gif.bytes());
console.log('Generated icons, five screenshots, and a 20-second credential-free demo GIF.');
