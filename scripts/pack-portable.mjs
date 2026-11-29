import { execSync } from 'node:child_process';
import { existsSync, rmSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import archiver from 'archiver';
import { createWriteStream } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

function run(cmd, opts = {}) {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { cwd: projectRoot, stdio: 'inherit', ...opts });
}

function readVersion() {
  const pkg = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf-8'));
  return pkg.version;
}

async function zipDir(srcDir, outFile) {
  return new Promise((resolvePromise, rejectPromise) => {
    const output = createWriteStream(outFile);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => {
      const mb = (archive.pointer() / 1024 / 1024).toFixed(1);
      console.log(`\n  zip complete: ${outFile} (${mb} MB)`);
      resolvePromise();
    });
    archive.on('error', rejectPromise);
    archive.pipe(output);
    archive.directory(srcDir, false);
    archive.finalize();
  });
}

function findRcedit() {
  const cache = join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache');
  if (!existsSync(cache)) return null;
  const stack = [cache];
  while (stack.length > 0) {
    const dir = stack.pop();
    let entries;
    try {
      entries = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of entries) {
      const full = join(dir, name);
      let s;
      try {
        s = statSync(full);
      } catch {
        continue;
      }
      if (s.isDirectory()) stack.push(full);
      else if (name.toLowerCase() === 'rcedit-x64.exe') return full;
    }
  }
  return null;
}

function applyExeMetadata(exePath, version) {
  const rcedit = findRcedit();
  const icon = resolve(projectRoot, 'build', 'icon.ico');
  if (!rcedit) {
    console.log('\n  [warn] rcedit not found, skipping icon + version metadata');
    return;
  }
  if (!existsSync(icon)) {
    console.log('\n  [warn] build/icon.ico missing, skipping icon');
  }
  console.log(`\n  applying exe metadata via ${rcedit}`);
  const args = [
    ...(existsSync(icon) ? [['--set-icon', icon]] : []),
    ['--set-version-string', 'ProductName', 'XXL Desktop Pet'],
    ['--set-version-string', 'FileDescription', 'XXL Desktop Pet'],
    ['--set-version-string', 'CompanyName', 'XXL Team'],
    ['--set-version-string', 'LegalCopyright', 'Copyright (c) 2026 XXL Team'],
    ['--set-file-version', version],
    ['--set-product-version', version],
  ];
  for (const flags of args) {
    try {
      execSync(`"${rcedit}" "${exePath}" ${flags.map((f) => `"${f}"`).join(' ')}`, { stdio: 'inherit' });
    } catch (err) {
      console.log(`  [warn] rcedit ${flags[0]} failed: ${err.message}`);
    }
  }
}

async function main() {
  const version = readVersion();
  const distDir = join(projectRoot, 'dist');
  const unpackedDir = join(distDir, 'win-unpacked');
  const zipPath = join(distDir, `XXL-Desktop-Pet-${version}-x64-Portable.zip`);

  console.log(`=== XXL Desktop Pet portable packager v${version} ===`);

  if (existsSync(distDir)) {
    console.log(`  cleaning ${distDir}`);
    rmSync(distDir, { recursive: true, force: true });
  }
  mkdirSync(distDir, { recursive: true });

  run('pnpm build');

  process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
  process.env.WIN_CSC_LINK = '';

  try {
    run('electron-builder --win --dir --config electron-builder.yml');
  } catch (err) {
    if (!existsSync(join(unpackedDir, 'XXL Desktop Pet.exe'))) {
      throw new Error(`electron-builder failed and win-unpacked not produced: ${err.message}`);
    }
    console.log('\n  [warn] electron-builder post-processing failed (network / rcedit), but win-unpacked is ready. Continuing with manual zip.');
  }

  const exePath = join(unpackedDir, 'XXL Desktop Pet.exe');
  if (!existsSync(exePath)) {
    throw new Error(`win-unpacked exe missing: ${exePath}`);
  }
  console.log(`\n  unpacked exe: ${exePath}`);

  applyExeMetadata(exePath, version);

  console.log(`\n  zipping ${unpackedDir} → ${zipPath}`);
  await zipDir(unpackedDir, zipPath);

  console.log(`\n=== done ===`);
  console.log(`  portable zip: ${zipPath}`);
  console.log(`  unpacked dir: ${unpackedDir}`);
  console.log(`\n  distribute either the .zip or the whole win-unpacked/ folder.`);
  console.log(`  end users double-click "XXL Desktop Pet.exe" — no install required.`);
}

main().catch((err) => {
  console.error('\n[FATAL]', err);
  process.exit(1);
});
