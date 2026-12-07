import { cp, mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

await mkdir('dist', { recursive: true });
await cp('online', 'dist', { recursive: true });
await cp('gift-tracker.js', join('dist', 'gift-tracker.js'));
await cp(join('node_modules', 'matter-js', 'build', 'matter.min.js'), join('dist', 'matter.js'));
await cp(join('node_modules', 'hls.js', 'dist', 'hls.min.js'), join('dist', 'hls.min.js'));
const files = (await readdir('gifts')).filter((name) => /^[a-f0-9]{32}(?:\.png)?~tplv-obj\.webp$/i.test(name));
if (!files.length) throw new Error('A gifts mappában nem találhatók ajándékképek.');
await mkdir(join('dist', 'gifts'), { recursive: true });
for (const name of files) await cp(join('gifts', name), join('dist', 'gifts', name));
await writeFile(join('dist', 'gift-manifest.json'), JSON.stringify(files));
console.log(`Online verzió elkészült: ${files.length} ajándékkép.`);
