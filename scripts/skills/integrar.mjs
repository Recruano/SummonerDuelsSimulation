/**
 * Junta los lotes compilados (compile.mjs) en data/effects/*.json.
 *   node scripts/skills/integrar.mjs <salida.out.json…> 
 * Guarda de cada skill solo lo que no está en el catálogo: effects,
 * refineEffects, special, savior, refineSavior, targetAlly, marks, mapPart y pending. Las que no tienen nada que hacer
 * en combate (solo mapa, o solo stats) las escribe él mismo. Lo que ya estaba
 * en data/effects/ y no viene en estos lotes se queda como está: para añadir o
 * corregir unas pocas skills basta con su lote. Falla si falta alguna skill del
 * catálogo o si una aparece dos veces.
 */
import fs from 'node:fs';
import path from 'node:path';
import { FILES, ROOT, classify, partsOf, plain, readData } from './texto.mjs';

const done = new Map();
const problems = [];
for (const file of process.argv.slice(2)) {
  for (const s of JSON.parse(fs.readFileSync(file, 'utf8'))) {
    if (done.has(s.id)) problems.push(`${s.id}: dos veces (${file})`);
    done.set(s.id, s);
  }
}

const stats = {};
const missing = [];
fs.mkdirSync(path.join(ROOT, 'data/effects'), { recursive: true });
for (const file of FILES) {
  const descriptions = readData(`catalog/descriptions/${file}.json`);
  const byHand = new Set(readData(`skills/${file}.json`).map((s) => s.id));
  const target = path.join(ROOT, `data/effects/${file}.json`);
  const before = fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, 'utf8')) : {};
  const out = [];
  const n = { combate: 0, mapa: 0, datos: 0, pendientes: 0 };
  for (const c of readData(`catalog/skills/${file}.json`)) {
    if (byHand.has(c.id)) continue;
    const parts = partsOf(c, descriptions);
    const kinds = Object.values(parts).flatMap((t) => classify(plain(t)));
    const s = done.get(c.id);
    done.delete(c.id);
    let entry;
    if (s) {
      const { effects, refineEffects, special, savior, refineSavior, targetAlly, marks, mapPart, pending } = s;
      entry = { effects, refineEffects, special, savior, refineSavior, targetAlly, marks, mapPart, pending };
    } else if (before[c.id]) {
      entry = before[c.id];
    } else {
      if (kinds.some((k) => k.kind === 'C' || (k.kind === '?' && file !== 'assists'))) {
        missing.push(c.id);
        continue;
      }
      const map = [...new Set(kinds.filter((k) => k.kind === 'M' || k.kind === '?').map((k) => k.s))].join(' ');
      entry = { mapPart: map || undefined };
    }
    // Sin nada que aplicar ni stats (solo Aether Raids, Training Tower…): que su texto lo explique.
    const empty = !(entry.effects?.length > 0) && !entry.refineEffects && !entry.special && !entry.savior && !entry.mapPart && !entry.otherModes && !entry.pending;
    if (empty && file !== 'weapons' && !c.statModifiers && !c.specialCooldownChange) entry.mapPart = descriptions[c.id];
    // Un refinado con texto propio necesita sus bloques, aunque sean cero.
    if (file === 'weapons') {
      const refine = { ...entry.refineEffects };
      for (const k of ['any', 'skill1', 'skill2']) if (parts[k] !== undefined && refine[k] === undefined) refine[k] = [];
      if (Object.keys(refine).length > 0) entry.refineEffects = refine;
    }
    if (entry.effects?.length === 0) delete entry.effects;
    n[entry.effects || entry.special || Object.values(entry.refineEffects ?? {}).some((l) => l.length > 0) ? 'combate' : entry.mapPart ? 'mapa' : 'datos']++;
    if (entry.pending) n.pendientes++;
    out.push(`  ${JSON.stringify(c.id)}: ${JSON.stringify(entry)}`);
  }
  fs.writeFileSync(target, out.length > 0 ? `{\n${out.join(',\n')}\n}\n` : '{}\n');
  stats[file] = n;
}
console.table(stats);
for (const id of done.keys()) problems.push(`${id}: no está en el catálogo o ya está en data/skills/`);
for (const p of problems) console.log(`ERROR ${p}`);
if (missing.length > 0) console.log(`Faltan ${missing.length}: ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? '…' : ''}`);
process.exit(problems.length > 0 || missing.length > 0 ? 1 : 0);
