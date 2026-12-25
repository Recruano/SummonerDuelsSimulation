/**
 * Convierte lo escrito con dsl.mjs en skills del motor y las comprueba.
 *   node scripts/skills/compile.mjs <lote.json> <efectos.mjs> [salida.json] [--revision <archivo.md>]
 * Errores (hay que arreglarlos): familia sin escribir, función mal usada, algo
 * que el validador de data/ no acepta o un estado que no existe.
 * Avisos (hay que mirarlos): números del texto que no están en los efectos o
 * al revés, y mecánicas que el texto nombra y los efectos no tienen.
 * --revision escribe, para quien revise, el texto y los efectos de las familias
 * marcadas (con pend o con avisos) y de una muestra de las demás.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import { ROOT, classify, plain, readData, NUM } from './texto.mjs';

const args = process.argv.slice(2);
const reviewFile = args.includes('--revision') ? args.splice(args.indexOf('--revision'), 2)[1] : undefined;
const [batchFile, sourceFile, outFile] = args;
const batch = JSON.parse(fs.readFileSync(batchFile, 'utf8'));

// El validador de src/data (TypeScript), empaquetado una vez.
const bundled = path.join(ROOT, '.tmp', 'validate.mjs');
const source = path.join(ROOT, 'src/data/validate.ts');
if (!fs.existsSync(bundled) || fs.statSync(bundled).mtimeMs < Math.max(...['src/data/validate.ts', 'src/engine/types.ts', 'src/engine/map/format.ts'].map((f) => fs.statSync(path.join(ROOT, f)).mtimeMs))) {
  const b = await rolldown({ input: source });
  await b.write({ file: bundled, format: 'esm' });
}
const { validateSkills, referencedStatusIds, allEffectBlocks } = await import(pathToFileURL(bundled).href);

const errors = [];
const warnings = [];
const defs = new Map();
globalThis.fam = (id, fn) => {
  if (defs.has(id)) errors.push(`${id}: escrita dos veces`);
  defs.set(id, fn);
};
Object.assign(globalThis, await import('./dsl.mjs'));
try {
  await import(`${pathToFileURL(path.resolve(sourceFile)).href}?t=${fs.statSync(sourceFile).mtimeMs}`);
} catch (e) {
  console.log(`ERROR al leer ${sourceFile}: ${e.stack?.split('\n').slice(0, 4).join('\n')}`);
  process.exit(1);
}

const statusIds = new Set(readData('statuses.json').map((s) => s.id));
const catalog = new Map();
const descriptions = new Map();
for (const f of new Set(batch.map((x) => x.file))) {
  const d = readData(`catalog/descriptions/${f}.json`);
  for (const s of readData(`catalog/skills/${f}.json`)) {
    catalog.set(s.id, s);
    descriptions.set(s.id, d[s.id]);
  }
}
const EFFECTIVE = { infantry: 'infantry', armored: 'armored', cavalry: 'cavalry', flying: 'flying', beast: 'beast', dragon: 'breath', dragonstone: 'breath', sword: 'sword', lance: 'lance', axe: 'axe' };

const KEYS = new Set(['e', 'any', 's1', 's2', 'sp', 'savior', 'refineSavior', 'targetAlly', 'marks', 'map', 'pend', 'desc']);
const flat = (x) => (x === undefined ? undefined : [x].flat(Infinity));

function toSkill(id, file, parts, def) {
  const c = catalog.get(id);
  const refine = { any: flat(def.any), skill1: flat(def.s1), skill2: flat(def.s2) };
  for (const k of Object.keys(refine)) if (refine[k] === undefined) delete refine[k];
  const mapText = Object.values(parts).flatMap((t) => classify(plain(t))).filter((x) => x.kind === 'M').map((x) => x.s);
  const mapPart = def.map ?? (mapText.length > 0 ? [...new Set(mapText)].join(' ') : undefined);
  const eff = [...new Set((c.effectiveAgainst ?? []).map((e) => EFFECTIVE[e]).filter(Boolean))];
  return JSON.parse(
    JSON.stringify({
      id,
      name: c.name,
      wikiPage: c.wikiPage,
      description: descriptions.get(id),
      slot: c.category,
      exclusive: c.exclusive,
      canUseWeapon: c.canUseWeapon ?? undefined,
      canUseMove: c.canUseMove,
      might: c.might,
      range: file === 'weapons' ? c.range : undefined,
      cooldown: c.cooldown,
      statModifiers: c.statModifiers,
      specialCooldownChange: c.specialCooldownChange,
      effectiveAgainst: eff.length > 0 ? eff : undefined,
      ...(file === 'specials' ? { special: def.sp } : {}),
      ...(file === 'assists' ? { assistKind: 'other' } : {}),
      effects: flat(def.e) ?? [],
      refineEffects: Object.keys(refine).length > 0 ? refine : undefined,
      savior: def.savior,
      refineSavior: def.refineSavior,
      targetAlly: def.targetAlly,
      marks: def.marks,
      mapPart,
      pending: def.pend,
    }),
  );
}

// ── Avisos: el texto frente a los efectos ──
const RULES = [
  [/ataque doble garantizado|garantiza (su|el) ataque doble/, ['guarantee-follow-up']],
  [/rival no puede hacer ataque doble/, ['prevent-follow-up']],
  [/anula[^.]*lo que garantiza/, ['neutralize']],
  [/carga de Special [+−]/, ['special-charge', 'neutralize-special-charge']],
  [/contador de Special/, ['special-count', 'specialCooldown', 'specialCount', 'raise-potent-follow']],
  [/menos de daño|educe[^.]*daño|quita[^.]*daño/, ['damage-reduction', 'flat-damage-reduction', 'defensive', 'reduce-damage-reduction', 'lost-hp-cut-reduction', 'damage-cap', 'dealt-damage-reduction', 'scale-']],
  [/daño extra|\+(\d+|X|Y)[^.;,]* de daño/, ['damage-boost', 'damage-from-reduction', 'lost-hp-damage', 'missing-hp-damage', 'offensive']],
  [/reducciones de daño en %/, ['reduce-damage-reduction', 'neutralize-damage-reduction']],
  [/contraatacar a cualquier distancia/, ['counter-any-range']],
  [/rival no puede contraatacar/, ['prevent-counter']],
  [/Potent Follow/, ['potent-follow', 'raise-potent-follow']],
  [/anula[^.]*bonus del rival|anulan sus bonus/, ['neutralize-bonuses']],
  [/anula[^.]*penalizaciones/, ['neutralize-penalties']],
  [/recupera/, ['heal', 'heal-on-hit', 'combat-begins-heal', 'healPercent']],
  [/antes del contraataque/, ['desperation']],
  [/contraataca antes/, ['vantage']],
  [/con 1 HP/, ['survive-lethal', 'neutralize-survive', 'miracle']],
  [/también (con|en|el de|aplica)[^.;]*(área|antes del combate)/, ['"aoe":true', '"applies":"both"', '"applies":"aoe"']],
  [/Transformada|está transformada/, ['transformed']],
  [/activa Savior/, ['savior']],
  [/skills? (que )?compara/, ['phantom-stat']],
  [/ataca dos veces|son dos golpes/, ['attacks-twice']],
  [/como el de (cualquier otra|las demás)/, ['staff-full-damage']],
  [/rival no puede activar/, ['prevent-special']],
  [/[Pp]areja de apoyo/, ['partner', 'target', 'pair']],
  [/puede atacar|puede contraatacar/, ['can-attack', 'counter']],
  [/menor entre (la|su) Def y (la|su) Res/, ['lower-defense']],
];
function check(fam, member, def, label) {
  const sections = { effects: def.e, any: def.any, skill1: def.s1, skill2: def.s2 };
  for (const [k, text] of Object.entries(member.parts)) {
    const json = JSON.stringify([flat(sections[k]) ?? [], k === 'effects' ? def.sp ?? null : null]);
    const combat = classify(plain(text)).filter((x) => x.kind === 'C' || x.kind === '?').map((x) => x.s).join(' ');
    // En un texto COMPLETO se repite el del arma: no se comparan sus números.
    if (text.startsWith('COMPLETO')) continue;
    const where = `${label}${k === 'effects' ? '' : ` (${k})`}`;
    const missing = RULES.filter(([re, types]) => re.test(combat) && !types.some((t) => json.includes(t))).map(([re]) => combat.match(re)[0].slice(0, 45));
    const inText = new Set((combat.match(NUM) ?? []).map((n) => Number(n.replace(',', '.'))));
    const inJson = new Set((json.replace(/"skill\d"/g, '').match(/-?\d+(\.\d+)?/g) ?? []).map((n) => Math.abs(Number(n))));
    const all = new Set((`${text} ${fam.wiki?.[k] ?? ''}`.match(NUM) ?? []).map((n) => Number(n.replace(',', '.'))));
    const noJson = [...inText].filter((n) => n > 2 && !inJson.has(n) && !inJson.has(n * 100));
    const noText = [...inJson].filter((n) => n > 2 && n !== 50 && n !== 100 && !all.has(n) && !all.has(n / 100));
    if (missing.length) warnings.push(`${where}: el texto dice «${missing.join('», «')}» y no hay efecto para eso`);
    if (noJson.length || noText.length) warnings.push(`${where}: ${[noJson.length ? `números del texto sin usar ${noJson.join(', ')}` : '', noText.length ? `números que el texto no dice ${noText.join(', ')}` : ''].filter(Boolean).join('; ')}`);
  }
}

const skills = [];
const withPend = new Set();
for (const fam of batch) {
  const fn = defs.get(fam.id);
  if (!fn) {
    errors.push(`${fam.id}: falta (${fam.members[0].ids[0]})`);
    continue;
  }
  fam.members.forEach((member, i) => {
    const label = `${fam.id} ${member.ids[0]}`;
    let def;
    try {
      def = typeof fn === 'function' ? fn(member.N, member.S, i) : fn;
      for (const k of Object.keys(def)) if (!KEYS.has(k)) errors.push(`${label}: campo desconocido "${k}"`);
      if (def.pend || def.desc) withPend.add(fam.id);
      for (const id of member.ids) skills.push(toSkill(id, fam.file, member.parts, def));
    } catch (e) {
      errors.push(`${label}: ${e.message}`);
      return;
    }
    for (const [k, p] of [['any', 'any'], ['s1', 'skill1'], ['s2', 'skill2']]) {
      if (member.parts[p] && def[k] === undefined && !def.pend && !def.map) warnings.push(`${label}: falta ${k}`);
    }
    if (i === 0 || i === fam.members.length - 1) check(fam, member, def, label);
  });
}
for (const id of defs.keys()) if (!batch.some((f) => f.id === id)) errors.push(`${id}: no está en este lote`);

const slots = ['weapon', 'assist', 'special', 'a', 'b', 'c', 'seal', 'x'];
const result = validateSkills(skills, slots);
const seen = new Set();
for (const e of result.errors) {
  const m = /^\[(\d+)\]/.exec(e);
  const text = `${m ? skills[Number(m[1])].id : ''} ${e.replace(/^\[\d+\]\.?/, '')}`;
  if (!seen.has(text)) errors.push(text);
  seen.add(text);
}
for (const s of skills) for (const id of referencedStatusIds(allEffectBlocks(s))) if (!statusIds.has(id)) errors.push(`${s.id}: no existe el estado "${id}"`);

if (reviewFile) {
  const md = fs.readFileSync(batchFile.replace(/\.json$/, '.md'), 'utf8').split(/^(?=## )/m).slice(1);
  const plainFams = batch.filter((f) => !withPend.has(f.id) && !warnings.some((w) => w.startsWith(f.id)));
  const picked = batch.filter((f) => !plainFams.includes(f) || plainFams.indexOf(f) % 8 === 3);
  const parts = picked.map((f) => {
    const why = warnings.filter((w) => w.startsWith(f.id)).map((w) => `aviso: ${w.replace(/^F\d+ /, '')}`);
    if (!why.length && !withPend.has(f.id)) why.push('muestra');
    return `${md.find((x) => x.startsWith(`## ${f.id} `)).trim()}\n${why.join('\n')}${why.length ? '\n' : ''}\`\`\`js\n${defs.get(f.id)}\n\`\`\`\n`;
  });
  fs.writeFileSync(reviewFile, `# Revisión de ${path.basename(batchFile, '.json')}: ${picked.length} de ${batch.length} familias\n\n${parts.join('\n')}`);
}
if (outFile) fs.writeFileSync(outFile, `${JSON.stringify(skills, null, 1)}\n`);
console.log(`${skills.length} skills, ${skills.filter((s) => s.pending).length} con pend. ${errors.length} errores, ${warnings.length} avisos.`);
for (const e of errors.slice(0, 40)) console.log(`ERROR ${e}`);
for (const w of warnings) console.log(`aviso ${w}`);
process.exit(errors.length > 0 ? 1 : 0);
