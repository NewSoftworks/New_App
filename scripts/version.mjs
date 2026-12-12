import { readFileSync, writeFileSync } from 'node:fs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Usage: npm run version-to 1.2.3');

for (const file of ['package.json', 'package-lock.json', 'neutralino.config.json']) {
  const content = JSON.parse(readFileSync(file, 'utf8'));
  content.version = version;
  if (content.packages) content.packages[''].version = version;
  writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`);
}
writeFileSync('new.ver', `${version}\n`);
