import { cp, mkdir, readdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
for (const file of ['index.html', 'app.css', 'app.mjs', 'custodian.mjs', 'evaluator.mjs', 'crypto.mjs', 'model.mjs', 'reference.mjs', 'map.mjs', 'parcel.mjs', 'intro.mjs']) {
  await cp(file, 'dist/' + file);
}
for (const file of await readdir('public')) await cp('public/' + file, 'dist/' + file);
