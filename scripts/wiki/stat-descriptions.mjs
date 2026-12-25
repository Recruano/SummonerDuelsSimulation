// Genera descripciones propias para las skills que solo suben stats (A como
// Attack +3 y sellos Initiate Seal / Squad Ace), a partir de statModifiers.
// Escribe desc-pure-a.json y desc-pure-seals.json en <carpeta>; luego se
// añaden con add-descriptions.mjs (las skills ya implementadas en data/skills
// tienen su propia descripción: quitarlas del archivo antes de añadirlo).
// Uso (desde la raíz del repo): node scripts/wiki/stat-descriptions.mjs <carpeta>
import { readFileSync, writeFileSync } from 'node:fs';
const A_NAMES = /^(Atk\/Spd [12]|Attack \+[123]|Attack\/Def \+[12]|Attack\/Res [12]|Def\/Res [12]|Defense \+[123]|HP \+[345]|HP\/(Atk|Def|Res|Spd) [12]|Resistance \+[123]|Spd\/Def [12]|Spd\/Res [12]|Speed \+[123])$/;
const SEAL_NAMES = /^(Initiate Seal (Atk|Def|HP|Res|Spd) [123]|Squad Ace [A-Z]{1,2} [123])$/;
const STATS = ['HP', 'Atk', 'Spd', 'Def', 'Res'];
const KEYS = ['hp', 'atk', 'spd', 'def', 'res'];
function text(sm) {
  const parts = [];
  // Agrupa stats consecutivos con el mismo valor: "Atk/Spd +2".
  const groups = new Map();
  sm.forEach((v, i) => { if (v) { if (!groups.has(v)) groups.set(v, []); groups.get(v).push(STATS[i]); } });
  const hp = sm[0] ? [`HP +${sm[0]}`] : [];
  const rest = [];
  for (const [v, names] of groups) { const n = names.filter(x => x !== 'HP'); if (n.length) rest.push(`${n.join('/')} +${v}`); }
  parts.push(...hp, ...rest);
  return `Sube los stats de la unidad: ${parts.join(', ')}.`;
}
for (const [file, re, cat] of [['a', A_NAMES, 'a'], ['seals', SEAL_NAMES, 'seal']]) {
  const skills = JSON.parse(readFileSync(`data/catalog/skills/${file}.json`, 'utf8'));
  const out = {};
  for (const s of skills) if (re.test(s.name)) {
    const sm = KEYS.map(k => (s.statModifiers ?? {})[k] ?? 0);
    if (sm.every(v => v === 0)) throw new Error('sin statModifiers: ' + s.id);
    out[s.id] = text(sm);
  }
  writeFileSync(process.argv[2] + `/desc-pure-${file}.json`, JSON.stringify(out, null, 1));
  console.log(file, Object.keys(out).length, Object.entries(out).slice(0, 2));
}
