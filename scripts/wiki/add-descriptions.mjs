// Añade descripciones propias a data/catalog/descriptions/<archivo>.json.
// Uso (desde la raíz del repo): node scripts/wiki/add-descriptions.mjs <archivo> <json con { id: texto }>
// <archivo>: weapons, assists, specials, a, b, c, seals, x o captain. Para un
// refinado, la clave es "id#ruta" (p. ej. "folkvangr#skill1").
// Falla si una clave no existe en el catálogo o si ya tenía otra descripción.
import { readFileSync, writeFileSync } from 'node:fs';
const [file, input] = process.argv.slice(2);
const catalog = JSON.parse(readFileSync(`data/catalog/skills/${file}.json`, 'utf8'));
const keys = new Set(catalog.flatMap((s) => [s.id, ...(s.refines ?? []).map((r) => `${s.id}#${r.path}`)]));
const path = `data/catalog/descriptions/${file}.json`;
const current = JSON.parse(readFileSync(path, 'utf8'));
const added = JSON.parse(readFileSync(input, 'utf8'));
const bad = Object.keys(added).filter((k) => !keys.has(k));
if (bad.length) throw new Error(`No existen en ${file}: ${bad.join(', ')}`);
const clash = Object.keys(added).filter((k) => current[k] !== undefined && current[k] !== added[k]);
if (clash.length) throw new Error(`Ya tenían otra descripción: ${clash.join(', ')}`);
const merged = Object.fromEntries(Object.entries({ ...current, ...added }).sort(([a], [b]) => a.localeCompare(b, 'en')));
writeFileSync(path, JSON.stringify(merged, null, 2) + '\n');
console.log(`${file}: +${Object.keys(added).length} → ${Object.keys(merged).length} de ${catalog.length} skills`);
