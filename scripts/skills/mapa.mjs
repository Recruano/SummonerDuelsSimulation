/**
 * Efectos de mapa de las skills que solo los tienen en palabras (`mapPart`).
 * Se escribe por frase del texto original de la wiki, no por skill: una frase
 * con otros números, stats o estados se escribe una sola vez y vale para todas
 * las skills (y refinados) donde sale.
 *   node scripts/skills/mapa.mjs lotes <carpeta> --wiki <textos.json> [--tam 30000] [--comunes <nombre>:<usos>] [--solo <nombre>:<expresión>] [--muestra <nombre>:<tam>…] [--sin <carpeta>]
 *   node scripts/skills/mapa.mjs compilar <lote.json> <lote.mjs> <salida.json> [--revision <archivo.md>]
 * `lotes` escribe, por lote, un .md para leer y un .json para compilar, y guia.md: lo de GUIA.md que hace falta aquí.
 * Después, repartir.mjs junta lo compilado por skill y completar.mjs lo escribe en data/.
 * Cómo se escribe: GUIA.md §Frases de mapa.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FILES, ROOT, readData } from './texto.mjs';
import { loadWiki } from './wiki.mjs';

// ── Del texto a las frases ──

const OTHER = /Aether Raids|Røkkr|Rival Domains|\bSP\b|\bEXP\b|\bArena\b|Pawns of Loki|Resonant Battles|Training Tower|(defensive|offensive) structures/;
/** Aclaraciones sobre otros modos dentro de una frase que sí vale aquí. */
const ASIDE = [
  /\s*\((except for|does not trigger) in Pawns of Loki\)/gi,
  /,? or,? if defending in Aether Raids,[^,]*(at the start of [^,]*),/gi,
  /;? ?(does not trigger|Does not trigger) when affected by effects of ([^;).]*)Aether Raids( during Canto)?\.?/g,
  /;? ?(excludes|excluding) (warp|certain) spaces in Rival Domains/gi,
  / or warp effects from structures,? like camps and fortresses in Rival Domains/g,
  /,? ?(and|or) (after-combat )?[^,;.]*Røkkr[^,;.)]*/g,
  /\s*\([^()]*Røkkr[^()]*\)/g,
  /[;,] ?[^;,()]*Røkkr[^;,()]*(?=[);,])/g,
  / and unit does not gain EXP or SP/g,
  /,? (and|or) warp spaces in Rival Domains/g,
  /, and if defending in Aether Raids during [Aa]nima season, destroys[^.]*(?=\.)/g,
  /,? or if it is turns 1 through 3 and unit is defending in Aether Raids during Anima season/g,
  /\(These effects? trigger after Aether Raids traps[^)]*\)\.?/g,
  /\(Does not affect structures that cannot be destroyed\.?\)/g,
  /If not defending in Aether Raids, at/g,
];
const MAP =
  /[Aa]t (the )?start of (turn|player|enemy|odd|even|every|each)|start-of-turn|[Aa]fter (combat|unit acts|Canto|movement|their combat|start)|Canto|Assist|[Cc]an move|cannot move|warp|move through|Style|Divine Vein|Great Talent|another action|transform|next action|for 1 turn|end immediately|target ally|Sing or Dance|healing an ally|swap spaces|HP to (all|adjacent|target|allies)|Pathfinder|[Oo]n turn \d|difficult terrain|slowed by|entire map|Dagger \d|[Cc]onverts? |action ends/;
/** Lo que ya hace el motor o no cambia nada: ni se lee. */
const DONE = [
  /^Restores \d+ HP to unit after combat\.$/,
  /^After moving, if a skill that grants another action/,
  /^\(?Cannot warp \(using skills/,
  /^The distance of the movement/,
  /^\(?Unit moves according to movement type/,
  /^\(?Once per turn\. Cannot attack or assist/,
  /^A unit's Style is only/,
  /^Style use is disabled/,
  /^At start of turn, if unit is adjacent to only beast or dragon allies or .*transforms \(otherwise/,
  /^If Savior triggers/,
  /^Savior will not trigger/,
  /triggers ?【Savior】 ?on unit\.$/,
  /^If unit is deployed using Pair Up or is equipped with skills .*this arcane weapon's Style/,
  /^When unit has a status or a skill that enables use of a Style, Duo/,
  /^If ally cannot move to the target space/,
  /^Cadenza can be used only once per turn for player team/,
  /^Unit's space before movement and unit's remaining movement/,
  /^If unit uses Cadenza on foe that is within range of another/,
  /^Cannot move through spaces within X spaces of foe that has triggered the Bulwark/,
  /^Unit suffers a counterattack if any of the following conditions are met/,
  /^Skill effect's Range is treated as/,
  /^Unit's negative effects that last/,
  /^Once per turn for the entire map, if foe initiates combat and if unit is defeated/,
  /^\(?(Cannot target an ally with Sing or Dance|This skill treated as Sing or Dance)/,
  /^Slows Special trigger/,
  /^\(?Cannot attack or assist/,
  /^Unit's base movement has no effect/,
  /^Once per turn\.$/,
  /^Using this skill has no effect on Special cooldown charge/,
];
/** Empieza así: sigue hablando de la frase anterior. */
const GLUE = /^\(|^Granted only|^Only |^This effect|^These effects|^Does not |^Cannot target|^X = |^Unit cannot move, use Style|^\[/;
const STAT = /(?:Atk|Spd|Def|Res)(?:\/(?:Atk|Spd|Def|Res))*(?![a-z])/g;
const NUM = /\d+(?:\.\d+)?/g;

/** Estados que la wiki escribe entre comillas y no por su nombre. */
const QUOTED = [
  [/^neutralizes foe's bonuses during combat/i, 'neutralize-bonuses'],
  [/^neutralizes (penalties on unit|unit's penalties) during combat/i, 'neutralize-penalties'],
  [/^(grants )?special cooldown charge \+1 (to unit )?per attack/i, 'special-cooldown-charge-plus-1'],
  [/^unit can move 1 extra space/i, 'mobility-increased'],
  [/^unit cannot be slowed by terrain/i, 'traverse-terrain'],
  [/^unit can move to a space adjacent to (any|an) ally within 2 spaces/i, 'air-orders'],
  [/^reduces the percentage of foe's non-special 'reduce damage by x%' skills by 50%/i, 'halves-non-special-damage-reduction'],
  [/^foe cannot make a follow-up attack/i, 'foe-cannot-follow-up'],
  [/^if unit initiates combat, unit makes a guaranteed follow-up attack/i, 'guaranteed-follow-ups'],
  [/^unit makes a guaranteed follow-up attack during combat/i, 'guaranteed-follow-ups-during-combat'],
  [/^increases spd difference necessary for foe to make a follow-up attack by 10/i, 'spd-difference-foe-follow-up-plus-10'],
  [/^if unit initiates combat, reduces damage from foe's first attack during combat by 40%/i, 'reduces-damage-when-initiating'],
  [/^reduces damage from area-of-effect specials by 80%/i, 'reduce-aoe-damage'],
  [/^after start-of-turn skills trigger, action ends immediately/i, 'action-ends-after-start-of-turn'],
  [/^restricts movement to 1 space/i, 'gravity'],
  [/^neutralizes 'effective against flying' bonuses/i, 'neutralize-effective-against-flying'],
  [/^neutralizes 'effective against dragons' bonuses/i, 'neutralize-effective-against-dragons'],
  [/^neutralizes 'effective against armored' bonuses/i, 'neutralize-effective-against-armored'],
  [/^effective against dragons/i, 'effective-against-dragons'],
];
const statuses = readData('statuses.json');
const byName = new Map(statuses.filter((s) => s.kind !== 'vein').map((s) => [s.name.toLowerCase(), s.id]));

/** Pone cada estado como «id» para que otra frase igual con otro estado sea la misma familia. */
export function markStatuses(text) {
  return text
    .replace(/ ?【([^】]+)】 ?/g, (all, name) => (byName.has(name.toLowerCase()) && !/^Enables ?【/.test(text) ? ` «${byName.get(name.toLowerCase())}» ` : all))
    .replace(/"([^"]+)"/g, (all, quoted) => {
      const hit = QUOTED.find(([re]) => re.test(quoted));
      return hit ? `«${hit[1]}»${/,$/.test(quoted) ? ',' : /\.$/.test(quoted) ? '.' : ''}` : all;
    })
    .replace(/\s+([,.;)])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
const sentences = (l) =>
  l
    .replace(/\((Dist|Rem)\.[^)]*\)/g, (m) => m.replace(/\. /g, '.\u00a0').replace(/\.(?=\))/g, '\u2024'))
    .split(/(?<=[.)]) (?=[A-Z(【"[])/)
    .map((s) => s.replace(/\u00a0/g, ' ').replace(/\u2024/g, '.'));

/** Las frases de una parte del texto: { t, kind: 'map' | 'other' | 'combat' | 'done', context? }. */
export function phrases(lines, assist) {
  const out = [];
  const cap = lines.find((l) => /^\(This skill grants max of/.test(l));
  let style = null;
  for (const raw of lines) {
    if (raw === cap) continue;
    const l = ASIDE.reduce((s, re) => s.replace(re, (m, a, b) => (/^,? or,? if defending/i.test(m) ? ',' : /^If not defending/.test(m) ? 'At' : '')), raw).trim();
    if (/Style】?:$/.test(l)) {
      out.push((style = { t: l }));
      continue;
    }
    if (style) {
      // «――― Range: 2 Style ―――» abre el recuadro y una línea de rayas lo cierra.
      if (/^―[―\s]*$/.test(l)) style = null;
      else style.t += ` / ${l.replace(/―+/g, '').trim()}`;
      continue;
    }
    if (/^[―\s]+$/.test(l)) continue;
    // Una lista de condiciones va con la frase que la anuncia.
    if (/^[-•] /.test(l) && out.length > 0) {
      out[out.length - 1].t += ` ${l}`;
      continue;
    }
    const whole = [];
    for (const s of sentences(l)) {
      if (whole.length > 0 && GLUE.test(s)) whole[whole.length - 1].t += ` ${s}`;
      else whole.push({ t: s });
    }
    for (const w of whole) {
      // Una frase que se apoya en otra del mismo párrafo se lee con él delante.
      const loose = /\b(this|that|these|those) (effect|skill|status|condition)s?\b|\b[XY]\b(?![^]*\b[XY] =)/.test(w.t.replace(/"[^"]*"/g, ''));
      if (loose && whole.length > 1) w.context = l;
      out.push(w);
    }
  }
  for (const p of out) {
    p.t = p.t.trim();
    // El máximo de Great Talent viene en otra línea: se lee con cada frase que lo da.
    if (cap && /Great Talent】? ?\+/.test(p.t)) p.t += ` ${cap}`;
    const bare = p.t.replace(/\(excluding[^)]*\)/g, '').replace(/[Aa]t start of combat/g, '').replace(/,? (and )?(also )?restores \d+ HP to unit after combat/g, '');
    p.kind = DONE.some((re) => re.test(p.t)) || (/^If unit transforms/.test(p.t) && !/extra space/.test(p.t)) ? 'done' : OTHER.test(p.t) ? 'other' : assist || MAP.test(bare) ? 'map' : 'combat';
  }
  return out;
}

const MARK = /«[^»]+»/g;
const PARTS = { effects: 'e', any: 'any', skill1: 's1', skill2: 's2' };
const norm = (t) => t.replace(MARK, '¤').replace(STAT, '§').replace(NUM, '#');

/** Todas las skills con `mapPart`: sus partes y, en cada una, sus frases. */
export function readSkills(wikiFile) {
  const wiki = loadWiki(wikiFile, { lines: true });
  const out = [];
  for (const file of FILES) {
    const hand = new Map(readData(`skills/${file}.json`).map((s) => [s.id, s]));
    const effects = readData(`effects/${file}.json`);
    for (const c of readData(`catalog/skills/${file}.json`)) {
      const data = hand.get(c.id) ?? effects[c.id];
      if (!data?.mapPart) continue;
      const parts = {};
      for (const [k, lines] of Object.entries(wiki(c) ?? {})) parts[k] = phrases(lines, file === 'assists').map((p) => ({ ...p, t: markStatuses(p.t) }));
      // Con el mismo texto de mapa en el arma refinada y sin efectos propios de «any», vale lo de `effects`.
      const said = (k) => JSON.stringify((parts[k] ?? []).filter((p) => p.kind === 'map').map((p) => p.t));
      if (parts.any && !data.refineEffects?.any && said('any') === said('effects')) delete parts.any;
      out.push({ id: c.id, file, name: c.name, data, parts });
    }
  }
  return out;
}

export function families(skills) {
  const by = new Map();
  for (const s of skills) {
    for (const [part, list] of Object.entries(s.parts)) {
      for (const p of list) {
        if (p.kind !== 'map') continue;
        const key = norm(p.t);
        const fam = by.get(key) ?? by.set(key, { key, members: [] }).get(key);
        let m = fam.members.find((x) => x.text === p.t);
        if (!m) {
          const bare = p.t.replace(MARK, '');
          m = { text: p.t, context: p.context, N: (bare.match(NUM) ?? []).map(Number), S: (bare.match(STAT) ?? []).map((x) => x.toLowerCase()), E: (p.t.match(MARK) ?? []).map((x) => x.slice(1, -1)), uses: [] };
          fam.members.push(m);
        }
        m.uses.push([s.file, s.id, part]);
      }
    }
  }
  return [...by.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}
/** Sale del texto, así que no cambia aunque cambien las demás familias. */
const idOf = (key) => `M${createHash('sha1').update(key).digest('hex').slice(0, 5)}`;
const uses = (f) => f.members.reduce((a, m) => a + m.uses.length, 0);
/** Letras que lee quien escribe la familia. */
const size = (f) => f.members[0].text.length + (f.members[0].context?.length ?? 0) + Math.min(f.members.length, 12) * 20 + 40;

const option = (args, name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

function writeBatch(dir, name, list) {
  const md = [`# Lote ${name}: ${list.length} familias`, ''];
  for (const f of list) {
    const [m] = f.members;
    const [file, id] = m.uses[0];
    md.push(`## ${f.id} · ${file} ${id}${uses(f) > 1 ? ` y ${uses(f) - 1} más` : ''}`, m.text);
    if (m.context && m.context !== m.text) md.push(`(párrafo entero: ${m.context})`);
    if (f.members.length > 1) {
      const rows = [...f.members].slice(0, 12);
      for (const k of ['N', 'S', 'E']) if (new Set(f.members.map((x) => x[k].join())).size > 1) md.push(`${k} por miembro: ${rows.map((x) => `[${x[k].join(',')}]`).join(' ')}${f.members.length > 12 ? ' …' : ''}`);
    }
    md.push('');
  }
  fs.writeFileSync(path.join(dir, `${name}.md`), md.join('\n'));
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(list));
  console.log(name, list.length, 'familias', list.reduce((a, f) => a + uses(f), 0), 'usos', list.reduce((a, f) => a + size(f), 0), 'caracteres');
}
const batchFiles = (dir) => fs.readdirSync(dir).filter((n) => /^[a-z][a-z0-9-]*\.json$/.test(n) && !n.includes('.out'));

/** Las secciones de GUIA.md que sirven para escribir frases de mapa. */
const GUIDE = ['Condiciones', 'Cantidades', 'Después del combate', 'En el mapa', 'Frases de mapa'];
function writeGuide(dir) {
  const sections = fs.readFileSync(path.join(ROOT, 'scripts/skills/GUIA.md'), 'utf8').split(/^(?=## )/m);
  const picked = GUIDE.map((name) => sections.find((x) => x.startsWith(`## ${name}`)) ?? fail(`GUIA.md no tiene la sección "${name}"`));
  // Lo de cada golpe solo sirve en combate, y los botones ya están escritos.
  const text = picked
    .join('')
    .replace(/- \*\*Lo que cambia golpe a golpe\*\*[^]*?(?=\n- Cada stat)/, '')
    .replace(/```js\nmas\([^]*?```\n/, '')
    .replace(/\*\*Estados y botones\*\*[^]*?(?=\n## )/, '');
  const ids = statuses.map((x) => x.id).join(' ');
  fs.writeFileSync(path.join(dir, 'guia.md'), `# Notación para las frases de mapa\n\n${text}\n## Ids de estados\n\n${ids}\n`);
}
const fail = (message) => {
  throw new Error(message);
};

function makeBatches(dir, args) {
  const all = families(readSkills(option(args, '--wiki')));
  for (const f of all) f.id = idOf(f.key);
  if (new Set(all.map((f) => f.id)).size < all.length) throw new Error('dos familias con el mismo id');
  const skipDir = option(args, '--sin');
  const skip = new Set(skipDir ? batchFiles(skipDir).flatMap((n) => JSON.parse(fs.readFileSync(path.join(skipDir, n), 'utf8')).map((f) => f.key)) : []);
  let list = all.filter((f) => !skip.has(f.key));
  fs.mkdirSync(dir, { recursive: true });
  writeGuide(dir);
  console.log(all.length, 'familias;', list.length, 'por hacer;', list.reduce((a, f) => a + size(f), 0), 'caracteres');
  // Las más repetidas, en un lote aparte.
  const common = option(args, '--comunes');
  if (common) {
    const [name, min] = common.split(':');
    writeBatch(dir, name, list.filter((f) => uses(f) >= Number(min)).sort((a, b) => uses(b) - uses(a)));
    return;
  }
  // Las que dicen algo concreto, en un lote aparte (p. ej. los Styles).
  const only = option(args, '--solo');
  if (only) {
    const name = only.slice(0, only.indexOf(':'));
    const re = new RegExp(only.slice(name.length + 1));
    writeBatch(dir, name, list.filter((f) => re.test(f.members[0].text)));
    return;
  }
  // Muestras sistemáticas: una de cada k familias, hasta llenar el tamaño.
  args.forEach((a, i) => {
    if (a !== '--muestra') return;
    const [name, chars] = args[i + 1].split(':');
    const step = list.reduce((n, f) => n + size(f), 0) / Number(chars);
    const picked = list.filter((_, k) => Math.floor((k + 0.5) / step) !== Math.floor((k - 0.5) / step));
    writeBatch(dir, name, picked);
    list = list.filter((f) => !picked.includes(f));
  });
  if (args.includes('--muestra')) return;
  const max = Number(option(args, '--tam') ?? 30000);
  const count = Math.max(1, Math.round(list.reduce((n, f) => n + size(f), 0) / max));
  const goal = list.reduce((n, f) => n + size(f), 0) / count;
  let start = 0;
  let sum = 0;
  let n = 1;
  list.forEach((f, i) => {
    sum += size(f);
    if (sum < goal * n && i < list.length - 1) return;
    writeBatch(dir, `lote-${String(n).padStart(2, '0')}`, list.slice(start, i + 1));
    start = i + 1;
    n++;
  });
}

// ── De la notación a los efectos ──

/** Lo que el texto nombra tiene que estar en los efectos, y al revés. */
const RULES = [
  [/\bgrant(s|ing) [^.]*?(?<!'s )§ ?\+/, /"stat-bonus"|"great-talent"/, 'bonus de stats'],
  [/inflicts [^.]*?§ ?-/, /"stat-penalty"/, 'penalización de stats'],
  [/another action/, /"another-action"/, 'otra acción'],
  [/Special cooldown count/, /"special-count"|"cdNow"|specialAtMax|specialCount/, 'contador de Special'],
  [/[Rr]estores/, /"heal"|"cure"/, 'curación'],
  [/deals # damage|takes # damage/, /"damage"/, 'daño'],
  [/Enables ?【Canto/, /"canto"/, 'Canto'],
  [/Great Talent】? ?\+/, /"great-talent"/, 'Great Talent'],
  [/applies ?【Divine Vein/, /"divine-vein"/, 'Divine Vein'],
  [/[Nn]eutralizes [^.]*(Bonus|Penalt|penalt|Panic)/, /"neutralize|"resist"/, 'neutralizar'],
  [/HP [≥≤=] #%/, /"unit-hp"|hpAtLeast|hpAtMost|"foe-hp"|"hp-after-combat"/, 'condición de HP'],
  [/[Aa]t (the )?start of (odd|even|every|turns? #)|[Oo]n turn #|during turns? #/, /"turn"|"turn-parity"|fromTurn/, 'turno'],
  [/[Oo]nce per (turn|map)|once per turn/, /"limit"|"another-action"|"style"|"canto|"first-combat"/, 'límite'],
  [/highest/, /"highest"|"mostHp"|"allyStat"|"bonus"|"maxOf"/, 'el de más…'],
  [/lowest/, /"lowest"/, 'el de menos…'],
  [/[Nn]earest|[Cc]losest/, /"nearest"|"closestFoes"|"approach"/, 'los más cercanos'],
  [/movement type on current team/, /"sameMoveAtMost"/, 'Tactic'],
  [/cardinal directions/, /"rowsColumns":1/, 'en línea recta'],
  [/# rows or # columns/, /"rowsColumns"/, 'filas o columnas'],
];
const MOMENTS = [
  [/[Aa]t (the )?start of (turn|odd|even|every|each)/, ['start-of-turn'], 'T'],
  [/[Aa]t (the )?start of (player|enemy) phase/, ['start-of-phase'], 'TP'],
  [/[Aa]fter start-of-turn (skills|effects) trigger(?!, action)/, ['after-start-of-turn'], 'TT'],
  [/[Aa]fter unit acts/, ['after-acting'], 'AA o TA'],
  [/Assist skill is used|Sing or Dance is used|healing an ally|targets unit/, ['assist'], 'H'],
];

function checkText(member, def, label) {
  const found = [];
  const json = JSON.stringify(def.blocks);
  if (def.nothing || def.map) return found;
  const text = norm(member.text).replace(/"[^"]*"/g, '');
  for (const [re, fx, what] of RULES) if (re.test(text) && !fx.test(json)) found.push(`el texto dice «${what}» y no hay efecto para eso`);
  for (const [re, at, name] of MOMENTS) if (re.test(text) && !at.every((m) => json.includes(`"${m}"`))) found.push(`por el momento, falta un bloque ${name}`);
  for (const id of member.E) if (!json.includes(`"${id}"`)) found.push(`el estado ${id} no sale`);
  const inText = new Set(member.N);
  const context = new Set((member.context?.match(NUM) ?? []).map(Number));
  const inJson = new Set((json.replace(/"[^"]*"/g, '').match(/-?\d+(\.\d+)?/g) ?? []).map((n) => Math.abs(Number(n))));
  const area = /"area":\[/.test(json);
  const unused = [...inText].filter((n) => n !== 1 && !inJson.has(n) && !inJson.has(n * 100) && !inJson.has(100 - n));
  const extra = [...inJson].filter((n) => n > 1 && n !== 100 && !area && !inText.has(n) && !context.has(n) && !inText.has(n / 100));
  const said = new Set(member.S.flatMap((s) => s.split('/')));
  const stats = new Set((json.match(/"(atk|spd|def|res)"/g) ?? []).map((s) => s.slice(1, -1)));
  const missing = [...said].filter((s) => !stats.has(s));
  const invented = [...stats].filter((s) => !said.has(s) && !(member.context ?? '').toLowerCase().includes(s));
  if (unused.length > 0) found.push(`números del texto sin usar: ${unused.join(', ')}`);
  if (extra.length > 0) found.push(`números que el texto no dice: ${extra.join(', ')}`);
  if (missing.length > 0) found.push(`stats del texto sin usar: ${missing.join(', ')}`);
  if (invented.length > 0) found.push(`stats que el texto no dice: ${invented.join(', ')}`);
  return found.map((w) => `${label}: ${w}`);
}

async function loadValidator() {
  const { rolldown } = await import('rolldown');
  const bundled = path.join(ROOT, '.tmp', 'validate.mjs');
  const inputs = ['src/data/validate.ts', 'src/engine/types.ts', 'src/engine/map/format.ts'].map((f) => fs.statSync(path.join(ROOT, f)).mtimeMs);
  if (!fs.existsSync(bundled) || fs.statSync(bundled).mtimeMs < Math.max(...inputs)) {
    const b = await rolldown({ input: path.join(ROOT, 'src/data/validate.ts') });
    await b.write({ file: bundled, format: 'esm' });
  }
  return import(pathToFileURL(bundled).href);
}

/** Lo que devuelve fr(): bloques, nada(…) o { e, map }. */
function normalize(value) {
  if (value?.nothing) return { blocks: [], nothing: value.nothing };
  const { e = [], map, ...rest } = Array.isArray(value) || value?.when ? { e: value } : (value ?? {});
  if (Object.keys(rest).length > 0) throw new Error(`campos desconocidos: ${Object.keys(rest).join(', ')}`);
  const blocks = JSON.parse(JSON.stringify([e].flat(Infinity)));
  if (blocks.some((b) => !b?.when)) throw new Error('los efectos van dentro de un bloque: T(…), P(…), can(…), H(…)…');
  if (blocks.some((b) => b.when === 'during-combat')) throw new Error('C(…) y las auras de combate ya están escritas: aquí solo lo de mapa y lo de después del combate');
  if (blocks.length === 0 && !map) throw new Error('sin efectos: escribe nada("por qué") o { map: "…" }');
  return { blocks, map };
}

async function compile(batchFile, sourceFile, outFile, args) {
  const batch = JSON.parse(fs.readFileSync(batchFile, 'utf8'));
  const { validateSkills, referencedStatusIds, allEffectBlocks } = await loadValidator();
  const errors = [];
  const warnings = [];
  const defs = new Map();
  const dsl = await import('./dsl.mjs');
  Object.assign(globalThis, dsl, {
    fr: (id, fn) => {
      if (defs.has(id)) errors.push(`${id}: escrita dos veces`);
      defs.set(id, fn);
    },
    nada: (why) => ({ nothing: why || 'sí' }),
    st: (...s) => s.join('/').split('/'),
    leaves: (ids, target) => ids.map((id) => dsl.leave(id, target)),
  });
  try {
    await import(`${pathToFileURL(path.resolve(sourceFile)).href}?t=${fs.statSync(sourceFile).mtimeMs}`);
  } catch (e) {
    console.log(`ERROR al leer ${sourceFile}: ${e.stack?.split('\n').slice(0, 4).join('\n')}`);
    process.exit(1);
  }
  const statusIds = new Set(statuses.map((s) => s.id));
  const out = [];
  const flagged = new Map();
  for (const f of batch) {
    const fn = defs.get(f.id);
    if (!fn) {
      errors.push(`${f.id}: falta`);
      continue;
    }
    f.members.forEach((m, i) => {
      const label = `${f.id}${i > 0 ? ` (miembro ${i + 1})` : ''}`;
      let def;
      try {
        def = normalize(fn(m.N, m.S, m.E));
      } catch (e) {
        errors.push(`${label}: ${e.message}`);
        return;
      }
      const probe = { id: 'x', name: 'x', wikiPage: 'x', slot: 'c', exclusive: false, effects: def.blocks };
      for (const e of validateSkills([probe], ['c']).errors.slice(0, 3)) errors.push(`${label}: ${e.replace(/^\[0\]\.?/, '')}`);
      for (const id of referencedStatusIds(allEffectBlocks(probe))) if (!statusIds.has(id)) errors.push(`${label}: no existe el estado "${id}"`);
      if (i < 3) {
        const found = checkText(m, def, label);
        warnings.push(...found);
        if (found.length > 0 || def.map || def.nothing) flagged.set(f.id, [...(flagged.get(f.id) ?? []), ...found]);
      }
      out.push({ key: f.key, text: m.text, uses: m.uses, ...def });
    });
  }
  for (const id of defs.keys()) if (!batch.some((f) => f.id === id)) errors.push(`${id}: no está en este lote`);
  const review = option(args, '--revision');
  if (review) {
    const md = fs.readFileSync(batchFile.replace(/\.json$/, '.md'), 'utf8').split(/^(?=## )/m).slice(1);
    const plain = batch.filter((f) => !flagged.has(f.id));
    const picked = batch.filter((f) => flagged.has(f.id) || plain.indexOf(f) % 5 === 2);
    const body = picked.map((f) => `${md.find((x) => x.startsWith(`## ${f.id} `)).trim()}\n${(flagged.get(f.id) ?? ['muestra']).map((w) => `aviso: ${w.replace(/^M\d+[^:]*: /, '')}`).join('\n')}\n\`\`\`js\n${defs.get(f.id)}\n\`\`\`\n`);
    fs.writeFileSync(review, `# Revisión de ${path.basename(batchFile, '.json')}: ${picked.length} de ${batch.length} familias\n\n${body.join('\n')}`);
  }
  fs.writeFileSync(outFile, JSON.stringify(out));
  console.log(`${batch.length} familias: ${out.filter((x) => x.map).length} textos con map, ${out.filter((x) => x.nothing).length} con nada. ${errors.length} errores, ${warnings.length} avisos.`);
  for (const e of errors.slice(0, 40)) console.log(`ERROR ${e}`);
  for (const w of warnings) console.log(`aviso ${w}`);
  process.exit(errors.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'lotes') makeBatches(args[0], args);
  else if (command === 'compilar') await compile(args[0], args[1], args[2], args);
  else console.log('lotes o compilar');
}
