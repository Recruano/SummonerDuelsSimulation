/**
 * Reparte las frases de mapa ya compiladas (mapa.mjs compilar) entre las skills
 * donde salen y escribe un archivo para completar.mjs:
 *   node scripts/skills/repartir.mjs <salida.mjs> --wiki <textos.json> <carpeta>…
 *   node scripts/skills/completar.mjs <salida.mjs> [--probar]
 * Una skill con todas sus frases escritas se queda sin `mapPart`; si alguna
 * tiene algo que el formato no sabe decir, su `mapPart` pasa a ser solo eso.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readSkills } from './mapa.mjs';

const args = process.argv.slice(2);
const wikiFile = args[args.indexOf('--wiki') + 1];
const [target, ...dirs] = args.filter((a, i) => a !== '--wiki' && args[i - 1] !== '--wiki');

const written = new Map();
for (const dir of dirs) {
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.out.json'))) {
    for (const x of JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))) written.set(x.text, x);
  }
}

/** Se lee en la pantalla: empieza en mayúscula y acaba en punto. */
const sentence = (t) => `${t[0].toUpperCase()}${t.slice(1)}${/[.)]$/.test(t) && !/[^.]\)$/.test(t) ? '' : '.'}`;

const HOLDER = { effects: 'e', any: 'any', skill1: 's1', skill2: 's2' };
const notes = [];
const pending = [];
const lines = [];
const count = { completas: 0, enParte: 0, soloOtrosModos: 0, yaHechas: 0, sinEscribir: 0 };

/** Lo que ya llega a la unidad y a sus aliados a N casillas les llega a cada uno por su lado. */
function covers(old, aura) {
  if (JSON.stringify(old) === JSON.stringify(aura)) return true;
  return old?.to === 'unit-and-allies' && (aura === undefined || JSON.stringify({ ...aura, to: 'unit-and-allies' }) === JSON.stringify(old));
}

/** Un efecto de después del combate que ya estaba en los datos no se repite. */
function fresh(block, old, id) {
  if (block.when !== 'after-combat') return old.some((b) => JSON.stringify(b) === JSON.stringify(block)) ? null : block;
  const before = old.filter((b) => b.when === 'after-combat' && covers(b.aura, block.aura));
  const then = block.then.filter((e) => {
    const same = before.filter((b) => b.then.some((x) => JSON.stringify(x) === JSON.stringify(e)));
    if (same.length > 0) {
      if (!same.some((b) => JSON.stringify(b.if) === JSON.stringify(block.if))) notes.push(`${id}: ya tenía ${JSON.stringify(e)} con otra condición: ${JSON.stringify(same.map((b) => b.if ?? null))} / ${JSON.stringify(block.if ?? null)}`);
      return false;
    }
    const close = before.flatMap((b) => b.then).find((x) => x.type === e.type && JSON.stringify(x.target) === JSON.stringify(e.target) && (x.status === undefined || x.status === e.status));
    if (close) notes.push(`${id}: ya tenía algo parecido: ${JSON.stringify(close)} / nuevo ${JSON.stringify(e)}`);
    return true;
  });
  return then.length > 0 ? { ...block, then } : null;
}

for (const s of readSkills(wikiFile)) {
  const missing = [];
  const left = [];
  const def = {};
  let map = 0;
  let other = 0;
  for (const [part, list] of Object.entries(s.parts)) {
    const blocks = [];
    for (const p of list) {
      if (p.kind === 'other') other++;
      if (p.kind !== 'map') continue;
      map++;
      const w = written.get(p.t);
      if (!w) missing.push(`${part}: ${p.t}`);
      else {
        blocks.push(...w.blocks);
        if (w.map && !left.includes(w.map)) left.push(w.map);
      }
    }
    const data = s.data;
    const old = { effects: data.effects, any: data.refineEffects?.any ?? data.effects, skill1: data.refineEffects?.skill1, skill2: data.refineEffects?.skill2 }[part] ?? [];
    const add = blocks.map((b) => fresh(b, old, s.id)).filter(Boolean);
    // `any` sustituye a `effects`: si aún no lo tenía, empieza con su parte de combate.
    if (part === 'any' && !data.refineEffects?.any) def.any = [...(data.effects ?? []), ...add];
    else if (add.length > 0) def[HOLDER[part]] = add;
  }
  if (missing.length > 0) {
    count.sinEscribir++;
    pending.push(`${s.file} ${s.id}\n${missing.map((m) => `   ${m}`).join('\n')}`);
    continue;
  }
  // El stat que decide el "aliado objetivo" si no hay pareja de apoyo sale del texto.
  if (JSON.stringify(def).includes('"target":true') && !s.data.targetAlly) {
    const stats = new Set(Object.values(s.parts).flat().flatMap((p) => [...p.t.matchAll(/highest (?:max )?(Atk|Spd|Def|Res|HP)\b/g)].map((m) => m[1].toLowerCase())));
    if (stats.size === 1) def.targetAlly = [...stats][0];
    else notes.push(`${s.id}: qué stat decide su aliado objetivo: ${[...stats].join(', ') || 'no lo dice'}`);
  }
  if (map === 0 && other > 0) {
    count.soloOtrosModos++;
    def.otros = s.data.mapPart;
  } else if (map === 0) {
    count.yaHechas++;
    if (/^Solo la llevan/.test(s.data.mapPart)) def.otros = s.data.mapPart;
  }
  else if (left.length > 0) count.enParte++;
  else count.completas++;
  lines.push(`mas(${JSON.stringify(s.id)}, ${JSON.stringify({ ...def, map: left.length > 0 ? left.map(sentence).join(' ') : null })});`);
}

fs.writeFileSync(target, `${lines.join('\n')}\n`);
fs.writeFileSync(target.replace(/\.mjs$/, '.pendientes.txt'), `${pending.join('\n')}\n`);
fs.writeFileSync(target.replace(/\.mjs$/, '.notas.txt'), `${notes.join('\n')}\n`);
console.log(count, `${notes.length} notas`);
