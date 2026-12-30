/**
 * Añade cosas a skills que ya están escritas, en data/skills/ o en
 * data/effects/, sin reescribirlas enteras (por ejemplo, sus efectos de mapa).
 *   node scripts/skills/completar.mjs <archivo.mjs> [--probar]
 * El archivo llama a mas(id o [ids], { … }) con la notación de dsl.mjs:
 *   e, any, s1, s2   bloques que se añaden (a la skill o a su refinado)
 *   savior, refineSavior, targetAlly, marks, area   campos nuevos (area: la de su Special); los cuatro primeros, null = quitarlos
 *   quitar           frase o frases de mapPart que ya hace el motor
 *   map              mapPart nuevo entero (null = quitarlo)
 *   otros            lo que solo hace en otros modos (otherModes), en lugar de mapPart
 *   pend             null = quitar pending (lo que faltaba del combate)
 *   cambiar          [[json viejo, json nuevo]…]: arregla un trozo de los bloques o de su Special
 *   borrar           bloques enteros que sobran, tal como están en los datos
 * Y para lo que no es una skill:
 *   estado(id o [ids], { e, order, savior, combat, desc })   data/statuses.json
 *   boton(unidad, { desc, recarga, si, e })                  data/buttons.json
 * Volver a pasar el mismo archivo no repite nada. Con --probar no escribe.
 * Después: npx vitest run tests/data
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FILES, ROOT } from './texto.mjs';

const args = process.argv.slice(2);
const dry = args.includes('--probar');
const source = args.find((a) => !a.startsWith('--'));
const problems = [];
const flat = (x) => JSON.parse(JSON.stringify([x].flat(Infinity)));
const KEYS = ['e', 'any', 's1', 's2', 'savior', 'refineSavior', 'targetAlly', 'marks', 'area', 'quitar', 'map', 'otros', 'pend', 'cambiar', 'borrar'];

// Cada skill, con el archivo donde está.
const files = [];
const byId = new Map();
for (const name of [...FILES, 'captain', 'emblems']) {
  for (const dir of ['skills', 'effects']) {
    const file = path.join(ROOT, 'data', dir, `${name}.json`);
    if (!fs.existsSync(file)) continue;
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const entry = { file, dir, data, touched: false };
    files.push(entry);
    for (const [id, skill] of dir === 'skills' ? data.map((s) => [s.id, s]) : Object.entries(data)) byId.set(id, { skill, entry });
  }
}

function addBlocks(id, holder, key, blocks) {
  const old = holder[key] ?? [];
  const known = new Set(old.map((b) => JSON.stringify(b)));
  const fresh = flat(blocks).filter((b) => !known.has(JSON.stringify(b)));
  if (fresh.some((b) => !b.when)) problems.push(`${id}: los efectos van dentro de un bloque: C(…), P(…), T(…), can(…)…`);
  if (fresh.length > 0) holder[key] = [...old, ...fresh];
}

/** Quita un bloque de los efectos o del refinado que lo tenga; si ya no estaba, no pasa nada. */
function drop(skill, block) {
  const text = JSON.stringify(block);
  const left = (blocks) => blocks.filter((b) => JSON.stringify(b) !== text);
  if (skill.effects) skill.effects = left(skill.effects);
  for (const k of Object.keys(skill.refineEffects ?? {})) skill.refineEffects[k] = left(skill.refineEffects[k]);
}

/** Quita una frase de mapPart; si ya no estaba, no pasa nada. */
function cut(skill, phrase) {
  if (!skill.mapPart?.includes(phrase)) return;
  skill.mapPart = skill.mapPart.replace(phrase, '').replace(/ {2,}/g, ' ').trim();
  if (skill.mapPart === '') delete skill.mapPart;
}

let count = 0;
globalThis.mas = (ids, def) => {
  for (const k of Object.keys(def)) if (!KEYS.includes(k)) problems.push(`${ids}: campo desconocido "${k}"`);
  for (const id of [ids].flat()) {
    const found = byId.get(id);
    if (!found) {
      problems.push(`${id}: no existe`);
      continue;
    }
    const { skill, entry } = found;
    const start = JSON.stringify(skill);
    for (const b of flat(def.borrar ?? [])) drop(skill, b);
    if (def.e) addBlocks(id, skill, 'effects', def.e);
    for (const [k, refine] of [['any', 'any'], ['s1', 'skill1'], ['s2', 'skill2']]) {
      if (def[k]) addBlocks(id, (skill.refineEffects ??= {}), refine, def[k]);
    }
    for (const k of ['savior', 'refineSavior', 'targetAlly', 'marks']) {
      if (def[k]) skill[k] = def[k];
      else if (def[k] === null) delete skill[k];
    }
    if (def.area) {
      if (skill.special?.trigger === 'before-combat') skill.special.area = def.area;
      else problems.push(`${id}: no es un Special de área`);
    }
    for (const phrase of [def.quitar ?? []].flat()) cut(skill, phrase);
    if (def.map === null) delete skill.mapPart;
    else if (def.map !== undefined) skill.mapPart = def.map;
    if (def.otros) skill.otherModes = def.otros;
    if (def.pend === null) delete skill.pending;
    else if (def.pend !== undefined) problems.push(`${id}: pend solo sirve para quitarlo (null)`);
    for (const [from, to] of def.cambiar ?? []) {
      const a = JSON.stringify(from);
      const b = JSON.stringify(to);
      const text = JSON.stringify({ effects: skill.effects, refineEffects: skill.refineEffects, special: skill.special });
      if (text.includes(a)) Object.assign(skill, JSON.parse(text.split(a).join(b)));
      else if (!text.includes(b)) problems.push(`${id}: no tiene ${a}`);
    }
    if (JSON.stringify(skill) !== start) {
      entry.touched = true;
      count++;
    }
  }
};
const statusFile = path.join(ROOT, 'data/statuses.json');
const statusText = fs.readFileSync(statusFile, 'utf8');
const statuses = JSON.parse(statusText);
const statusesBefore = statuses.map((s) => JSON.stringify(s));
globalThis.estado = (ids, def) => {
  for (const id of [ids].flat()) {
    const s = statuses.find((x) => x.id === id);
    if (!s) {
      problems.push(`${id}: no existe ese estado`);
      continue;
    }
    const start = JSON.stringify(s);
    if (def.e) addBlocks(id, s, 'effects', def.e);
    if (def.combat) s.combat = def.combat;
    if (def.order !== undefined) s.order = def.order;
    if (def.desc) s.description = def.desc;
    if (def.savior) s.savior = def.savior;
    if (JSON.stringify(s) !== start) count++;
  }
};
const buttonFile = path.join(ROOT, 'data/buttons.json');
const buttons = JSON.parse(fs.readFileSync(buttonFile, 'utf8'));
const buttonsBefore = JSON.stringify(buttons);
globalThis.boton = (unitId, { desc, recarga, si, e }) => {
  const entry = { unitId, description: desc, ...(recarga ? { recharge: recarga } : {}), ...(si ? { if: si } : {}), effects: flat(e) };
  const i = buttons.findIndex((b) => b.unitId === unitId);
  if (i < 0) buttons.push(entry);
  else buttons[i] = entry;
  buttons.sort((a, b) => (a.unitId < b.unitId ? -1 : 1));
};
Object.assign(globalThis, await import('./dsl.mjs'));
await import(pathToFileURL(path.resolve(source)).href);

for (const p of problems) console.log(`ERROR ${p}`);
if (problems.length === 0 && !dry) {
  for (const { file, dir, data, touched } of files) {
    if (!touched) continue;
    const text =
      dir === 'skills'
        ? JSON.stringify(data, null, 2)
        : `{\n${Object.entries(data).map(([id, e]) => `  ${JSON.stringify(id)}: ${JSON.stringify(e)}`).join(',\n')}\n}`;
    fs.writeFileSync(file, `${text}\n`);
    console.log(`escrito ${path.relative(ROOT, file)}`);
  }
  // Un estado por línea: solo cambian las de los que se tocan.
  const lines = statusText.split('\n');
  statuses.forEach((s, i) => {
    if (JSON.stringify(s) === statusesBefore[i]) return;
    const at = lines.findIndex((l) => l.includes(`"id": "${s.id}"`) || l.includes(`"id":"${s.id}"`));
    lines[at] = `  ${JSON.stringify(s)}${lines[at].trimEnd().endsWith(',') ? ',' : ''}`;
  });
  fs.writeFileSync(statusFile, lines.join('\n'));
  if (JSON.stringify(buttons) !== buttonsBefore) fs.writeFileSync(buttonFile, `${JSON.stringify(buttons, null, 2)}\n`);
}
console.log(`${count} skills cambian${dry ? ' (sin escribir)' : ''}`);
process.exit(problems.length > 0 ? 1 : 0);
