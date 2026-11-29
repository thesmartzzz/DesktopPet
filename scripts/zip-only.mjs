import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { createWriteStream } from 'node:fs';
import archiver from 'archiver';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

const pkg = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf-8'));
const version = pkg.version;

const unpackedDir = join(projectRoot, 'dist', 'win-unpacked');
const zipPath = join(projectRoot, 'dist', `XXL-Desktop-Pet-${version}-x64-Portable.zip`);

if (!existsSync(unpackedDir)) {
  console.error(`missing ${unpackedDir}, run pnpm dist:portable first`);
  process.exit(1);
}

const output = createWriteStream(zipPath);
const archive = archiver('zip', { zlib: { level: 9 } });

output.on('close', () => {
  const mb = (archive.pointer() / 1024 / 1024).toFixed(1);
  console.log(`zip complete: ${zipPath} (${mb} MB)`);
});
archive.on('error', (err) => {
  console.error(err);
  process.exit(1);
});
archive.pipe(output);
archive.directory(unpackedDir, false);
archive.finalize();
