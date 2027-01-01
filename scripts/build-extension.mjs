// Assemble l'extension Chrome dans dist/extension.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url), out = new URL('dist/extension/', root);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const f of ['js', 'vendor', 'data', 'style.css', 'icon-16.png', 'icon-32.png', 'icon-48.png', 'icon-192.png', 'LICENSE']) await cp(new URL(f, root), new URL(f, out), { recursive: true });
for (const f of ['manifest.json', 'background.js']) await cp(new URL('extension/' + f, root), new URL(f, out));
// Le manifeste de l'application web n'a pas de sens dans une extension.
const html = await readFile(new URL('index.html', root), 'utf8');
await writeFile(new URL('index.html', out), html.replace('<link rel="manifest" href="manifest.json">\n', ''));
console.log('Extension prête dans dist/extension');
