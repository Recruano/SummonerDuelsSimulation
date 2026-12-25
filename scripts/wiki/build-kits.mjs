// Skills de serie de cada unidad → data/catalog/kits.json.
// Uso, después de build-units.mjs y build-skills.mjs: node scripts/wiki/build-kits.mjs <captura de kits-browser.js>
// Falla si falta una unidad, si una skill no está en el catálogo o si hay dos para la misma ranura.
import { readFileSync, writeFileSync } from 'node:fs';
import { readCapture } from './read-capture.mjs';

const SLOTS = { weapon: ['weapon', 'weapons'], assist: ['assist', 'assists'], special: ['special', 'specials'], passivea: ['a', 'a'], passiveb: ['b', 'b'], passivec: ['c', 'c'], passivex: ['x', 'x'] };
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));

const ids = new Map();
for (const [category, [, file]] of Object.entries(SLOTS)) {
  for (const s of json(`data/catalog/skills/${file}.json`)) ids.set(`${category}|${s.wikiPage}|${s.name}`, s.id);
}

const captured = readCapture(process.argv[2]);
const problems = [];
const kits = json('data/units.json').map(({ id, wikiPage }) => {
  const kit = {};
  if (!captured[wikiPage]) problems.push(`${wikiPage}: no está en la captura`);
  for (const key of captured[wikiPage] ?? []) {
    const slot = SLOTS[key.split('|')[0]]?.[0];
    const skill = ids.get(key);
    if (!slot || !skill) problems.push(`${wikiPage}: "${key}" no está en el catálogo`);
    else if (kit[slot]) problems.push(`${wikiPage}: dos skills en la ranura ${slot} (${kit[slot]} y ${skill})`);
    else kit[slot] = skill;
  }
  const ordered = Object.values(SLOTS).flatMap(([slot]) => (kit[slot] ? [[slot, kit[slot]]] : []));
  return `  ${JSON.stringify(id)}: ${JSON.stringify(Object.fromEntries(ordered))}`;
});
if (problems.length > 0) {
  console.error(problems.slice(0, 40).join('\n'));
  console.error(`${problems.length} problemas: no se escribió nada`);
  process.exit(1);
}
writeFileSync('data/catalog/kits.json', `{\n${kits.join(',\n')}\n}\n`);
console.log(`${kits.length} unidades`);
