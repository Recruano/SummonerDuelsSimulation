/**
 * Notación corta para escribir los efectos de una skill. Cada función devuelve
 * el JSON que entiende el motor (src/engine/types.ts); guía en GUIA.md.
 * La usa compile.mjs; el resultado final son los archivos de data/skills/.
 */
const STATS = ['atk', 'spd', 'def', 'res'];
const fail = (message) => {
  throw new Error(message);
};
const list = (s) => (s === undefined || s === 'all' ? STATS : String(s).toLowerCase().split('/').filter((k) => k !== 'hp'));
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const isAmount = (v) => typeof v === 'number' || (v && typeof v === 'object' && Array.isArray(v.terms));
const isTerm = (v) => v && typeof v === 'object' && !Array.isArray(v.terms);
/** Un término suelto vale como cantidad. */
const amt = (v) => (isTerm(v) ? { terms: [v] } : v);

// ── Cantidades ──
/** 'spd' | 'foe.spd' | 'start.spd' | 'start.foe.spd' | 'battle.spd' | 'owner.start.res' */
function ref(path) {
  const p = path.split('.');
  const stat = p.pop();
  return {
    stat,
    who: p.includes('foe') ? 'foe' : p.includes('owner') ? 'owner' : 'unit',
    moment: p.includes('start') ? 'start' : p.includes('battle') ? 'battle' : 'current',
  };
}
const withPct = (t, percent) => (percent === undefined || percent === 100 ? t : { ...t, percent });
const times = (n) => (n === undefined || n === 1 ? undefined : typeof n === 'number' ? n * 100 : n);
/** Alcance: casillas (2), '3rc' (3 filas o 3 columnas), '7x7' (7 filas y 7 columnas) o null (todo el mapa). */
const reach = (r, key = 'within') => {
  if (r === null || r === undefined) return {};
  if (typeof r === 'number') return { [key]: r };
  const m = /^(\d)rc$|^(\d+)x(\d+)$/.exec(r);
  if (!m) throw new Error(`alcance no válido "${r}": casillas, '3rc', '7x7' (filas x columnas) o null`);
  return m[1] ? { rowsColumns: Number(m[1]) } : { area: [Number(m[2]), Number(m[3])] };
};
const near = (within, f = {}) => clean({ ...reach(within), ...f });
export const pct = (percent, path) => withPct(ref(path), percent);
export const val = (path) => ref(path);
/** max/min y base: A({ base, min, max }, ...términos) */
export const A = (o, ...terms) => clean({ base: o.base, terms: terms.map((t) => (isTerm(t) ? t : { of: t })), min: o.min, max: o.max });
export const diff = (percent, stat, o = {}) => withPct(clean({ diff: stat, foeStat: o.foe, moment: o.start ? 'start' : 'current' }), percent);
export const maxOf = (percent, ...paths) => withPct({ maxOf: paths.map((p) => (typeof p === 'string' ? ref(p) : p)) }, percent);
const nEffects = (count) => (n, who = 'unit', o = {}) =>
  withPct(clean({ count, who, among: o.within !== undefined ? near(o.within, o.filter) : undefined }), times(n));
/** nBon(2, 'unit', { within: 2 }) = también los de los aliados a 2 casillas. */
export const nBon = nEffects('bonus-effects');
export const nPen = nEffects('penalty-effects');
export const nTypes = (n) => withPct({ count: 'effect-types' }, times(n));
/** Con { who: 'owner' } en un aura, los aliados de quien la lleva (contando a quien combate); solo con casillas. */
export const nAlly = (n, within, f) => withPct({ count: 'allies', ...near(within, f) }, times(n));
/** HP actuales del aliado que ocupa el puesto n empezando por el que menos tiene. */
export const nthAllyHp = (n, percent) => withPct({ allyHp: n }, percent);
/** El stat más alto entre los aliados a `within`: allyTop('atk', 3, { nearest, lessOwn, percent, filter }). */
export const allyTop = (stat, within, o = {}) =>
  withPct(clean({ allyStat: stat, among: near(within, o.filter), nearest: o.nearest, lessOwn: o.lessOwn }), o.percent);
export const nFoe = (n, within, f) => withPct({ count: 'foes', ...near(within, f) }, times(n));
const bonusTerm = (key) => (stats, who = 'unit', o = {}) =>
  withPct(clean({ [key]: stats === 'total' ? 'total' : list(stats).length === 1 ? list(stats)[0] : list(stats), who, among: o.within !== undefined ? near(o.within, o.filter) : undefined, alliesOnly: o.alliesOnly }), o.percent);
export const bonusOf = bonusTerm('bonus');
export const penaltyOf = bonusTerm('penalty');
export const cd = (n, who = 'unit') => withPct({ specialCooldown: 'max', who }, times(n));
export const turnN = (n) => withPct({ turn: true }, times(n));
export const moved = (n) => withPct({ spacesMoved: true }, times(n));
export const distN = (n) => withPct({ combatDistance: true }, times(n));
export const maxHp = (percent, who = 'unit') => withPct({ maxHp: true, who }, percent);
/** "Max HP before entering battle": sin los que dan los legendarios de la temporada. */
export const maxHpBattle = (percent, who = 'unit') => withPct({ maxHp: true, who, moment: 'battle' }, percent);
/** HP / contador de Special al empezar el combate (sin Special, 0). */
export const hpNow = (percent, who = 'unit') => withPct({ hp: 'start', who }, percent);
/** percent % de su % de HP al empezar el combate (75 % de HP × 50 % = 37). */
export const hpPct = (percent, who = 'unit') => withPct({ hpPercent: 'start', who }, percent);
export const cdNow = (n, who = 'unit') => withPct({ specialCount: 'start', who }, times(n));
/** Juegos de origen distintos entre los aliados. */
export const nTitles = (n, within, f) => withPct({ count: 'titles', ...near(within, f) }, times(n));
/** percent % de los HP que les faltan a los aliados a `within` casillas, sumados. */
export const alliesMissingHp = (percent, within, f) => withPct(clean({ missingHp: 'allies', among: within === undefined && !f ? undefined : near(within, f) }), percent);
export const flowers = (n) => withPct({ dragonflowers: true }, times(n));
export const topAllyBonuses = (n, o = {}) => withPct(clean({ topAllyBonuses: n, among: o.within !== undefined || o.filter ? near(o.within, o.filter) : undefined }), typeof o === 'number' ? o : o.percent);
export const allyTalent = (stat) => ({ allyGreatTalent: stat });
export const talent = (stat, who) => clean({ greatTalent: list(stat)[0], who });
/** Parte de una cantidad que cambia golpe a golpe: cut(40, { step: step('special-count', -10) }). */
export const step = (by, amount, o = {}) => clean({ by, amount: amt(amount), ...o });
export const div = (amount, n) => ({ of: amt(amount), dividedBy: n });

// ── Condiciones ──
export const init = { type: 'unit-initiates' };
export const foeInit = { type: 'foe-initiates' };
export const hp = (percent, op = '>=') => ({ type: 'unit-hp', op, percent });
export const foeHp = (percent, op = '>=') => ({ type: 'foe-hp', op, percent });
export const hpCmp = (op, plus) => clean({ type: 'hp-compare', op, plus });
export const foeW = (o) => ({ type: 'foe-weapon', ...o });
export const uW = (o) => ({ type: 'unit-weapon', ...o });
export const stat = (s, op, plus, foeStat) => clean({ type: 'stat-compare', stat: s, op, foeStat, plus: plus || undefined });
const nearby = (type) => (distance, o = {}) => {
  const { n = 1, op = '>=', ...f } = o;
  return clean({ type, ...reach(distance, 'distance'), ...f, op, count: n });
};
export const ally = nearby('allies-within');
export const foes = nearby('foes-within');
export const turn = (op, value) => ({ type: 'turn', op, value });
export const odd = { type: 'turn-parity', is: 'odd' };
export const even = { type: 'turn-parity', is: 'even' };
export const captain = { type: 'is-captain' };
export const first = { type: 'first-combat' };
export const has = (status, who) => clean({ type: 'has-status', who, status });
export const bon = { type: 'has-status', kind: 'bonus' };
export const pen = { type: 'has-status', kind: 'penalty' };
export const foeBon = { type: 'has-status', who: 'foe', kind: 'bonus' };
export const foePen = { type: 'has-status', who: 'foe', kind: 'penalty' };
/** { noPhantom: true } = el texto dice "(excluding effects from Phantom)". */
export const cmp = (left, op, right, o = {}) => clean({ type: 'compare', left: amt(left), op, right: amt(right), ...o });
export const trig = (trigger, who) => clean({ type: 'special-trigger', who, trigger });
export const accel = (who) => clean({ type: 'special-accelerated', who });
export const fired = (who) => clean({ type: 'special-triggered', who });
/** Sobrevivió con 1 HP por un efecto que no es un Special (solo en P). */
export const survived = (who) => clean({ type: 'survived', who });
/** HP al terminar los golpes (solo en P): "después del combate, si la unidad tiene 90 % de HP o menos". */
export const hpAfter = (percent, op = '>=', who) => clean({ type: 'hp-after-combat', who, op, percent });
/** Su Special es uno de estos. */
export const hasSpecial = (...ids) => ({ type: 'has-special', ids });
/** Algún efecto neutraliza las penalizaciones de ese stat del rival. */
export const penNulled = (s, who = 'foe') => ({ type: 'penalty-neutralized', who, stat: list(s)[0] });
/** Dio algún golpe (solo en P): "si la unidad atacó". */
export const attacked = (who) => clean({ type: 'attacked', who });
export const ready = (who) => clean({ type: 'special-ready', who });
export const flag = (name, who) => clean({ type: 'flag', flag: name, who });
export const adv = { type: 'weapon-triangle', is: 'advantage' };
export const dis = { type: 'weapon-triangle', is: 'disadvantage' };
export const assist = (...kinds) => ({ type: 'has-assist', kinds });
export const engaged = (who) => clean({ type: 'engaged', who });
/** En este combate no actúan las skills de sus aliados (Feud o un efecto que las anula todas); no, si solo son las de un color. */
export const silenced = (who) => clean({ type: 'allies-silenced', who });
/** "Equipped with a skill that can trigger the Savior effect or has been granted the Savior effect". */
export const hasSavior = (who) => clean({ type: 'carries-savior', who });
export const dist = (op, value) => ({ type: 'combat-distance', op, value });
export const twice = (who) => clean({ type: 'attacks-twice', who });
export const foeM = (...types) => ({ type: 'move-type', who: 'foe', types });
export const uM = (...types) => ({ type: 'move-type', types });
/** Quien combate (en un aura, el aliado) es un héroe Mythic. */
export const mythic = { type: 'mythic' };
export const ownerM = (...types) => ({ type: 'move-type', who: 'owner', types });
/** En un aura: quien combate es la pareja de apoyo / el aliado objetivo de quien la lleva. */
export const partnerOwner = { type: 'owner-relation', is: 'partner' };
export const targetOwner = { type: 'owner-relation', is: 'target' };
export const canAttack = (who) => clean({ type: 'can-attack', who });
export const follows = (who) => clean({ type: 'makes-follow-up', who });
export const hasEff = (against, who = 'foe') => ({ type: 'has-effectiveness', who, against });
/** Solo en P: a su contador le faltan n para el máximo. */
export const belowMax = (below, who) => clean({ type: 'special-count-below-max', who, below });
export const all = (...of) => ({ type: 'all', of });
export const any = (...of) => ({ type: 'any', of });
export const not = (condition) => ({ type: 'not', condition });

// ── Efectos de combate ──
const statMap = (stats, amount) => (typeof stats === 'string' ? Object.fromEntries(list(stats).map((k) => [k, amt(amount)])) : isAmount(stats) || isTerm2(stats) ? Object.fromEntries(STATS.map((k) => [k, amt(stats)])) : Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, amt(v)])));
/** Distingue un término ({ stat, who… }) de un mapa { atk: 5 }. */
function isTerm2(v) {
  return v && typeof v === 'object' && !Object.keys(v).every((k) => STATS.includes(k));
}
export const up = (stats, amount) => ({ type: 'stat-boost', stats: statMap(stats, amount) });
export const down = (stats, amount) => ({ type: 'foe-stat-penalty', stats: statMap(stats, amount) });
export const self = (stats, amount) => ({ type: 'unit-stat-penalty', stats: statMap(stats, amount) });
/** Una cantidad distinta por stat: each('atk/spd', (s) => bonusOf(s)) */
export const each = (stats, fn) => Object.fromEntries(list(stats).map((k) => [k, fn(k)]));
const partial = (stats) => (stats === undefined || list(stats).length === 4 ? undefined : list(stats));
export const noFoeBonus = (stats) => clean({ type: 'neutralize-bonuses', stats: partial(stats) });
export const noPen = (stats) => clean({ type: 'neutralize-penalties', stats: partial(stats) });
export const nullPanic = { type: 'neutralize-status', status: 'panic' };
export const phantom = (stats, amount) => ({ type: 'phantom-stat', stats: statMap(stats, amount) });
export const dbl = { type: 'guarantee-follow-up' };
export const noDbl = { type: 'prevent-follow-up', target: 'foe' };
export const noDblSelf = { type: 'prevent-follow-up', target: 'unit' };
export const nullFoeDbl = { type: 'neutralize', what: 'guarantee-follow-up', of: 'foe' };
export const nullMyNoDbl = { type: 'neutralize', what: 'prevent-follow-up', of: 'unit' };
export const nfu = [nullFoeDbl, nullMyNoDbl];
/** "…de la unidad y del rival": nada garantiza ni impide el doble de ninguno de los dos. */
export const nullMyDbl = { type: 'neutralize', what: 'guarantee-follow-up', of: 'unit' };
export const nullFoeNoDbl = { type: 'neutralize', what: 'prevent-follow-up', of: 'foe' };
export const vantage = { type: 'vantage' };
export const foeVantage = { type: 'vantage', target: 'foe' };
export const desperation = { type: 'desperation' };
/** El rival hace su doble antes del siguiente ataque de la unidad. */
export const foeDesperation = { type: 'desperation', target: 'foe' };
export const nullFoeDesperation = { type: 'neutralize-desperation' };
export const noPriority = { type: 'disable-priority-changes' };
export const noPriorityOf = (of) => ({ type: 'disable-priority-changes', of });
export const spdDiff = (target, amount) => ({ type: 'follow-up-spd-difference', target, amount: amt(amount) });
export const potent = (percent, o = {}) => clean({ type: 'potent-follow', percent: amt(percent), percentNoFollowUp: amt(o.no), spdMargin: o.spd });
export const raisePotent = (percent, o = {}) => clean({ type: 'raise-potent-follow', percent, ifSpecialReady: o.ifSpecialReady });
export const hits2 = { type: 'attacks-twice' };
export const counter = { type: 'counter-any-range' };
export const noCounter = { type: 'prevent-counter', target: 'foe' };
export const noCounterSelf = { type: 'prevent-counter', target: 'unit' };
export const nullNoCounter = { type: 'neutralize-counter-prevention' };
/** También los que impiden contraatacar al rival. */
export const nullFoeNoCounter = { type: 'neutralize-counter-prevention', of: 'foe' };
export const noTerrain = { type: 'disable-terrain' };
/** "Disables support effects": sin los stats de Ally Support de nadie. En un bloque sin condición. */
export const noSupport = { type: 'disable-support' };
export const charge = (on = 'all-attacks') => ({ type: 'special-charge', target: 'unit', amount: 1, on });
export const guard = (on = 'all-attacks') => ({ type: 'special-charge', target: 'foe', amount: -1, on });
export const chargeSelfMinus = (on = 'all-attacks') => ({ type: 'special-charge', target: 'unit', amount: -1, on });
export const nullFoeCharge = { type: 'neutralize-special-charge', what: 'bonus', of: 'foe' };
export const nullMyGuard = { type: 'neutralize-special-charge', what: 'penalty', of: 'unit' };
export const tempo = [nullFoeCharge, nullMyGuard];
export const count = (target, change, before, o = {}) => clean({ type: 'special-count', target, change: amt(change), before, ...o });
export const dmg = (amount, o = {}) => clean({ type: 'damage-boost', amount: amt(amount), ...o });
export const cut = (percent, o = {}) => clean({ type: 'damage-reduction', percent: amt(percent), ...o });
export const less = (amount, o = {}) => clean({ type: 'flat-damage-reduction', amount: amt(amount), ...o });
export const cap = (max, on, o = {}) => clean({ type: 'damage-cap', max, on, ...o });
export const halveCuts = (percent = 50, of = 'foe', o = {}) => clean({ type: 'reduce-damage-reduction', percent: amt(percent), of, ...o });
export const nullCuts = (o = {}) => clean({ type: 'neutralize-damage-reduction', of: o.of ?? 'foe', on: o.on });
/** reflect('all'), reflect('all', 50) o reflect('unit-special', { min }) */
export const reflect = (from, o) => clean({ type: 'damage-from-reduction', from, percent: typeof o === 'object' ? o.percent : o, min: typeof o === 'object' ? amt(o.min) : undefined });
export const lowerDef = (o = {}) => clean({ type: 'lower-defense', ...o });
/** Siempre con ese stat del rival (no es "la menor entre Def y Res"). */
export const useDef = (stat, o = {}) => clean({ type: 'use-defense', stat, ...o });
export const atkFrom = (stat, percent) => ({ type: 'special-attack-stat', stat, percent });
export const noLowerDef = (o = {}) => clean({ type: 'disable-lower-defense', ...o });
export const heal = (amount, o = {}) => clean({ type: 'heal-on-hit', amount: amt(amount), ...o });
export const healDmg = (percentOfDamage, o = {}) => clean({ type: 'heal-on-hit', percentOfDamage, ...o });
export const healMax = (percentOfMaxHp, o = {}) => clean({ type: 'heal-on-hit', percentOfMaxHp, ...o });
export const noHeal = (when = 'both', target = 'foe') => ({ type: 'prevent-healing', target, when });
export const cutDeepWounds = (percent) => ({ type: 'reduce-healing-prevention', percent });
export const startDmg = (amount, o = {}) => clean({ type: 'combat-begins-damage', target: o.target ?? 'foe', amount: amt(amount), onlyIfAttacks: o.onlyIfAttacks, alone: o.alone });
export const startHeal = (amount, o = {}) => clean({ type: 'combat-begins-heal', amount: amt(amount), capPercentOfMaxHp: o.cap });
export const startHealMax = (percentOfMaxHp, o = {}) => clean({ type: 'combat-begins-heal', percentOfMaxHp, capPercentOfMaxHp: o.cap });
export const survive = (o = {}) => clean({ type: 'survive-lethal', ...o });
export const noSurvive = { type: 'neutralize-survive', of: 'foe' };
/** Tras activar Miracle, los golpes de los dos hacen 0 de daño. */
export const nullAfterMiracle = { type: 'nullify-damage-after-miracle' };
export const enGarde = { type: 'nullify-out-of-combat-damage' };
export const eff = (...targets) => ({ type: 'effective-against', targets });
export const noEff = (...targets) => ({ type: 'neutralize-effectiveness', targets });
/** Los golpes del rival son efectivos contra la unidad; con `as`, si es efectivo contra ese tipo. */
export const vulnerable = (as) => clean({ type: 'vulnerable', as });
/** Styles "Weapon Triangle": cuenta como de ese color, solo en el triángulo. */
export const asColor = (color) => ({ type: 'triangle-color', color });
/** Un escalón mejor en el triángulo: desventaja → nada → ventaja. */
export const stageUp = { type: 'triangle-stage' };
export const triangle = (percent) => ({ type: 'triangle-adept', percent });
export const cancelAffinity = (level, foeOnly) => clean({ type: 'cancel-affinity', level, foeOnly: foeOnly || undefined });
export const nullAffinity = { type: 'neutralize-affinity' };
export const advantage = { type: 'triangle-advantage' };
export const wrathful = { type: 'staff-full-damage' };
export const noStaffFull = { type: 'neutralize-staff-full-damage' };
export const scaleDmg = (percent) => ({ type: 'scale-damage', percent });
export const floorDmg = (min) => ({ type: 'damage-floor', min });
export const raiseToFoeHp = (on) => ({ type: 'raise-damage-to-foe-hp', on });
export const missingHpDmg = (percent, o = {}) => clean({ type: 'missing-hp-damage', percent, max: o.max, on: o.on });
export const dealtCut = (min, max, o = {}) => clean({ type: 'dealt-damage-reduction', min: min || undefined, max, on: o.on });
/** noSpecial() al rival; { target: 'unit' }; { aoe: true } = los de área; { on: 'unit-special' } */
export const noSpecial = (o = {}) => clean({ type: 'prevent-special', target: o.target ?? 'foe', aoe: o.aoe, on: o.on });
export const scaleFoeDmg = (percent) => ({ type: 'scale-foe-damage', percent });
export const defSpecialTwice = { type: 'defensive-special-twice' };
export const repeatSpecialCuts = { type: 'repeat-special-reductions' };
/** "Any effect that can be triggered a limited number of times… without limitation" (Fell Barrier). */
export const unlimitedSpecialCuts = { type: 'repeat-special-reductions', unlimited: true };
export const lostHpDmg = (perHp, min, max) => ({ type: 'lost-hp-damage', perHp, min, max });
export const lostHpCut = (perHp, min, max) => ({ type: 'lost-hp-cut-reduction', perHp, min, max });
export const noAllySkills = (o = {}) => clean({ type: 'disable-ally-skills', ...o });
export const noStatuses = (...statuses) => ({ type: 'disable-statuses', statuses });

// ── Efectos de después del combate ──
export const postHeal = (amount, o = {}) => clean({ type: 'heal', target: 'unit', amount: amt(amount), ...o });
export const postDmg = (amount, target = 'foe') => ({ type: 'damage', target, amount: amt(amount) });
export const leave = (status, target = 'foe') => ({ type: 'inflict-status', target, status });
export const strip = (status, target = 'foe') => ({ type: 'remove-status', target, status });
export const postCount = (change, target = 'unit') => ({ type: 'special-count', target, change: amt(change) });
/** Bonus o penalización de stats hasta la próxima acción: give('atk/spd', 6), sap('def/res', 7, foesNear(2)). */
export const give = (stats, amount, target = 'unit') => ({ type: 'stat-bonus', target, stats: statMap(stats, amount) });
export const sap = (stats, amount, target = 'foe') => ({ type: 'stat-penalty', target, stats: statMap(stats, amount) });
/**
 * Objetivos de grupo para los efectos de después del combate. Nunca incluyen a
 * los dos que combaten: "al rival y a los rivales a 2 casillas de él" son dos
 * efectos, uno a 'foe' y otro a foesNear(2).
 */
export const foesNear = (within, f = {}, around = 'foe') => ({ who: 'foes', around, ...near(within, f) });
export const alliesNear = (within, f = {}, around = 'unit') => ({ who: 'allies', around, ...near(within, f) });
/** En un aura (postAllies), quien la lleva: postDmg(1, auraOwner). También aunque quien combatió haya caído. */
export const auraOwner = { who: 'allies', around: 'unit', owner: true, evenIfDefeated: true };
/** Movimiento de después del combate: 'retreat', 'drag-back', 'swap', 'push' o 'swap-partner' (con su pareja de apoyo). */
export const move = (kind, ...more) => {
  if (more.length > 0) throw new Error('move() no lleva más datos: move("swap")');
  return { type: 'move', move: kind };
};

// ── Bloques ──
const isCond = (x) => x && typeof x === 'object' && COND_TYPES.has(x.type);
const COND_TYPES = new Set(['unit-initiates', 'foe-initiates', 'unit-hp', 'foe-hp', 'hp-compare', 'foe-weapon', 'unit-weapon', 'stat-compare', 'allies-within', 'foes-within', 'turn', 'turn-parity', 'is-captain', 'first-combat', 'has-status', 'compare', 'special-trigger', 'special-accelerated', 'flag', 'weapon-triangle', 'has-assist', 'has-exclusive-assist', 'engaged', 'allies-silenced', 'carries-savior', 'combat-distance', 'special-triggered', 'attacked', 'survived', 'hp-after-combat', 'has-special', 'penalty-neutralized', 'special-ready', 'move-type', 'mythic', 'owner-relation', 'can-attack', 'makes-follow-up', 'has-effectiveness', 'special-count-below-max', 'all', 'any', 'not']);
/** "attacks-twice" es condición y efecto: la condición lleva marca. */
const FIRST = ['neutralize-bonuses', 'neutralize-penalties', 'reverse-bonuses', 'neutralize-status', 'phantom-stat', 'triangle-color', 'triangle-stage'];
const DISABLE = ['disable-ally-skills', 'disable-statuses'];
const STAT_FX = ['stat-boost', 'foe-stat-penalty', 'unit-stat-penalty'];
/** La condición mira valores que cambian durante la evaluación. */
const dynamic = (c) => /"(stat-compare|attacks-twice|has-effectiveness)"|"moment":"current"/.test(JSON.stringify(c ?? null));

/** Saca las condiciones del principio de la lista; varias seguidas tienen que cumplirse todas. */
function conditions(flat) {
  const found = [];
  while (isCond(flat[0])) found.push(flat.shift());
  return found.length > 1 ? all(...found) : found[0];
}

/** "Una vez por turno" en combate, dentro de C, P o un aura. */
export const once = { combatLimit: 'turn' };
/** Al activarse, no vuelve en los 2 turnos siguientes. */
export const rest = { combatLimit: 'rest' };
/** Una vez por partida. */
export const oncePerMap = { combatLimit: 'map' };
/** "In up to 2 combat instances per turn", a medias con las demás skills que cambian así el triángulo. */
export const twiceTriangle = { combatLimit: 'triangle' };
/** "Only twice per turn for player's whole team; … counted as having triggered even if…" (Loving Nurturer). */
export const twicePerTeam = { combatLimit: 'turn', whole: { teamLimit: true, times: 2 } };

function block(when, aura, args) {
  const items = args.flat(Infinity);
  const flat = items.filter((x) => !x.combatLimit);
  const found = items.find((x) => x.combatLimit);
  const limit = found?.combatLimit;
  let cond;
  if (isCond(flat[0])) cond = conditions(flat);
  else if (flat.length > 1 && flat[0]?.type === 'attacks-twice' && args[0] !== hits2) cond = flat.shift();
  const make = (then) => clean({ when, aura, if: cond, limit, ...found?.whole, then });
  if (when !== 'during-combat') return [make(flat)];
  const groups = [[], [], [], []];
  for (const e of flat) {
    const i = DISABLE.includes(e.type) ? 0 : FIRST.includes(e.type) ? 1 : STAT_FX.includes(e.type) || !dynamic(cond) ? 2 : 3;
    groups[i].push(e);
  }
  return groups.filter((g) => g.length > 0).map(make);
}
const aura = (to, range) => ({ to, ...reach(range) });
/** En combate: C(condición?, ...efectos) */
export const C = (...args) => block('during-combat', undefined, args);
/** Después del combate: P(condición?, ...efectos) */
export const P = (...args) => block('after-combat', undefined, args);
/** Auras: alcance = casillas (2), '3rc' (3 filas o columnas), '7x7' (7 filas y 7 columnas) o null (todo el mapa). */
export const toAllies = (range, ...args) => block('during-combat', aura('allies', range), args);
export const toUnitAndAllies = (range, ...args) => block('during-combat', aura('unit-and-allies', range), args);
export const toFoes = (range, ...args) => block('during-combat', aura('foes', range), args);
export const postAllies = (range, ...args) => block('after-combat', aura('allies', range), args);
export const postUnitAndAllies = (range, ...args) => block('after-combat', aura('unit-and-allies', range), args);

// ── En el mapa (src/engine/map/format.ts) ──
/**
 * Límite de un bloque de mapa: lim(1) = una vez por turno; lim(1, 'map') = por partida; lim(1, 'rest') = descansa 2 turnos, contando el del uso; lim(1, 'turn', true) =
 * por equipo; lim(1, 'turn', false, true) = solo se gasta si le llega a alguien. En combate: once.
 */
export const lim = (times, per = 'turn', team, ifReached) => ({ limit: clean({ times, per, team: team || undefined, ifReached }) });
/** Asistencias que cuentan, primer argumento de H: with({ as: 'used', kinds: ['rally', 'movement'] }). */
export const withAssist = (o) => ({ assistTrigger: clean(o) });
/** by(mAllies(3), mAllies(null, { partner: true })): el aliado de OC u OH está en alguno de esos grupos. */
export const by = (...groups) => ({ by: groups });
/** En OC: también si a ese aliado lo atacaron. */
export const orDefends = { alsoDefends: true };
const onMap = (...at) => (...args) => {
  const flat = args.flat(Infinity);
  const extra = Object.assign({}, ...flat.filter((x) => x.limit && !x.type));
  const trigger = flat.find((x) => x.assistTrigger)?.assistTrigger;
  const near = flat.find((x) => x.by && !x.type)?.by;
  const defends = flat.some((x) => x.alsoDefends) || undefined;
  const rest = flat.filter((x) => x.type || x.who);
  const cond = conditions(rest);
  return [clean({ when: 'on-map', at, assist: trigger, by: near, defends, if: cond, then: rest, ...extra })];
};
/** Al inicio del turno: T(condición?, ...efectos, lim(1)?) */
export const T = onMap('start-of-turn');
/** "Al inicio de la fase del jugador o enemiga": igual, pero False Start no lo frena. */
export const TP = onMap('start-of-phase');
/** Después de los efectos de inicio de turno. */
export const TT = onMap('after-start-of-turn');
/** Igual, pero mirando ya las Divine Veins puestas al inicio del turno (The Human Heart). */
export const TV = onMap('after-start-veins');
/** Al inicio del turno y después de actuar (tras Canto). */
export const TA = onMap('start-of-turn', 'after-acting');
/** Después de actuar (tras Canto, si lo usa). */
export const AA = onMap('after-acting');
/** Con una asistencia: H(withAssist({ as, kinds })?, condición?, ...efectos). */
export const H = onMap('assist');
/** Asistencia propia: lo que hace la skill de asistencia sobre su objetivo ('ally'). */
export const HU = (...args) => H(withAssist({ as: 'used' }), ...args);
export const onCanto = onMap('canto');
/** Después de un combate que inició la unidad, contando las casillas de después de moverse. */
export const AC = onMap('after-combat');
/** Después de un combate que inició otro aliado ('ally'): OC(by(mAllies(3)), again()). */
export const OC = onMap('ally-combat');
/** Cuando otro aliado ('ally') termina su acción: OA(by(mAllies(3, { status: 'bonded' })), …). */
export const OA = onMap('ally-acted');
/** Después de una asistencia que usó otro aliado ('ally'): OH(withAssist({ kinds })?, by(…), again({ target: 'ally' })). */
export const OH = onMap('ally-assist');
export const onAllyFell = onMap('ally-fell');
/** Botón Duo o Harmonized. */
export const B = onMap('button');

/** Grupos: mFoes(2), mAllies('3rc', { … }), us(2) = la unidad y sus aliados a 2 casillas; null = todo el mapa. */
/** Cura fuera del combate: cure(7, mAllies(2)); { belowHalf: true } = más cuanto menos HP tenga (Rehabilitate). */
export const cure = (amount, target = 'unit', o = {}) => ({ type: 'heal', target, amount: amt(amount), ...o });
export const mFoes = (within, f = {}) => clean({ who: 'foes', ...near(within, f) });
export const mAllies = (within, f = {}) => clean({ who: 'allies', ...near(within, f) });
export const us = (within, f = {}) => clean({ who: 'allies', withUnit: true, ...near(within, f) });
/** Los rivales más cercanos y, con spread, los que estén a esas casillas de ellos. */
export const closest = (spread, f = {}) => clean({ who: 'foes', nearest: true, spread, ...f });

/** Great Talent: gt('atk/spd', 2, 10, target, margin?, ownerMax?) = +2, hasta 10; ownerMax: en un aura, el máximo de quien lleva la skill. */
export const gt = (stats, amount, max, target = 'unit', margin, ownerMax) => clean({ type: 'great-talent', target, stats: statMap(stats, amount), max, margin, ownerMax });
/** neut('bonus', objetivo, { count: 2 }): los dos primeros; { only: 'statuses' | 'stats' }. */
export const neut = (kind, target = 'unit', o = {}) => clean({ type: 'neutralize-effects', target, kind, ...o });
/** Otra acción: again(), again({ times: 2 }), again({ target: 'ally' }), again({ priority: true }); again({ apart: true }) = sus veces, aparte de las de la otra de esa skill. */
export const again = (o = {}) => (typeof o !== 'object' || o.who) ? fail('a quién va en again({ target: … })') : clean({ type: 'another-action', target: o.target ?? 'unit', times: o.times, rest: o.rest, team: o.team, priority: o.priority, alsoSpent: o.alsoSpent, apart: o.apart, slows: o.slows });
export const renewCanto = (target = 'unit') => ({ type: 'renew-canto', target });
/**
 * vein('flame', { within: 2 }, 1); también { from: 2, within: 2 }, { within: 2, around: 'target' } en P,
 * { from: 2, within: 2, around: 'ally' } en H, { rowsColumns: 3 }, { square: 5 }, { line: 5 }, { line: 5, rows: 2 },
 * { diagonals: true } = la casilla del objetivo y las de sus diagonales, { ring: 2, allies: mAllies(2, { target: true }) },
 * { closestFoes: 2 } y { closestFoes: 2, from: 2, lowest: ['res'] }. En P, vein(…, { evenIfDefeated: true }) =
 * aunque la unidad caiga en el combate.
 */
export const vein = (name, area, turns, o = {}) => clean({ type: 'divine-vein', vein: `divine-vein-${name}`, area, turns, evenIfDefeated: o.evenIfDefeated });
/** Solo en P: cadenza({ within: 4 }), cadenza({ beyond: 1 }), cadenza({ fromTarget: 2 }) o cadenza({ square: 3 }). Con { beyond: 1, foughtOnly: true }, solo contra quien ya combatió. */
export const cadenza = (o) => ({ type: 'cadenza', ...o });
/** Solo en P: steal(2, 'essence-drain') = roba los Bonus del rival y de los que estén a 2 de él. */
export const steal = (within, sharedWith) => ({ type: 'steal-bonuses', within, sharedWith });
/** Los del grupo que están al lado pasan a la vez al otro lado de la unidad. */
export const across = (target = mAllies(1)) => ({ type: 'across', target });
/** Vuelven a valer los usos gastados de su 'weapon', su 'special' o su 'style'. */
export const renew = (of, target = 'unit') => ({ type: 'renew-uses', target, of });
/** En una asistencia: healShare(50) = la unidad recupera el 50 % de lo que recuperó el aliado; negativo, lo pierde. */
/** { highest: true } = no se suma con otras así: vale la mayor (Live to Serve). */
export const healShare = (percent, target = 'unit', o = {}) => clean({ type: 'heal-share', target, percent, ...o });
/** En una asistencia: los dos se cambian los HP. */
export const swapHp = { type: 'swap-hp' };
/** +amount en cada stat que ya tenga bonus, hasta max (en TT). */
export const raiseBonuses = (amount, max, target = 'unit') => ({ type: 'raise-bonuses', target, amount, max });
/** Solo en P: quita la Divine Vein de su equipo de la casilla de la unidad. */
export const clearVein = { type: 'clear-vein' };
export const shiftZone = { type: 'shift-zone' };
export const fewerActions = (count) => ({ type: 'fewer-actions', count });
export const pen2bon = (target = 'unit') => ({ type: 'penalties-to-bonuses', target });
/** stats: true = también los bonus de stats. */
export const shareBonuses = (from, to, o = {}) => clean({ type: 'share-bonuses', from, to, stats: o.stats, except: o.except });
/** `to` recibe los efectos Penalty (también los de stats) que tengan los de `from` (Paranoia). */
export const sharePenalties = (from, to) => ({ type: 'share-bonuses', from, to, kind: 'penalty', stats: true });
/** Los bonus que ya tuviera pasan a ser penalizaciones (Sun Sword). Con «through their next actions» es `leave('panic', …)`. */
export const bon2pen = (target = 'unit') => ({ type: 'bonuses-to-penalties', target });
/** Penalización en el stat más alto del objetivo, o en los `count` más altos; el Atk cuenta 15 menos (Chaos Named). */
export const sapHighest = (amount, target, count) => clean({ type: 'penalize-highest', target, amount, count });
/** Quita el hielo de Divine Vein del rival en las N filas o columnas de la unidad (Resolving Flame). */
export const breakIce = (rowsColumns) => ({ type: 'break-ice', rowsColumns });
export const spreadBonus = (target = 'unit') => ({ type: 'spread-highest-bonus', target });
/** resist(us(2), { statuses, stats }) o resist(us(2), { penalties: true }) = no le llega ninguna penalización en ese momento. */
export const resist = (target, o) => ({ type: 'resist', target, ...o });
/** endAct(x, 'action-ends-after-start-of-turn'): si aún no actuó, se le acaba la acción; si ya actuó, le queda ese estado. */
export const endAct = (target = 'unit', orStatus) => clean({ type: 'end-action', target, orStatus });

/** Lo que la unidad puede hacer: can(condición?, ...propiedades) */
export const can = (...args) => {
  const flat = args.flat(Infinity);
  const cond = conditions(flat);
  return [clean({ when: 'always', if: cond, then: flat })];
};
/** canto(2), canto('remaining', { plus: 1, min: 2 }), canto('distance', { plus: 1, max: 4 }) */
export const canto = (spaces, o = {}) => ({ type: 'canto', spaces, ...o });
/** Canto que teletransporta: cantoAlly(2) = junto a un aliado a 2; cantoAlly(2, 2); cantoRecall; cantoSquare(3) = Unit 3×3. */
export const cantoAlly = (ally, within) => ({ type: 'canto', to: clean({ ally, within }) });
export const cantoRecall = { type: 'canto', to: 'origin' };
export const cantoSquare = (square) => ({ type: 'canto', to: { square } });
export const cantoControl = { type: 'canto-control' };
/** cantoAssist('reposition'); cantoAssist('swap', { spaces: 2 }) = Distant Swap; cantoAssist('sing') = Sing/Dance, una vez por turno; con { otherCanto: true }, solo con un Canto que no sea el de esta skill. */
export const cantoAssist = (how, o = {}) => ({ type: 'canto-assist', move: how, ...o });
export const refresher = { type: 'refresher' };
export const mov = (bonus) => ({ type: 'movement', bonus });
export const gravity = (only) => clean({ type: 'gravity', only });
export const pass = { type: 'pass' };
export const unslowed = { type: 'unslowed' };
export const pathfinder = { type: 'pathfinder' };
export const leap = { type: 'leap' };
export const chargeLine = (spaces, free) => clean({ type: 'charge', spaces, free });
/** Teletransporte a `within` casillas de un aliado (o rival) del grupo. */
export const warp = (nearGroup, within = 1) => ({ type: 'warp', near: nearGroup, within });
/** Teletransporte junto a cada rival a N casillas o menos: a la más cercana desde la que lo alcanza. */
export const approach = (foesWithin, o = {}) => ({ type: 'approach', foesWithin, ...o });
/** Los rivales que activan Canto a esas casillas o menos reciben Canto Control. */
export const curbCanto = (within) => ({ type: 'curb-canto', within });
/** Los aliados del grupo pueden ir a `within` casillas de la unidad. */
export const guide = (who, within = 1, o = {}) => ({ type: 'guide', who, within, ...o });
export const obstruct = (range1, range2) => clean({ type: 'obstruct', range1, range2 });
export const slowDiagonals = { type: 'slow-diagonals' };
/** blockWarps(4); blockWarps(3, 1) = solo a los de alcance 1. */
export const blockWarps = (within, range) => clean({ type: 'block-warps', within, range });
/** warpSpots(['ally', 'divine-vein', 'difficult'], 2, 2) = a las casillas así que estén a 2, y a 2 de ellas. */
export const warpSpots = (has, reach, within) => ({ type: 'warp-terrain', has, reach, within });
/** Alcance 1 y 2 como familias, para ally(), foes() y los filtros. */
export const MELEE = ['sword', 'lance', 'axe', 'breath', 'beast'];
export const RANGED = ['bow', 'dagger', 'tome', 'staff'];
/** Usar una asistencia no le carga el Special. */
export const noAssistCharge = { type: 'no-assist-charge' };
export const noAssists = { type: 'no-assists' };
export const falseStart = { type: 'no-start-of-turn' };
export const transforms = { type: 'transforms' };
/** Solo se transforma cuando lo dice `transforms`: `[can(ownTransform), can(turn('>=', 3), transforms)]`. */
export const ownTransform = { type: 'own-transform' };
export const onlyThisAgain = { type: 'only-this-again' };
export const movesFirst = { type: 'moves-first' };
/** A la unidad y a sus aliados a N casillas no les acaban la acción los rivales. */
export const keepsAction = (within) => ({ type: 'keeps-action', within });
/** immune({ penalties: true }) = nunca le llega ningún efecto Penalty; immune({ statuses: ['feud'], rowsColumns: 3 }) = ni a ella ni a sus aliados en 3 filas o columnas. */
export const immune = (o) => ({ type: 'immune', ...o });
/** Los rivales a esas casillas o menos pueden ir a la más cercana desde la que la alcanzan (estado Inevitable Death). */
export const lure = (within) => ({ type: 'lure', within });
export const countsTwice = { type: 'counts-twice' };
export const snare = { type: 'snare' };
export const ignoresSnare = { type: 'ignores-snare' };
export const keepsBonuses = { type: 'keeps-bonuses' };
/** Ella y sus aliados a N casillas no pierden sus Bonus por lo de los rivales al empezar el turno ni por sus botones. */
export const guardsBonuses = (within) => ({ type: 'guards-bonuses', within });
/** La "otra acción" que da ese estado a su equipo, hasta N veces por turno: moreAgain('share-spoils-plus', 2). */
export const moreAgain = (status, times) => ({ type: 'more-again', status, times });
/** style('Nombre', { assist: true, from: 1, to: 5 }) = Style para asistir; { rest: 2, restsIfGives: true } = solo descansa si dio otra acción a otro. */
export const style = (name, o = {}) => ({ type: 'style', name, ...o });
export const helpMove = (how) => ({ type: 'assist-move', move: how });
export const helpRange = (spaces) => ({ type: 'assist-range', spaces });
export const exclusiveAssist = { type: 'has-exclusive-assist' };

// ── Specials (campo `special`) ──
// Último argumento de una fórmula: una condición o { if, step, hpAtLeast }.
const extra = (x) => (x === undefined ? {} : x.type ? { if: x } : x);
const fx = (from, o, x) => clean({ from, ...o, ...extra(x) });
export const sp = {
  /** offensive(fórmulas…, { heal }) */
  offensive: (...f) => {
    const o = f.length && f[f.length - 1] && !('from' in f[f.length - 1]) ? f.pop() : {};
    return clean({ trigger: 'offensive', damage: f.length === 0 ? undefined : f.length === 1 ? f[0] : f, healPercent: o.heal });
  },
  /** Sin distancia = a cualquiera; against: { range: 1, reducePercent: 10 } = otro % contra ese alcance. */
  defensive: (reducePercent, distance, againstRange) => clean({ trigger: 'defensive', reducePercent, distance, againstRange }),
  miracle: { trigger: 'miracle' },
  afterCombat: { trigger: 'after-combat' },
  map: { trigger: 'map' },
  /** area(150, ['.x.', 'xtx', '.x.']): multiplicador y dibujo de la zona ('t' = el rival atacado; GUIA.md). */
  area: (multiplierPercent, area) => ({ trigger: 'before-combat', multiplierPercent, area }),
  stat: (s, percent, x) => fx('unit-stat', { stat: s, percent: amt(percent) }, x),
  greatest: (stats, percent, x) => fx('greatest-unit-stat', { stats: list(stats), percent }, x),
  foeStat: (s, percent, x) => fx('foe-stat', { stat: s, percent }, x),
  greatestOfBoth: (s, percent, x) => fx('greatest-of-both', { stat: s, percent }, x),
  base: (percent, x) => fx('base-damage', { percent }, x),
  foeDef: (percent, x) => fx('foe-mitigation', { percent }, x),
  missingHp: (percent, x) => fx('missing-hp', { percent }, x),
  flat: (amount, x) => fx('flat', { amount: amt(amount) }, x),
};
