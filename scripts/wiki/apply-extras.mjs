// Completa el catálogo con lo que la tabla Skills no trae: qué skills no son
// para bastones, cuáles existen también como Sacred Seal, de qué clase es
// cada asistencia (por página; las que no salen, "other") y qué unidades de
// data/units.json llevan cada skill exclusiva.
// Uso, después de build-units.mjs y build-skills.mjs: node scripts/wiki/apply-extras.mjs [captura]
// Con una captura nueva de extras-browser.js actualiza también extras.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { readCapture } from './read-capture.mjs';

const EXTRAS = 'scripts/wiki/extras.json';
if (process.argv[2]) {
  const { noStaff, seals, assists, owners } = readCapture(process.argv[2]);
  // Una entrada por línea, para poder comparar una versión con otra.
  const lines = (value) => (Array.isArray(value) ? value.map((v) => JSON.stringify(v)) : Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`));
  const block = (value) => (Array.isArray(value) ? `[\n  ${lines(value).join(',\n  ')}\n ]` : `{\n  ${lines(value).join(',\n  ')}\n }`);
  writeFileSync(EXTRAS, `{\n${Object.entries({ noStaff, seals, assists, owners }).map(([k, v]) => ` "${k}": ${block(v)}`).join(',\n')}\n}\n`);
}
const { noStaff, seals, assists, owners } = JSON.parse(readFileSync(EXTRAS, 'utf8'));
const unitIds = new Map(JSON.parse(readFileSync('data/units.json', 'utf8')).map((u) => [u.wikiPage, u.id]));
const staffless = new Set(noStaff);
const seal = new Set(seals);
const COLORS = ['red', 'blue', 'green', 'colorless'];
const NOT_STAFF = ['red-sword', 'blue-lance', 'green-axe', ...['bow', 'dagger', 'tome', 'breath', 'beast'].flatMap((w) => COLORS.map((c) => `${c}-${w}`))];

const count = { sinBaston: 0, todas: 0, sellos: 0, asistencias: 0, exclusivas: 0 };
/** Páginas que llevan una exclusiva y no son una unidad de data/units.json: enemigos o unidades por importar. */
const notUnits = new Set();
for (const file of ['weapons', 'assists', 'specials', 'a', 'b', 'c', 'seals', 'x', 'captain']) {
  const path = `data/catalog/skills/${file}.json`;
  const list = JSON.parse(readFileSync(path, 'utf8'));
  for (const s of list) {
    if (s.canUseWeapon === null) {
      const level = /(\d)$/.exec(s.name)?.[1];
      if (staffless.has(s.wikiPage) || staffless.has(`${s.wikiPage}#${level}`)) {
        s.canUseWeapon = NOT_STAFF;
        count.sinBaston++;
      } else {
        delete s.canUseWeapon;
        count.todas++;
      }
    }
    if (file === 'assists') {
      const kinds = assists[s.wikiPage] ?? ['other'];
      s.assistKind = kinds.length === 1 ? kinds[0] : kinds;
      count.asistencias++;
    }
    if (s.exclusive) {
      const pages = owners[`${s.wikiPage}|${s.name}`];
      if (!pages) throw new Error(`${s.id} es exclusiva y no se sabe de quién: falta una captura nueva de extras-browser.js`);
      s.owners = pages.flatMap((page) => unitIds.get(page) ?? (notUnits.add(page), []));
      count.exclusivas++;
    }
    if (['a', 'b', 'c'].includes(file) && seal.has(s.name)) {
      s.sacredSeal = true;
      count.sellos++;
    }
  }
  writeFileSync(path, '[\n' + list.map((e) => '  ' + JSON.stringify(e)).join(',\n') + '\n]\n');
}
console.log(count);
console.log(`Llevan alguna exclusiva y no están en data/units.json: ${[...notUnits].join(', ')}`);
