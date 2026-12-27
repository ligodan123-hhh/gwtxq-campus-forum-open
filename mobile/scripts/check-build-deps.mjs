import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expo55BuildProfile } from './expo55-build-deps-profile.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function verifyExpo55(root) {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  if (!lock.packages || lock.lockfileVersion !== 3) throw new Error('SDK 55 lock must describe the reviewed frozen dependency graph');
  const packages = new Map();
  const verified = new Set();
  for (const entry of expo55BuildProfile) {
    // Expo can consume a nested CLI/config package while an unrelated version
    // is hoisted at the root. Follow each reviewed consumer's real resolution.
    const parent = entry.from ? packages.get(entry.from) : join(root, 'package.json');
    if (!parent) throw new Error(`Unsupported SDK 55 build dependency consumer: ${entry.from}`);
    const file = createRequire(parent).resolve(`${entry.name}/package.json`);
    const packageRoot = dirname(file);
    const lockKey = relative(root, packageRoot).replaceAll('\\', '/');
    if (isAbsolute(lockKey) || !lockKey.startsWith('node_modules/') || lockKey.split('/').includes('..')) {
      throw new Error(`Unsupported SDK 55 build dependency outside this project: ${entry.name}`);
    }
    const actual = JSON.parse(readFileSync(file, 'utf8')).version;
    if (actual !== entry.version) throw new Error(`Unsupported SDK 55 build dependency ${entry.name}: expected ${entry.version}, received ${actual}`);
    const frozen = lock.packages[lockKey];
    if (frozen?.version !== entry.version || frozen?.integrity !== entry.integrity || frozen?.link) {
      throw new Error(`SDK 55 lock version/integrity mismatch: ${entry.name}`);
    }
    for (const [name, digest] of Object.entries(entry.files)) {
      const source = join(packageRoot, name);
      const hash = createHash('sha256').update(readFileSync(source)).digest('hex');
      if (hash !== digest) throw new Error(`Unrecognized SDK 55 build dependency contents: ${entry.name}/${name}`);
      verified.add(source);
    }
    packages.set(entry.name, file);
  }
  return { sdk: 55, changed: 0, verified: verified.size };
}

export function checkBuildDeps({ root = projectRoot, check = false } = {}) {
  const version = JSON.parse(readFileSync(join(root, 'node_modules', 'expo', 'package.json'), 'utf8')).version;
  const sdk = typeof version === 'string' && /^55\.\d+\.\d+$/.test(version) ? Number(version.split('.')[0]) : null;
  if (sdk === 55) return verifyExpo55(resolve(root));
  throw new Error(`Unsupported Expo build dependency profile: ${version}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.slice(2).some(argument => argument !== '--check')) throw new Error('Usage: node scripts/check-build-deps.mjs [--check]');
    const result = checkBuildDeps({ check: process.argv.includes('--check') });
    console.log(`Expo SDK ${result.sdk} build dependencies: ${result.verified} files verified, ${result.changed} patched.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
