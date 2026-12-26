// Convierte el resultado de skills-browser.js en el catálogo de skills
// (data/catalog/skills/*.json). Solo datos de la base de datos de la wiki; las
// descripciones propias están aparte (data/catalog/descriptions/) y este script
// no las toca.
// Uso: node scripts/wiki/build-skills.mjs <archivo-con-el-resultado>
import { mkdirSync, writeFileSync } from 'node:fs';
import { readCapture, toId } from './read-capture.mjs';

const FILES = {
  weapon: 'weapons',
  assist: 'assists',
  special: 'specials',
  passivea: 'a',
  passiveb: 'b',
  passivec: 'c',
  sacredseal: 'seals',
  passivex: 'x',
  captain: 'captain',
};
const CATEGORY = {
  weapon: 'weapon',
  assist: 'assist',
  special: 'special',
  passivea: 'a',
  passiveb: 'b',
  passivec: 'c',
  sacredseal: 'seal',
  passivex: 'x',
  captain: 'captain',
};
const STATS = ['hp', 'atk', 'spd', 'def', 'res'];
const ALL_WEAPONS = 24;
const ALL_MOVES = 4;

/** Stats fijos que la tabla de la wiki deja en blanco y se leyeron en la página de la skill. */
const STAT_FIXES = { 'armored-flames': { hp: 7 } };

/**
 * Errores de la tabla de la wiki (leídos en la página el 2026-12-23): lo que hay
 * que sumar a los stats del arma y de sus refinados.
 * - Flower of Ease y Renowned Bow: su Atk no llega a su poder.
 *   TODO(verificar) con una ficha real cuál de los dos números es el bueno.
 * - Elena's Staff: el texto y la tabla de efectos dicen Res +3, no Spd +3.
 */
const STAT_CORRECTIONS = {
  'flower-of-ease': { atk: 2 },
  'renowned-bow': { atk: 1 },
  'elenas-staff': { spd: -3, res: 3 },
};

const kebab = (s) => s.toLowerCase().replace(/\s+/g, '-');

function statModifiers(text) {
  if (!text) return undefined;
  const values = text.split(',').map(Number);
  const out = {};
  STATS.forEach((k, i) => {
    if (values[i]) out[k] = values[i];
  });
  return Object.keys(out).length ? out : undefined;
}

function corrected(stats, id) {
  const add = STAT_CORRECTIONS[id];
  if (!add) return stats;
  return Object.fromEntries(STATS.map((k) => [k, (stats?.[k] ?? 0) + (add[k] ?? 0)]).filter(([, v]) => v !== 0));
}

const rows = readCapture(process.argv[2]);
const base = rows.filter((s) => !s.r);
const refines = rows.filter((s) => s.r);

// id: el nombre en kebab-case; si el nombre se repite, la página; si también
// se repite la página, el WikiName (único en la wiki).
const count = (key) => {
  const m = new Map();
  for (const s of base) m.set(key(s), (m.get(key(s)) ?? 0) + 1);
  return m;
};
const byName = count((s) => toId(s.name));
const byPage = count((s) => toId(s.page));
const idOf = (s) =>
  byName.get(toId(s.name)) === 1 ? toId(s.name) : byPage.get(toId(s.page)) === 1 ? toId(s.page) : toId(s.wn);

const effectiveness = (text) => text.split(',').map((x) => x.trim());
const entries = new Map();
for (const s of base) {
  const id = idOf(s);
  if (entries.has(id)) throw new Error(`id repetido: ${id}`);
  if (!FILES[s.c]) throw new Error(`Categoría desconocida en ${s.wn}: ${s.c}`);
  const isSpecial = s.c === 'special';
  const entry = {
    id,
    name: s.name,
    wikiPage: s.page,
    category: CATEGORY[s.c],
    exclusive: s.x === 1,
    // null: la tabla de la wiki lo deja en blanco (hay que leer la página).
    // Sin el campo: todas las armas.
    canUseWeapon: s.cw.length === 0 ? null : s.cw.length === ALL_WEAPONS ? undefined : s.cw.map(kebab),
    canUseMove: s.cm.length === 0 || s.cm.length === ALL_MOVES ? undefined : s.cm.map(kebab),
    might: s.mt,
    range: s.rng,
    cooldown: isSpecial ? s.cd : undefined,
    specialCooldownChange: !isSpecial && s.cd ? s.cd : undefined,
    statModifiers: corrected(statModifiers(s.sm) ?? STAT_FIXES[id], id),
    effectiveAgainst: s.eff ? effectiveness(s.eff) : undefined,
    refines: undefined,
  };
  entries.set(id, { entry, row: s });
}

// Refinados: van dentro de su arma (misma página y mismo nombre).
const baseByKey = new Map([...entries.values()].map(({ entry, row }) => [`${row.page}|${row.name}`, entry]));
let orphans = 0;
for (const r of refines) {
  const owner = baseByKey.get(`${r.page}|${r.name}`);
  if (!owner) {
    orphans++;
    continue;
  }
  const refine = {
    path: r.r,
    might: r.mt !== owner.might ? r.mt : undefined,
    statModifiers: corrected(statModifiers(r.sm), owner.id),
    // Unas pocas armas solo aceleran el Special o son efectivas al refinarlas.
    specialCooldownChange: (r.cd ?? 0) !== (owner.specialCooldownChange ?? 0) ? (r.cd ?? 0) : undefined,
    effectiveAgainst: r.eff && r.eff !== owner.effectiveAgainst?.join(',') ? effectiveness(r.eff) : undefined,
  };
  // La captura trae dos veces los refinados de unas pocas armas de bestia.
  const same = owner.refines?.find((x) => x.path === refine.path);
  if (same && JSON.stringify(same) !== JSON.stringify(refine)) throw new Error(`${owner.id}#${refine.path}: dos refinados distintos`);
  if (!same) (owner.refines ??= []).push(refine);
}
if (orphans) throw new Error(`${orphans} refinados sin arma base`);

const clean = (obj) => JSON.parse(JSON.stringify(obj));
const PATH_ORDER = ['atk', 'spd', 'def', 'res', 'skill1', 'skill1atk', 'skill1spd', 'skill1def', 'skill1res', 'skill2', 'skill2atk', 'skill2spd', 'skill2def', 'skill2res'];

mkdirSync('data/catalog/skills', { recursive: true });
const summary = [];
for (const [cat, file] of Object.entries(FILES)) {
  const list = [...entries.values()]
    .filter(({ row }) => row.c === cat)
    .map(({ entry }) => {
      entry.refines?.sort((a, b) => PATH_ORDER.indexOf(a.path) - PATH_ORDER.indexOf(b.path));
      return clean(entry);
    })
    .sort((a, b) => a.id.localeCompare(b.id, 'en'));
  // Una skill por línea: archivos grandes pero fáciles de comparar entre versiones.
  writeFileSync(`data/catalog/skills/${file}.json`, '[\n' + list.map((e) => '  ' + JSON.stringify(e)).join(',\n') + '\n]\n');
  summary.push(`${file}: ${list.length}`);
}
console.log(`${entries.size} skills (${refines.length} refinados dentro de sus armas) → ${summary.join(', ')}`);
