// Copies the extension into a folder for Firefox, which also gets permission to talk to the folder helper.
//   node scripts/firefox.js <folder>
import fs from 'node:fs';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '..');
const to = path.resolve(process.argv[2]);
for (const f of fs.readdirSync(repo)) {
  if (/^(icons|LICENSE|.*\.(js|html|css))$/.test(f)) fs.cpSync(path.join(repo, f), path.join(to, f), { recursive: true });
}
const manifest = JSON.parse(fs.readFileSync(path.join(repo, 'manifest.json')));
manifest.permissions.push('nativeMessaging');
delete manifest.background.service_worker;
fs.writeFileSync(path.join(to, 'manifest.json'), JSON.stringify(manifest, null, 2));
