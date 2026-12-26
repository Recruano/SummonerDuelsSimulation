/**
 * Texto original de la wiki de cada skill, para comprobar nuestras
 * descripciones. No se guarda en el repositorio: el archivo que se lee
 * ({ texts: [[línea…]…], rows: [[página, nombre, RefinePath, texto]…] }) se
 * captura con el navegador (scripts/wiki/README.md) y es un archivo local (.tmp/).
 */
import fs from 'node:fs';

const REFINES = { '': 'effects', atk: 'any', spd: 'any', def: 'any', res: 'any', skill1: 'skill1', skill2: 'skill2' };
/** Aclaraciones repetidas que no cambian lo que se escribe (GUIA.md, criterios 3 y 11). */
export const CUT = [
  /\s*\(excluding (Røkkr )?area-of-effect Specials(,? excluding Røkkr area-of-effect Specials)?\)/g,
  /; excluding (Røkkr )?area-of-effect Specials/g,
  /excluding (Røkkr )?area-of-effect Specials; /g,
  /\s*\(only (the )?highest value applied[;.,] does not stack( with[^);.]*)?\.?\)/gi,
  /;? *only (the )?highest value applied[;.,] does not stack( with[^);.]*)?(?=[;).])/gi,
  /\s*\(Bonus granted to unit[^)]*\)/g,
  /At start of turn, if unit is adjacent to only beast or dragon allies or if unit is not adjacent to any ally, unit transforms \(otherwise, unit reverts\)\. /g,
  /\s*\(?(This skill|Skill) (cannot be inherited|can only be)[^.)]*[.)]*/g,
  /\s*\("?first attack"? normally means only the first strike; for effects that grant "unit attacks twice," it means the first and second strikes\)/gi,
  // Con algo más detrás («…; if foe can follow up, X = 80»), solo la definición.
  /"?first attack"? normally means only the first strike; for effects that grant "unit attacks twice," it means the first and second strikes; /gi,
  /\s*\(That turn only\.[^)]*\)/g,
];

/** Líneas que solo hablan del mapa (Canto, Styles) o explican un estado conocido (Frozen). */
const SKIP = /^(\(?Unit moves according to movement type|\(?Once per turn\. Cannot attack or assist|The distance of the movement is|Skill effect's Range is treated|A unit's Style|[―\s]+|Unit can attack foes within \d|Unit suffers a counterattack if any|Unit cannot move or attack structures|Cannot move through spaces within 3|Increases Spd difference necessary for unit to make a follow-up attack by X and decreases)/;

const heading = (l) => /^【[^】]*】$/.test(l);

/**
 * Líneas que explican cada estado o término («【Panic】» y lo que sigue): la
 * primera, siempre; las demás hasta la línea en blanco, si salen en la mayoría
 * de las veces o son un punto de una lista que solo sale ahí (si no, son texto
 * de la skill pegado detrás). Tras la línea en blanco puede seguir la explicación
 * (varios párrafos) o empezar el texto de un refinado: es explicación si sale
 * detrás del mismo título en dos páginas o más y nunca antes del primero.
 */
function definitions(texts, rows) {
  const seen = new Map();
  const outside = new Set();
  const before = new Set();
  const pages = new Map();
  for (const [page, , , text] of rows) pages.set(text, page);
  for (const [i, lines] of texts.entries()) {
    let h = null;
    let last = null;
    for (const l of lines) {
      if (heading(l)) {
        h = seen.get(l) ?? { times: 0, lines: new Map(), later: new Map() };
        seen.set(l, h);
        h.times++;
        last = h;
      } else if (l === '') h = null;
      else if (h) h.lines.set(l, (h.lines.get(l) ?? 0) + 1);
      else {
        outside.add(l);
        if (last && !pages.has(i)) continue;
        if (last) last.later.set(l, (last.later.get(l) ?? new Set()).add(pages.get(i)));
        else before.add(l);
      }
    }
  }
  const under = new Map();
  for (const d of seen.values()) for (const l of d.lines.keys()) under.set(l, (under.get(l) ?? 0) + 1);
  const isDefinition = (d, l, n) => (n >= 3 && n > d.times / 3) || (n >= 2 && l.startsWith('- ') && under.get(l) === 1 && !outside.has(l));
  return new Map([...seen].map(([k, d]) => [k, {
    lines: new Set([...d.lines].filter(([l, n]) => isDefinition(d, l, n)).map(([l]) => l)),
    later: new Set([...d.later].filter(([l, on]) => on.size >= 2 && !before.has(l)).map(([l]) => l)),
  }]));
}

/** Lo que va detrás de un título y no se sabe si es suyo o de la skill: hay que mirarlo a mano (GUIA.md, criterio 18). */
const doubt = (title, l) => `[¿explicación de ${title}?] ${l}`;

/** El texto sin explicaciones de estados ni coletillas. */
function clean(lines, defs, all) {
  const out = [];
  let title = null;
  let def = null;
  let firstLine = false;
  for (const l of lines) {
    if (l === '') def = null;
    else if (heading(l)) {
      title = l;
      def = defs.get(l);
      firstLine = true;
      continue;
    } else if (def ? !firstLine && !def.lines.has(l) : !title || !defs.get(title).later.has(l)) {
      const text = CUT.reduce((s, re) => s.replace(re, ''), l.normalize('NFKC')).trim();
      out.push(title && !def && !all && text && !SKIP.test(l) ? doubt(title, text) : text);
    }
    firstLine = false;
  }
  return out.filter((l) => l && (all || !SKIP.test(l)));
}

/** `lines: true` (mapa.mjs): cada parte como lista de líneas, sin saltarse las que hablan del mapa. */
export function loadWiki(file, { lines = false } = {}) {
  const { texts, rows } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const defs = definitions(texts, rows);
  const by = new Map();
  for (const [page, name, refine, text] of rows) {
    const key = `${page}|${name}`;
    const part = REFINES[refine];
    if (!part) continue;
    if (!by.has(key)) by.set(key, {});
    by.get(key)[part] ??= clean(texts[text], defs, lines);
  }
  /** { effects, any, skill1, skill2 }; skill1 y skill2, solo lo que añaden. */
  return (skill) => {
    const t = by.get(`${skill.wikiPage}|${skill.name}`);
    if (!t) return undefined;
    const base = new Set(t.any ?? t.effects ?? []);
    const added = (l) => l && l.filter((x) => !base.has(x));
    return Object.fromEntries(
      Object.entries({ effects: t.effects, any: t.any, skill1: added(t.skill1), skill2: added(t.skill2) })
        .filter(([, l]) => l?.length > 0)
        .map(([k, l]) => [k, lines ? l : l.join(' / ')]),
    );
  };
}
