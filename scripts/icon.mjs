import { readFileSync, writeFileSync } from 'node:fs';

const [source, target] = process.argv.slice(2);
const png = readFileSync(source);
const header = Buffer.alloc(22);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
header.writeUInt16LE(1, 10);
header.writeUInt16LE(32, 12);
header.writeUInt32LE(png.length, 14);
header.writeUInt32LE(header.length, 18);
writeFileSync(target, Buffer.concat([header, png]));
