/**
 * El combate en el mapa: saca del tablero lo que `runBattle` necesita saber de
 * alrededor (distancias, auras, apoyos, Savior, Special de área, Divine Veins y
 * lo que ya pasó en el turno). No calcula ningún combate: solo lo prepara.
 * Reglas y fuentes en docs/mecanicas/combate.md §11 y mapa.md §5–§6.
 */
import { applyAfterCombat, areaSpecialDamage, statsBeforeCombat, type BattleRules, type BattleUnit } from '../battle';
import type { CombatStats } from '../combat/simulate';
import { phantomStats } from '../skills/amount';
import { spentLimits } from '../skills/resolve';
import type { AllyMark, CombatSituation, NearbyUnit, SituationFlag, SkillEffectBlock, StatusData } from '../types';
import { ALL_SQUARES, distance, toGrid, type Board, type Square } from './board';
import { specialAreaOf, specialAreaSquares } from './area';
import { carriesOtherSavior, findSavior } from './savior';
import { fail, livingHeroes, matchBoard, matchHero, matchUnit, otherSide, squareOf, type Match, type MatchHero, type MatchState, type MatchUnit } from './state';

/** Divine Veins que ayudan a quien las puso; las demás perjudican al rival. */
export const HELPFUL_VEINS: ReadonlySet<string> = new Set(['divine-vein-stone']);

/** El tablero durante un combate: quien ataca ya se ha movido y quien protege está en la casilla del protegido. */
interface Field {
  readonly match: Match;
  readonly state: MatchState;
  readonly board: Board;
  readonly savior?: { readonly id: string; readonly protects: string };
}

interface Gap {
  readonly distance: number;
  readonly rowsColumns: number;
  readonly position?: readonly [number, number];
}

function gapBetween(field: Field, a: string, b: string): Gap {
  // El protegido cuenta como si estuviera al lado de quien lo protege.
  // TODO(verificar): para los demás, sigue en su casilla (la misma en la que combate quien lo protege).
  const { savior } = field;
  if (savior && [a, b].includes(savior.id) && [a, b].includes(savior.protects)) return { distance: 1, rowsColumns: 1 };
  const p = toGrid(squareOf(field.match, field.state, a));
  const q = toGrid(squareOf(field.match, field.state, b));
  const position = [Math.abs(p.line - q.line), Math.abs(p.column - q.column)] as const;
  return { distance: position[0] + position[1], rowsColumns: 2 * Math.min(...position) + 1, position };
}

/** La unidad tal como está en la partida, sin nada de alrededor. */
function fighter(match: Match, state: MatchState, id: string): BattleUnit {
  const hero = matchHero(match, id);
  const u = matchUnit(state, id);
  const vein = u.square === null ? undefined : state.veins[u.square];
  const affected = vein && HELPFUL_VEINS.has(vein.status) === (vein.side === hero.side);
  return {
    unit: hero.unit,
    build: hero.build,
    skills: hero.skills,
    hp: u.hp,
    ...(u.specialCount === null ? {} : { specialCount: u.specialCount }),
    bonuses: u.bonuses,
    penalties: u.penalties,
    statuses: [...u.statuses, ...(affected ? [vein.status] : [])].map((s) => match.status(s) ?? fail(`No existe el estado ${s}`)),
    greatTalent: u.greatTalent,
    situation: { flags: u.flags },
  };
}

/** Los stats de una unidad solo dependen de cómo está ella: se calculan una vez por estado suyo. */
const statsCache = new WeakMap<MatchUnit, CombatStats>();

/** Stats de una unidad fuera del combate: los de la ficha con Great Talent, bonus y penalizaciones. */
export function unitStats(match: Match, state: MatchState, id: string): CombatStats {
  const u = matchUnit(state, id);
  const known = statsCache.get(u);
  if (known) return known;
  const stats = statsBeforeCombat(fighter(match, state, id));
  statsCache.set(u, stats);
  return stats;
}

/** Lo que lleva o tiene puesto hace eficaces sus golpes contra dragones. */
const slaysDragons = (effects: readonly SkillEffectBlock[]): boolean =>
  effects.some((b) => b.when === 'during-combat' && !b.if && !b.aura && b.then.some((e) => e.type === 'effective-against' && e.targets.includes('breath')));

/** El aliado cumple lo que pide la skill (campo `marks`), también por sus estados (wiki, "Effective against dragons note"). */
function hasMark(ally: MatchHero, statuses: readonly StatusData[], mark: AllyMark): boolean {
  switch (mark) {
    case 'dragon-slayer':
      return ally.skills.some((s) => s.slot === 'weapon' && (s.effectiveAgainst ?? []).includes('breath')) || [...ally.skills, ...statuses].some((s) => slaysDragons(s.effects));
    case 'beast-dancer':
      return ally.unit.weaponType.endsWith('-beast') && (ally.unit.dancer ?? false);
  }
}

const fought = (u: { readonly attacks: number; readonly defenses: number }): boolean => u.attacks + u.defenses > 0;

/** `other`, vista desde `center`, que combate contra `foe` (fuera del combate, nadie). */
function nearbyUnit(field: Field, other: MatchHero, center: MatchHero, foe: string | null): NearbyUnit {
  const { match, state } = field;
  const u = matchUnit(state, other.id);
  const kinds = u.statuses.map((s) => match.status(s)?.kind);
  const toFoe = foe === null ? null : gapBetween(field, foe, other.id);
  const seen: NearbyUnit = {
    id: other.id,
    ...gapBetween(field, center.id, other.id),
    ...(toFoe ? { foeDistance: toFoe.distance, foeRowsColumns: toFoe.rowsColumns } : {}),
    ...(toFoe?.position ? { foePosition: toFoe.position } : {}),
    moveType: other.unit.moveType,
    weaponType: other.unit.weaponType,
    statuses: u.statuses,
    bonusEffects: kinds.filter((k) => k === 'bonus').length,
    penaltyEffects: kinds.filter((k) => k === 'penalty').length,
    bonuses: u.bonuses,
    penalties: u.penalties,
    hp: u.hp,
    maxHp: other.maxHp,
    hpPercent: (u.hp * 100) / other.maxHp,
    acted: u.hasActed,
    greatTalent: u.greatTalent,
    stats: unitStats(match, state, other.id),
    phantom: phantomStats(other.skills),
    mythic: other.unit.mythic !== undefined,
    otherTitle: !other.unit.origins.some((o) => center.unit.origins.includes(o)),
  };
  if (other.side !== center.side) return seen;
  const { partner } = center;
  const statuses = u.statuses.flatMap((s) => match.status(s) ?? []);
  const silenced = statuses.some((s) => s.silencesAuras);
  const auraStatuses = statuses.filter((s) => s.effects.some((b) => 'aura' in b && b.aura));
  const team = foe === null ? [] : livingHeroes(match, state, other.side).filter((h) => h.id !== other.id);
  return {
    ...seen,
    // La Captain Skill solo actúa si la lleva el capitán.
    skills: silenced ? [] : other.skills.filter((s) => s.slot !== 'captain' || other.isCaptain),
    ...(auraStatuses.length > 0 ? { auraStatuses } : {}),
    ...(foe === null ? {} : { alliesAt: team.map((h) => gapBetween(field, other.id, h.id).distance) }),
    ...(partner?.id === other.id
      ? { partner: true, allySupport: partner.rank, ...(partner.bouquet ? { bouquet: partner.bouquet } : {}) }
      : {}),
    target: center.targets.includes(other.id),
    choosesUnit: other.targets.includes(center.id),
    marked: center.skills.some((s) => s.marks !== undefined && hasMark(other, statuses, s.marks)),
    engaged: other.skills.some((s) => s.slot === 'emblem'),
    titles: other.unit.origins,
    flags: [...u.flags, ...(fought(u) ? (['fought'] as const) : []), ...(u.assisted ? (['used-assist'] as const) : []), ...(other.partner ? (['partner-in-team'] as const) : [])],
    usedEffects: [...spentLimits(u.used), ...spentLimits(state.sides[other.side].used)],
  };
}

/**
 * Las demás unidades del tablero vistas desde una, fuera del combate. Con
 * `itself`, `all` incluye también a la propia unidad (a 0 casillas).
 */
export function neighborsOf(match: Match, state: MatchState, id: string, itself = false): Readonly<Record<'allies' | 'foes' | 'all', readonly NearbyUnit[]>> {
  const field: Field = { match, state, board: match.board };
  const center = matchHero(match, id);
  const see = (h: MatchHero) => nearbyUnit(field, h, center, null);
  const own = livingHeroes(match, state, center.side);
  const allies = own.filter((h) => h.id !== id).map(see);
  const foes = livingHeroes(match, state, otherSide(center.side)).map(see);
  return { allies, foes, all: [...allies, ...foes, ...(itself ? own.filter((h) => h.id === id).map(see) : [])] };
}

/** Hay cerca de esas casillas algún terreno o Divine Vein de los que miran Airspace o Mastery. */
function terrainNear(field: Field, squares: readonly Square[], impassableToo: boolean): boolean {
  return ALL_SQUARES.some((square) => {
    if (!squares.some((s) => distance(s, square) <= 2)) return false;
    if (field.state.veins[square]) return true;
    const { terrain } = field.board.tiles.get(square)!;
    // TODO(verificar): que los muros no cuenten como "intransitables para quien no vuela".
    return terrain === 'forest' || terrain === 'trench' || (impassableToo && (terrain === 'water' || terrain === 'mountain'));
  });
}

/** Lo único que el tablero no sabe y se marca a mano en la unidad: lo demás de `flags` lo pone él. */
export const HAND_FLAGS: readonly SituationFlag[] = ['transformed', 'map-effect-used'];

/** Las marcas que no dependen de contra quién combate: valen también fuera del combate. */
function flagsOf(field: Field, id: string): SituationFlag[] {
  const { match, state } = field;
  const hero = matchHero(match, id);
  const u = matchUnit(state, id);
  const team = state.sides[hero.side];
  const at = squareOf(match, state, id);
  const vein = state.veins[at];
  const pairs = [...match.heroes.values()].filter((h) => h.side === hero.side && h.id !== id && h.partner !== null && h.partner.id !== id);
  const near = new Set(livingHeroes(match, state, hero.side).filter((h) => h.id !== id && gapBetween(field, id, h.id).distance <= 3).map((h) => h.id));
  const marks: readonly (readonly [SituationFlag, boolean])[] = [
    ['acted', u.hasActed],
    ['fought', fought(u)],
    ['fought-before', u.foughtBefore],
    ['area-hit', u.areaHit],
    ['team-fought', state.combats > 0],
    ['team-fought-twice', state.combats > 1],
    ['team-lost', team.lost > 0],
    ['team-lost-twice', team.lost > 1],
    ['team-lost-before', team.lostBefore > 0],
    ['rough-nearby', terrainNear(field, [at], false)],
    ['any-divine-vein', vein !== undefined],
    ['own-divine-vein', vein?.side === hero.side],
    ['partner-in-team', hero.partner !== null],
    ['other-savior', carriesOtherSavior(hero)],
    ['s-plus-pair', hero.partner?.rank === 'S+' && matchUnit(state, hero.partner.id).square !== null],
    ['ally-pair', pairs.length > 0],
    ['ally-pair-nearby', pairs.some((h) => near.has(h.id) && near.has(h.partner!.id))],
  ];
  return marks.flatMap(([flag, on]) => (on ? [flag] : []));
}

export const ownFlags = (match: Match, state: MatchState, id: string): SituationFlag[] => flagsOf({ match, state, board: match.board }, id);

/** Lo que rodea a `id` en su combate contra `foe`. */
function situationOf(field: Field, id: string, foe: string, role: { readonly starts: boolean; readonly cadenza: boolean; readonly style: boolean }): CombatSituation {
  const { match, state, savior } = field;
  const hero = matchHero(match, id);
  const u = matchUnit(state, id);
  const at = squareOf(match, state, id);
  const allies = livingHeroes(match, state, hero.side).filter((h) => h.id !== id);
  const foes = livingHeroes(match, state, otherSide(hero.side)).filter((h) => h.id !== foe);
  const gap = gapBetween(field, id, foe);
  const previous = role.starts ? u.attacks : u.defenses;

  const flags = new Set<SituationFlag>([...u.flags, ...flagsOf(field, id)]);
  const mark = (flag: SituationFlag, on: boolean) => {
    if (on) flags.add(flag);
  };
  mark('cadenza', role.starts && role.cadenza);
  mark('style', role.starts && role.style);
  mark('savior', savior?.id === id);
  // Goddess Bearer y parecidas: los combates recibidos desde lejos no cuentan.
  mark('second-combat', previous > 0 && (role.starts ? u.attacks : u.defenses - u.farDefenses) <= 1);
  mark('foe-in-line', gap.rowsColumns === 1);
  mark('foe-in-3-lines', gap.rowsColumns !== undefined && gap.rowsColumns <= 3);
  mark('terrain-nearby', terrainNear(field, [at, squareOf(match, state, foe)], true));

  return {
    allies: allies.map((h) => nearbyUnit(field, h, hero, foe)),
    foes: foes.map((h) => nearbyUnit(field, h, hero, foe)),
    isCaptain: hero.isCaptain,
    firstCombatThisTurn: previous === 0,
    ...(gap.position ? { foePosition: gap.position } : {}),
    flags: [...flags],
    // También los del equipo entero (Goddess of Fate).
    usedEffects: [...spentLimits(u.used), ...spentLimits(state.sides[hero.side].used)],
  };
}

export interface BattleOrder {
  readonly unit: string;
  readonly to: Square;
  readonly target: string;
  readonly cadenza?: boolean;
  /** Ataca con el Style de sus skills: desde donde esté el rival. */
  readonly style?: boolean;
  /** Casillas movidas, si ya se saben (Cadenza conserva las de la acción). */
  readonly spacesMoved?: number;
}

/** Special de área: a quién alcanza y con cuánto daño, antes del combate. */
export interface AreaStrike {
  readonly squares: ReadonlySet<Square>;
  readonly hits: readonly { readonly unit: string; readonly damage: number; readonly hp: number }[];
}

export interface PreparedBattle {
  readonly attacker: BattleUnit;
  readonly defender: BattleUnit;
  readonly rules: BattleRules;
  /** Quien defiende: el rival elegido o quien lo protege con Savior. */
  readonly defenderId: string;
  /** El rival elegido, si lo protege otro. */
  readonly protectedId: string | null;
  /** null si el Special de área no se activa (o no lleva). */
  readonly area: AreaStrike | null;
}

/** Todo lo que `runBattle` necesita para ese ataque, sacado de la partida. */
export function prepareBattle(match: Match, state: MatchState, order: BattleOrder): PreparedBattle {
  const { unit, target, cadenza = false, style = false } = order;
  const from = squareOf(match, state, unit);
  const at = squareOf(match, state, target);
  const role = { cadenza, style };
  const rules: BattleRules = {
    summonerDuels: true,
    turn: state.turn,
    spacesMoved: order.spacesMoved ?? distance(from, order.to),
    // Un Style o Cadenza pueden atacar desde otra distancia que la del arma.
    ...(cadenza || style ? { distance: distance(order.to, at) } : {}),
  };
  const board = matchBoard(match, state);
  const place = (s: MatchState, id: string, change: { readonly square?: Square; readonly hp?: number }): MatchState => ({
    ...s,
    units: { ...s.units, [id]: { ...matchUnit(s, id), ...change } },
  });
  const pair = (field: Field, foe: string) => ({
    attacker: { ...fighter(match, field.state, unit), situation: situationOf(field, unit, foe, { ...role, starts: true }) },
    defender: { ...fighter(match, field.state, foe), situation: situationOf(field, foe, unit, { ...role, starts: false }) },
  });
  let field: Field = { match, board, state: place(state, unit, { square: order.to }) };

  // 1. Special de área: cada rival de la zona recibe el suyo, y Savior va después.
  const shape = specialAreaOf(matchHero(match, unit).skills);
  let area: AreaStrike | null = null;
  if (shape) {
    const squares = specialAreaSquares(shape, order.to, at);
    const hits: { unit: string; damage: number; hp: number }[] = [];
    let after = field.state;
    for (const foe of livingHeroes(match, state, matchHero(match, target).side)) {
      if (!squares.has(squareOf(match, state, foe.id))) continue;
      const p = pair(field, foe.id);
      const damage = areaSpecialDamage(p.attacker, p.defender, rules);
      if (damage === null) continue;
      const hp = applyAfterCombat(matchUnit(state, foe.id).hp, foe.maxHp, -damage);
      hits.push({ unit: foe.id, damage, hp });
      after = place(after, foe.id, { hp });
    }
    if (hits.length > 0) {
      area = { squares, hits };
      field = { ...field, state: after };
    }
  }

  // 2. Savior: quien protege combate en la casilla del protegido.
  const savior = findSavior(match, field.state, unit, target, style);
  const defenderId = savior ?? target;
  const hitDefender = area?.hits.some((h) => h.unit === defenderId) ?? false;
  if (savior) field = { ...field, state: place(field.state, savior, { square: at }), savior: { id: savior, protects: target } };
  // El daño de área del rival que combate lo calcula runBattle: aquí, sus HP de antes.
  const { attacker, defender } = pair(field, defenderId);
  const flags: readonly SituationFlag[] = [...(defender.situation.flags ?? []), ...(area && !hitDefender ? (['out-of-area'] as const) : [])];
  return {
    attacker,
    defender: { ...defender, hp: matchUnit(state, defenderId).hp, situation: { ...defender.situation, flags } },
    rules,
    defenderId,
    protectedId: savior ? target : null,
    area,
  };
}
