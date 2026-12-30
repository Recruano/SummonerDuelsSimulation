// Convierte el resultado de units-browser.js en data/units.json y en la tabla
// de comprobación tests/data/level40-wiki.json.
// Uso: node scripts/wiki/build-units.mjs <archivo-con-el-resultado>
import { writeFileSync } from 'node:fs';
import { readCapture, toId } from './read-capture.mjs';

const MOVES = { I: 'infantry', A: 'armored', C: 'cavalry', F: 'flying' };
const STATS = ['hp', 'atk', 'spd', 'def', 'res'];

/** "Fire Emblem: Three Houses" → "three-houses"; "Fire Emblem Heroes" → "heroes". */
const originId = (game) => toId(game.replace(/^Fire Emblem( Echoes)?:? /, '').replace('♯', ''));

const LEGENDARY = ['fire', 'water', 'earth', 'wind'];
const MYTHIC = ['light', 'dark', 'astra', 'anima'];

/** Penúltima columna: "fire 3 0 3 0 0" (legendario), "anima" (mítico) o "-". */
function blessing(text, page) {
  if (text === '-') return {};
  const [element, ...boosts] = text.split(' ');
  if (MYTHIC.includes(element) && boosts.length === 0) return { mythic: element };
  if (!LEGENDARY.includes(element) || boosts.length !== 5) throw new Error(`Legendario o mítico mal leído en ${page}: ${text}`);
  return { legendary: { element, boosts: Object.fromEntries(STATS.map((k, i) => [k, Number(boosts[i])]).filter(([, v]) => v > 0)) } };
}

const statsLine = (values) =>
  '{ ' + STATS.map((k, i) => `"${k}": ${values[i]}`).join(', ') + ' }';

const rows = readCapture(process.argv[2]).map((line) => line.split('|'));
const units = [];
const level40 = {};
const ids = new Set();
for (const [page, weapon, move, release, resplendent, base, growth, l40, flowerStep, duo, dancer, games, element, aided, vista] of rows) {
  const cut = page.indexOf(': ');
  if (cut < 0) throw new Error(`Página sin título: ${page}`);
  const id = toId(page);
  if (ids.has(id)) throw new Error(`id repetido: ${id}`);
  ids.add(id);
  if (!MOVES[move]) throw new Error(`Movimiento desconocido en ${page}: ${move}`);
  if (!['duo', 'harmonized', '-'].includes(duo)) throw new Error(`Falta la columna Duo/Harmonized de ${page}`);
  if (!['0', '1'].includes(dancer)) throw new Error(`Falta la columna de Sing o Dance de ${page}`);
  if (!['0', '1'].includes(aided)) throw new Error(`Falta la columna Aided de ${page}`);
  if (!['0', '1'].includes(vista)) throw new Error(`Falta la columna Vista de ${page}`);
  if (!games || !element) throw new Error(`Faltan los juegos de origen o la columna de legendarios de ${page}`);
  if (l40 === '-' || flowerStep === '-') throw new Error(`Falta la tabla de nivel 40 de ${page}`);
  units.push({
    id,
    name: page.slice(0, cut),
    title: page.slice(cut + 2),
    wikiPage: page,
    weaponType: weapon,
    moveType: MOVES[move],
    releaseDate: release,
    hasResplendent: resplendent === '1',
    ...(duo === '-' ? {} : { duo }),
    ...(dancer === '1' ? { dancer: true } : {}),
    ...(aided === '1' ? { aided: true } : {}),
    ...(vista === '1' ? { vista: true } : {}),
    origins: games.split(';').map(originId),
    ...blessing(element, page),
    baseStats: base.split(' ').map(Number),
    growthRates: growth.split(' ').map(Number),
  });
  level40[page] = [...l40.split(' ').map(Number), Number(flowerStep)];
}
units.sort((a, b) => a.wikiPage.localeCompare(b.wikiPage, 'en'));

const json =
  '[\n' +
  units
    .map((u) =>
      [
        '  {',
        ...['id', 'name', 'title', 'wikiPage', 'weaponType', 'moveType', 'releaseDate', 'hasResplendent', 'duo', 'dancer', 'aided', 'vista', 'origins', 'legendary', 'mythic'].filter((k) => k in u).map(
          (k) => `    "${k}": ${JSON.stringify(u[k])},`,
        ),
        `    "baseStats": ${statsLine(u.baseStats)},`,
        `    "growthRates": ${statsLine(u.growthRates)}`,
        '  }',
      ].join('\n'),
    )
    .join(',\n') +
  '\n]\n';
JSON.parse(json);
writeFileSync('data/units.json', json);

const sortedPages = Object.keys(level40).sort((a, b) => a.localeCompare(b, 'en'));
const table =
  '{\n' +
  sortedPages.map((p) => `  ${JSON.stringify(p)}: [${level40[p].join(', ')}]`).join(',\n') +
  '\n}\n';
writeFileSync('tests/data/level40-wiki.json', table);
console.log(`${units.length} unidades → data/units.json y tests/data/level40-wiki.json`);
