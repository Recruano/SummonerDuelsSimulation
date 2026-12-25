/**
 * Lee el catálogo y prepara las skills que faltan en el motor:
 * - parte cada descripción propia en frases y dice si la frase actúa en
 *   combate (C), solo en el mapa (M), si ya está en los datos (D) o si no se
 *   sabe (?);
 * - agrupa las skills por familias: mismo texto, con otros números o stats.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const readData = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
export const FILES = ['weapons', 'assists', 'specials', 'a', 'b', 'c', 'seals', 'x'];

const LIST = String.raw`(HP|Atk|Spd|Def|Res)[\/A-Za-z]* [+−]\d+((,| y) (HP|Atk|Spd|Def|Res)[\/A-Za-z]* [+−]\d+)*\.$`;
const DATA = [/^Sin efecto propio/, /^Cooldown del Special [−+]\d\.$/, /^Cooldown del Special −1 \(/, /^El Special se carga un golpe antes/, /^Efectiv[ao] contra [^.]*\.$/, new RegExp(`^${LIST}`), new RegExp(`^Da ${LIST}`), /^Sube los stats de la unidad/, /^Da HP \+5/, /^No se puede heredar/];
const MAP = [/pued(e|en) moverse|terreno|Great Talent|transformarse|Savior de los rivales|Cadenza|actuar otra vez|estilo/, /(recibe|reciben|tiene|tienen) [^.]*(hasta su próxima acción|durante 1 turno)[^.]*\.$/, /^El objetivo/, /^(Activa )?Canto/, /^\+\d/, /^Al inicio de/, /^Después de (Canto|actuar|que la unidad|los efectos|su Canto)/, /^Al usar/, /^Al curar/, /^(La unidad )?[Pp]uede (moverse|atravesar|usar el estilo)/, /^Los rivales de alcance/, /^El aliado objetivo/, /^Si (la unidad |el aliado )?(usa|se usa)/, /^Cuando (la unidad usa|se activa Canto)/, /^Una vez por turno/, /^No sirve/, /^Usarlo/, /^Cuenta como/, /Pathfinder\.$/, /^La unidad se transforma/, /^Mientras la unidad (viva|siga|sigue)/, /^Desde el turno/, /^Bulwark/, /^En los turnos (impares|pares), al inicio/, /^Si un rival de/];
const COMBAT = /en sus combates|cada ataque suyo son dos golpes|de daño después del combate|recibe \d+ de daño|ecupera (HP|\d+ HP|el)|no puede recuperar HP|compara|como el de cualquier otra arma|efecto Beast|efectivas contra|calcula su daño|ese combate|primer combate|pareja de apoyo|durante el combate|al empezar el combate|contra la unidad|rival tiene (Atk|Spd|Def|Res)|la unidad tiene (Atk|Spd|Def|Res)|en combate|en su combate|si (la unidad |el rival )?inicia el combate|hace \+?\d+ (más )?de daño|daño extra|contraatac|ataque doble|ataca dos veces|carga de Special|Al activarse|calcula el daño|reduce|Transformada, tiene|efecto Dagger|contador de Special|HP después del combate|afinidad|ventaja de triángulo|Anula la efectividad|Desactiva las skills|antes de su primer ataque|sobrevive|1 HP|Potent Follow/i;

/** "(Dist. Max 3)" no parte la frase: su espacio se cambia por otro mientras se corta. */
export const splitSentences = (d) =>
  d.replace(/\((Dist|Rem)[^)]*\)/g, (m) => m.replace(/\. /g, '.\u00a0')).split(/(?<=\.) (?=[A-ZÁÉÍÓÚÑ])/).map((s) => s.replace(/\u00a0/g, ' '));

export function classify(text) {
  return splitSentences(text).map((s) => {
    if (DATA.some((r) => r.test(s))) return { s, kind: 'D' };
    if (/^Sello de enemigos/.test(s)) return { s, kind: 'E' };
    const map = MAP.some((r) => r.test(s));
    if (map && !/ en combate,? (la unidad )?(tiene|hace|reduce)/.test(s)) return { s, kind: 'M' };
    return { s, kind: COMBAT.test(s) ? 'C' : map ? 'M' : '?' };
  });
}

export const NUM = /\d+(?:,\d+)?/g;
export const STAT = /(?:HP|Atk|Spd|Def|Res)(?:\/(?:Atk|Spd|Def|Res))*/g;
const norm = (t) => t.replace(STAT, '§').replace(NUM, '#');
export const plain = (t) => t.replace(/^\((…|base)\) |^COMPLETO: /, '');
export const tokens = (parts) => {
  const t = Object.values(parts).map(plain).join(' ');
  return { N: (t.match(NUM) ?? []).map((n) => Number(n.replace(',', '.'))), S: t.match(STAT) ?? [] };
};

/** Textos de una skill: effects, any (cualquier refinado) y lo que añaden skill1/skill2. */
export function partsOf(s, desc) {
  const base = desc[s.id];
  const paths = (s.refines ?? []).map((r) => r.path);
  const parts = { effects: base };
  const statPath = ['atk', 'spd', 'def', 'res'].find((p) => paths.includes(p));
  let any = base;
  if (statPath && desc[`${s.id}#${statPath}`] && desc[`${s.id}#${statPath}`] !== base) any = parts.any = desc[`${s.id}#${statPath}`];
  for (const p of paths.filter((x) => x.startsWith('skill'))) {
    const t = desc[`${s.id}#${p}`];
    const k = p.slice(0, 6);
    if (!t || parts[k]) continue;
    parts[k] = t.startsWith(any) ? `(…) ${t.slice(any.length).trim()}` : t.startsWith(base) ? `(base) ${t.slice(base.length).trim()}` : `COMPLETO: ${t}`;
  }
  return parts;
}

/** Familias de combate por hacer, y las skills que no necesitan a nadie (mapa o solo datos). */
export function pendingWork() {
  const families = [];
  const rest = [];
  for (const f of FILES) {
    const desc = readData(`catalog/descriptions/${f}.json`);
    const done = new Set(readData(`skills/${f}.json`).map((s) => s.id));
    const byNorm = new Map();
    for (const s of readData(`catalog/skills/${f}.json`)) {
      if (done.has(s.id)) continue;
      const parts = partsOf(s, desc);
      const kinds = new Set(Object.values(parts).flatMap((t) => classify(plain(t)).map((x) => x.kind)));
      const kind = kinds.has('C') || (kinds.has('?') && f !== 'assists') ? 'C' : kinds.has('M') || kinds.has('?') ? 'M' : kinds.has('E') ? 'E' : 'D';
      if (kind !== 'C') {
        rest.push({ id: s.id, file: f, kind });
        continue;
      }
      const key = norm(JSON.stringify(parts));
      const fam = byNorm.get(key) ?? byNorm.set(key, { file: f, key, members: [] }).get(key);
      const same = fam.members.find((m) => JSON.stringify(m.parts) === JSON.stringify(parts));
      if (same) same.ids.push(s.id);
      else fam.members.push({ ids: [s.id], parts, ...tokens(parts) });
    }
    families.push(...[...byNorm.values()].sort((a, b) => (a.key < b.key ? -1 : 1)));
  }
  return { families, rest };
}
export const familySize = (fam) => Object.values(fam.members[0].parts).reduce((a, t) => a + t.length, 0) + fam.members.length * 25;
