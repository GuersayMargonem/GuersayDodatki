// Ustawia numer wersji (i opcjonalnie repozytorium) w nagłówku panel.user.js i na panelu (src/core.js).
//   node release.js 4.1.1
//   node release.js 4.1.0 login/repo
const fs = require('fs');
const path = require('path');

const [version, repo] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version || '') || (repo && !/^[\w-]+\/[\w.-]+$/.test(repo))) {
    console.error('Użycie: node release.js 4.1.0 [login/repo]');
    process.exit(1);
}
const file = path.join(__dirname, 'panel.user.js');
let s = fs.readFileSync(file, 'utf8');
if (repo) {
    s = s.replace(/(raw\.githubusercontent\.com\/)[^/\s]+\/[^/\s]+/g, (_, a) => a + repo)
        .replace(/(cdn\.jsdelivr\.net\/gh\/)[^/\s]+\/[^@\s]+/g, (_, a) => a + repo);
}
s = s.replace(/(@version\s+)\S+/, (_, a) => a + version)
    .replace(/(cdn\.jsdelivr\.net\/gh\/[^@\s]+@)[^/\s]+/g, (_, a) => a + version);
fs.writeFileSync(file, s);
if (repo) {
    const upd = path.join(__dirname, 'src', 'update.js');
    fs.writeFileSync(upd, fs.readFileSync(upd, 'utf8').replace(/(raw\.githubusercontent\.com\/)[^/\s]+\/[^/\s]+/g, (_, a) => a + repo));
}
const core = path.join(__dirname, 'src', 'core.js');
fs.writeFileSync(core, fs.readFileSync(core, 'utf8').replace(/(const VERSION = ')[^']*/, (_, a) => a + version));
console.log(s.match(/^\/\/ @(version|updateURL|downloadURL|require).*$/gm).join('\n'));
if (s.includes('LOGIN/REPO')) console.log('\nUWAGA: w linkach nadal jest LOGIN/REPO – podaj swoje repozytorium jako drugi argument.');
else console.log(`\nWyślij pliki na GitHub i od razu utwórz tag ${version}.`);
