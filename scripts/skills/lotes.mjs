/**
 * Reparte las familias pendientes en lotes.
 *   node scripts/skills/lotes.mjs <carpeta> [--nuevas] [--tam 14000] [--piloto | --muestra <nombre>] [--sin <carpeta>] [--wiki <textos.json>]
 * Escribe <carpeta>/<lote>.json (datos para compile.mjs) y <lote>.md (lo que
 * lee quien escribe los efectos). --nuevas: solo las skills que aún no están en
 * data/effects/ (lo normal cuando el juego saca unidades). --piloto: una muestra repartida por todo el
 * catálogo, con un lote de armas y otro de lo demás. --muestra: lo mismo en un
 * solo lote. --sin: deja fuera las skills de los lotes de esa carpeta. --wiki:
 * añade el texto original del primer miembro de cada familia (ver wiki.mjs).
 */
import fs from 'node:fs';
import path from 'node:path';
import { FILES, familySize, pendingWork, readData } from './texto.mjs';
import { loadWiki } from './wiki.mjs';

const [dir, ...opts] = process.argv.slice(2);
const size = Number(opts[opts.indexOf('--tam') + 1]) || 14000;
const work = pendingWork();
const { rest } = work;
work.families.forEach((f, i) => (f.id = `F${String(i + 1).padStart(4, '0')}`));
const skipDir = opts.includes('--sin') ? opts[opts.indexOf('--sin') + 1] : undefined;
const written = opts.includes('--nuevas') ? FILES.flatMap((f) => Object.keys(readData(`effects/${f}.json`))) : [];
const skip = new Set(written.concat(skipDir ? fs.readdirSync(skipDir).filter((n) => /^[a-z]+-[a-z0-9]+\.json$/.test(n)).flatMap((n) => JSON.parse(fs.readFileSync(path.join(skipDir, n), 'utf8')).flatMap((f) => f.members.flatMap((m) => m.ids))) : []));
const families = work.families.filter((f) => !f.members.every((m) => m.ids.every((id) => skip.has(id))));
if (opts.includes('--wiki')) {
  const wiki = loadWiki(opts[opts.indexOf('--wiki') + 1]);
  const catalog = new Map(FILES.flatMap((f) => readData(`catalog/skills/${f}.json`).map((s) => [`${f}|${s.id}`, s])));
  for (const f of families) f.wiki = wiki(catalog.get(`${f.file}|${f.members[0].ids[0]}`));
}
fs.mkdirSync(dir, { recursive: true });

function pack(list, prefix) {
  const out = [];
  let cur = null;
  for (const f of list) {
    const n = familySize(f);
    if (!cur || cur.size + n > size * 1.15 || (cur.size >= size)) out.push((cur = { name: `${prefix}${String(out.length + 1).padStart(2, '0')}`, size: 0, families: [] }));
    cur.families.push(f);
    cur.size += n;
  }
  return out;
}
/** Muestra sistemática: una de cada k familias hasta llenar el tamaño de un lote. */
function sample(list, name) {
  const total = list.reduce((a, f) => a + familySize(f), 0);
  const step = total / size;
  const picked = list.filter((_, i) => Math.floor((i + 0.5) / step) !== Math.floor((i - 0.5) / step));
  return { name, families: picked, size: picked.reduce((a, f) => a + familySize(f), 0) };
}

const weapons = families.filter((f) => f.file === 'weapons');
const others = families.filter((f) => f.file !== 'weapons');
const batches = opts.includes('--muestra') ? [sample(families, opts[opts.indexOf('--muestra') + 1])] : opts.includes('--piloto') ? [sample(weapons, 'piloto-armas'), sample(others, 'piloto-otras')] : [...pack(weapons, 'armas-'), ...pack(others, 'otras-')];

const LABEL = { effects: 'e', any: 'any', skill1: 's1', skill2: 's2' };
for (const b of batches) {
  const md = [`# Lote ${b.name}: ${b.families.length} familias`, ''];
  for (const f of b.families) {
    const [m] = f.members;
    md.push(`## ${f.id} · ${f.file} · ${f.members.map((x) => x.ids.join('=')).join(', ')}`);
    for (const [k, t] of Object.entries(m.parts)) {
      md.push(`${LABEL[k]}: ${t}`);
      if (f.wiki?.[k]) md.push(`wiki ${LABEL[k]}: ${f.wiki[k]}`);
    }
    if (f.members.length > 1) {
      md.push(`N por miembro: ${f.members.map((x) => `[${x.N.join(',')}]`).join(' ')}`);
      if (new Set(f.members.map((x) => x.S.join())).size > 1) md.push(`S por miembro: ${f.members.map((x) => `[${x.S.join(',')}]`).join(' ')}`);
    }
    md.push('');
  }
  fs.writeFileSync(path.join(dir, `${b.name}.md`), md.join('\n'));
  fs.writeFileSync(path.join(dir, `${b.name}.json`), JSON.stringify(b.families));
  console.log(b.name, b.families.length, 'familias', b.families.reduce((a, f) => a + f.members.reduce((x, m) => x + m.ids.length, 0), 0), 'skills', b.size, 'caracteres');
}
console.log('total', families.length, 'familias;', rest.length, 'sin efecto de combate', JSON.stringify(rest.reduce((a, r) => ({ ...a, [r.kind]: (a[r.kind] ?? 0) + 1 }), {})));
