/**
 * Casos golden: batallas reales del juego (formato en
 * tests/golden/README.md). Aquí se leen, se validan, se convierten en entradas
 * de runBattle y se comparan con lo que dio el juego.
 *
 * Una diferencia con el juego es un error del motor (o del caso), nunca del
 * juego.
 */
import { asSacredSeal, type BattleResult, type BattleRules, type BattleUnit } from '../../src/engine/battle';
import { buildProblems } from '../../src/engine/stats';
import type {
  CombatSituation,
  CombatStatKey,
  NearbyUnit,
  SkillData,
  SkillSlot,
  StatKey,
  Stats,
  StatusData,
  UnitBuild,
  UnitData,
} from '../../src/engine/types';
import { ALLY_SUPPORT_RANKS, COMBAT_STAT_KEYS, MOVE_TYPES, SITUATION_FLAGS, SKILL_SLOTS, STAT_KEYS, SUMMONER_SUPPORT_RANKS } from '../../src/engine/types';
import { isWeaponTypeId } from '../../src/engine/weapons';

/** Unidad cercana de un caso: como en el motor, con las skills por id. */
export type GoldenNearby = Omit<NearbyUnit, 'skills' | 'bonusEffects' | 'penaltyEffects'> & { readonly skills?: readonly string[] };

export type GoldenSituation = Omit<CombatSituation, 'allies' | 'foes'> & {
  readonly allies?: readonly GoldenNearby[];
  readonly foes?: readonly GoldenNearby[];
};

export interface GoldenSide {
  readonly unit: string;
  readonly asset: StatKey | null;
  readonly flaw: StatKey | null;
  readonly merges: number;
  readonly dragonflowers: number;
  readonly resplendent: boolean;
  readonly summonerSupport: UnitBuild['summonerSupport'];
  /** Ventaja ascendida, Vignettes (0 a 2), Aide's Essence y merges del Emblem del anillo. */
  readonly ascended?: StatKey;
  readonly vignettes?: number;
  readonly aidesEssence?: boolean;
  /** Stats que le dan los legendarios o míticos de su equipo por su bendición (ej. { "hp": 3 }). */
  readonly blessingBonus?: Readonly<Partial<Stats>>;
  readonly pairUp?: Readonly<Partial<Record<CombatStatKey, number>>>;
  readonly engageMerges?: number;
  /** Merges del Chosen Hero que lo eligió (el "+N" del icono junto a la bendición). */
  readonly chosenMerges?: number;
  /** Great Talent que ya tenía al empezar el combate. */
  readonly greatTalent?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Id de cada skill; un arma refinada va como "arma#ruta" (ej. "missiletainn-tome#atk"). */
  readonly skills: Readonly<Partial<Record<SkillSlot, string>>>;
  /**
   * Skills que solo actúan fuera del combate (ej. un Chill que ya se aplicó):
   * no se usan en la simulación. Sus efectos, si los hay, se escriben como
   * bonuses/penalties.
   */
  readonly outOfCombat?: readonly string[];
  readonly hp?: number;
  readonly specialCount?: number;
  readonly bonuses?: Readonly<Partial<Record<CombatStatKey, number>>>;
  readonly penalties?: Readonly<Partial<Record<CombatStatKey, number>>>;
  readonly defensiveTerrain?: boolean;
  /** Ids de los estados activos (data/statuses.json): Guard, Panic… */
  readonly statuses?: readonly string[];
  /** Aliados y otros rivales cercanos, si es capitán y lo demás del mapa (flags). */
  readonly situation?: GoldenSituation;
}

export interface GoldenExpectedSide {
  /** Stats de la ficha (nivel 40 + bonus fijos de las skills). */
  readonly stats?: Partial<Stats>;
  /** HP al terminar los golpes, sin lo de después del combate. */
  readonly hpAfterCombat?: number;
  /** HP final, con el daño y la curación de después del combate. */
  readonly hpFinal?: number;
  readonly specialCountEnd?: number;
  /**
   * Cambio de stats en combate que muestra el pronóstico (fila "Atk +6"…):
   * stats en combate − stats de antes del combate (ficha + bonus −
   * penalizaciones visibles). Incluye el bonus de rango 1 de Summoner Duels.
   */
  readonly combatChanges?: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Daño de cada golpe de este lado, en orden ("32 ×2" → [32, 32]). */
  readonly hits?: readonly number[];
  /**
   * Golpes previstos del pronóstico ("99×3" → 3; "−", sin contraataque → 0).
   * Son los del plan de ataques, aunque el combate termine antes.
   */
  readonly plannedStrikes?: number;
}

export interface GoldenStrike {
  readonly side: 'attacker' | 'defender';
  readonly damage: number;
}

/** Reglas de runBattle para un caso. */
export function caseRules(c: GoldenCase): BattleRules {
  return {
    summonerDuels: c.summonerDuels ?? true,
    turn: c.turn ?? 1,
    spacesMoved: c.spacesMoved ?? 0,
    ...(c.distance !== undefined ? { distance: c.distance } : {}),
  };
}

export interface GoldenCase {
  readonly id: string;
  readonly description: string;
  /** Qué se vio en el juego: pantalla de pronóstico o resultado del combate. */
  readonly source: 'forecast' | 'result';
  /**
   * El combate fue en Summoner Duels (aplica sus reglas, como el bonus de
   * rango 1). Por defecto, sí: es el modo que simula el proyecto.
   */
  readonly summonerDuels?: boolean;
  /** Se jugó con la opción "Lv.40, No Support" (por defecto, no). Los merges y el apoyo se ponen igual. */
  readonly noSupport?: boolean;
  /** Turno del combate (por defecto, 1). */
  readonly turn?: number;
  /** Casillas entre donde empezó y donde acabó quien inicia (por defecto, 0). */
  readonly spacesMoved?: number;
  /** Casillas entre los dos, si no es el alcance del arma del atacante (Style de alcance, Cadenza). */
  readonly distance?: number;
  readonly attacker: GoldenSide;
  readonly defender: GoldenSide;
  readonly expected: {
    readonly attacker?: GoldenExpectedSide;
    readonly defender?: GoldenExpectedSide;
    readonly aoeDamage?: number;
    /** Golpes en orden, con su daño (como en el registro golpe a golpe). */
    readonly strikes?: readonly GoldenStrike[];
  };
  readonly notes?: string;
}

/** Lo que el motor necesita para buscar unidades y skills. */
export interface GoldenLookup {
  readonly unit: (id: string) => UnitData | undefined;
  /** Skill implementada en data/skills/. */
  readonly skill: (id: string) => SkillData | undefined;
  /** Existe en el catálogo (data/catalog/), aunque no esté implementada. */
  readonly inCatalog: (id: string) => boolean;
  /** Estado de data/statuses.json. */
  readonly status: (id: string) => StatusData | undefined;
}

// ── Validación del formato ────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => Number.isInteger(v);

function checkKeys(o: Obj, allowed: readonly string[], where: string, problems: string[]): void {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) problems.push(`${where}: campo desconocido "${k}"`);
}

function checkStatMap(v: unknown, keys: readonly string[], where: string, problems: string[]): void {
  if (v === undefined) return;
  if (!isObj(v)) return void problems.push(`${where}: debe ser un objeto`);
  for (const [k, n] of Object.entries(v)) {
    if (!keys.includes(k)) problems.push(`${where}: stat desconocido "${k}"`);
    if (!isInt(n)) problems.push(`${where}.${k}: debe ser un entero`);
  }
}

const isIdList = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');

function checkNearby(v: unknown, where: string, problems: string[], allies: boolean): void {
  if (v === undefined) return;
  if (!Array.isArray(v)) return void problems.push(`${where}: lista de { distance, moveType?, weaponType? }`);
  v.forEach((u: unknown, i) => {
    const w = `${where}[${i}]`;
    if (!isObj(u)) return void problems.push(`${w}: debe ser un objeto`);
    checkKeys(
      u,
      ['distance', 'moveType', 'weaponType', 'rowsColumns', 'position', 'statuses', 'bonuses', 'penalties', 'hpPercent', 'acted',
        ...(allies ? ['skills', 'greatTalent', 'stats', 'foeDistance', 'foeRowsColumns', 'partner', 'allySupport', 'bouquet', 'target', 'engaged', 'mythic', 'titles', 'hp', 'marked'] : [])],
      w,
      problems,
    );
    for (const k of ['rowsColumns', 'foeRowsColumns'] as const) {
      if (u[k] !== undefined && (!isInt(u[k]) || u[k] < 1 || u[k] % 2 === 0)) problems.push(`${w}.${k}: entero impar`);
    }
    if (u.position !== undefined && !(Array.isArray(u.position) && u.position.length === 2 && u.position.every((n) => isInt(n) && n >= 0))) {
      problems.push(`${w}.position: [casillas en vertical, casillas en horizontal]`);
    }
    if (u.foeDistance !== undefined && (!isInt(u.foeDistance) || u.foeDistance < 1)) problems.push(`${w}.foeDistance: entero desde 1`);
    if (u.hpPercent !== undefined && (!isInt(u.hpPercent) || u.hpPercent < 1 || u.hpPercent > 100)) problems.push(`${w}.hpPercent: de 1 a 100`);
    if (u.hp !== undefined && (!isInt(u.hp) || u.hp < 1)) problems.push(`${w}.hp: entero desde 1`);
    for (const k of ['acted', 'partner', 'target', 'engaged', 'mythic', 'marked'] as const) {
      if (u[k] !== undefined && typeof u[k] !== 'boolean') problems.push(`${w}.${k}: true o false`);
    }
    if (u.allySupport !== undefined && !ALLY_SUPPORT_RANKS.includes(u.allySupport as never)) problems.push(`${w}.allySupport: uno de ${ALLY_SUPPORT_RANKS.join(', ')}`);
    if (u.bouquet !== undefined && !(Array.isArray(u.bouquet) && u.bouquet.length === 2 && u.bouquet.every((k) => COMBAT_STAT_KEYS.includes(k as never)))) {
      problems.push(`${w}.bouquet: los dos stats del ramo (ej. ["atk", "spd"])`);
    }
    if (u.titles !== undefined && !isIdList(u.titles)) problems.push(`${w}.titles: lista de juegos de origen`);
    for (const k of ['statuses', 'skills'] as const) if (u[k] !== undefined && !isIdList(u[k])) problems.push(`${w}.${k}: lista de ids`);
    for (const k of ['bonuses', 'penalties', 'greatTalent', 'stats'] as const) checkStatMap(u[k], COMBAT_STAT_KEYS, `${w}.${k}`, problems);
    if (!isInt(u.distance) || u.distance < 1) problems.push(`${w}.distance: entero desde 1`);
    if (u.moveType !== undefined && !MOVE_TYPES.includes(u.moveType as never)) problems.push(`${w}.moveType: tipo de movimiento`);
    if (u.weaponType !== undefined && !isWeaponTypeId(u.weaponType)) problems.push(`${w}.weaponType: tipo de arma`);
  });
}

function checkSituation(v: unknown, where: string, problems: string[]): void {
  if (v === undefined) return;
  if (!isObj(v)) return void problems.push(`${where}: debe ser un objeto`);
  checkKeys(v, ['allies', 'foes', 'isCaptain', 'firstCombatThisTurn', 'flags'], where, problems);
  checkNearby(v.allies, `${where}.allies`, problems, true);
  checkNearby(v.foes, `${where}.foes`, problems, false);
  if (v.flags !== undefined && !(isIdList(v.flags) && v.flags.every((f) => SITUATION_FLAGS.includes(f as never)))) {
    problems.push(`${where}.flags: lista de ${SITUATION_FLAGS.join(', ')}`);
  }
  if (v.isCaptain !== undefined && typeof v.isCaptain !== 'boolean') problems.push(`${where}.isCaptain: true o false`);
  if (v.firstCombatThisTurn !== undefined && typeof v.firstCombatThisTurn !== 'boolean') {
    problems.push(`${where}.firstCombatThisTurn: true o false`);
  }
}

function checkSide(v: unknown, where: string, problems: string[]): void {
  if (!isObj(v)) return void problems.push(`${where}: debe ser un objeto`);
  checkKeys(
    v,
    ['unit', 'asset', 'flaw', 'merges', 'dragonflowers', 'resplendent', 'summonerSupport', 'ascended', 'vignettes',
      'aidesEssence', 'blessingBonus', 'pairUp', 'engageMerges', 'chosenMerges', 'greatTalent', 'skills', 'outOfCombat',
      'hp', 'specialCount', 'bonuses', 'penalties', 'defensiveTerrain', 'statuses', 'situation'],
    where,
    problems,
  );
  if (typeof v.unit !== 'string') problems.push(`${where}.unit: falta el id de la unidad`);
  for (const k of ['asset', 'flaw'] as const) {
    if (v[k] !== null && !STAT_KEYS.includes(v[k] as StatKey)) problems.push(`${where}.${k}: stat o null`);
  }
  if (!isInt(v.merges)) problems.push(`${where}.merges: entero`);
  if (!isInt(v.dragonflowers)) problems.push(`${where}.dragonflowers: entero`);
  if (v.ascended !== undefined && !STAT_KEYS.includes(v.ascended as StatKey)) problems.push(`${where}.ascended: stat`);
  for (const k of ['vignettes', 'engageMerges', 'chosenMerges'] as const) if (v[k] !== undefined && !isInt(v[k])) problems.push(`${where}.${k}: entero`);
  if (v.aidesEssence !== undefined && typeof v.aidesEssence !== 'boolean') problems.push(`${where}.aidesEssence: true o false`);
  checkStatMap(v.blessingBonus, STAT_KEYS, `${where}.blessingBonus`, problems);
  checkStatMap(v.pairUp, COMBAT_STAT_KEYS, `${where}.pairUp`, problems);
  checkStatMap(v.greatTalent, COMBAT_STAT_KEYS, `${where}.greatTalent`, problems);
  if (typeof v.resplendent !== 'boolean') problems.push(`${where}.resplendent: true o false`);
  if (!SUMMONER_SUPPORT_RANKS.includes(v.summonerSupport as UnitBuild['summonerSupport'])) {
    problems.push(`${where}.summonerSupport: uno de ${SUMMONER_SUPPORT_RANKS.join(', ')}`);
  }
  if (!isObj(v.skills)) problems.push(`${where}.skills: debe ser un objeto`);
  else {
    for (const [slot, id] of Object.entries(v.skills)) {
      if (!SKILL_SLOTS.includes(slot as SkillSlot)) problems.push(`${where}.skills: ranura desconocida "${slot}"`);
      if (typeof id !== 'string') problems.push(`${where}.skills.${slot}: id de skill`);
    }
  }
  if (v.outOfCombat !== undefined && !(Array.isArray(v.outOfCombat) && v.outOfCombat.every((s) => typeof s === 'string'))) {
    problems.push(`${where}.outOfCombat: lista de ids`);
  }
  for (const k of ['hp', 'specialCount'] as const) {
    if (v[k] !== undefined && !isInt(v[k])) problems.push(`${where}.${k}: entero`);
  }
  checkStatMap(v.bonuses, COMBAT_STAT_KEYS, `${where}.bonuses`, problems);
  checkStatMap(v.penalties, COMBAT_STAT_KEYS, `${where}.penalties`, problems);
  if (v.defensiveTerrain !== undefined && typeof v.defensiveTerrain !== 'boolean') {
    problems.push(`${where}.defensiveTerrain: true o false`);
  }
  if (v.statuses !== undefined) {
    const list: unknown = v.statuses;
    if (!Array.isArray(list) || !list.every((s) => typeof s === 'string')) problems.push(`${where}.statuses: lista de ids de estados`);
    else if (new Set(list).size !== list.length) problems.push(`${where}.statuses: tiene repetidos`);
  }
  checkSituation(v.situation, `${where}.situation`, problems);
}

function checkExpectedSide(v: unknown, where: string, problems: string[]): void {
  if (v === undefined) return;
  if (!isObj(v)) return void problems.push(`${where}: debe ser un objeto`);
  checkKeys(v, ['stats', 'hpAfterCombat', 'hpFinal', 'specialCountEnd', 'combatChanges', 'hits', 'plannedStrikes'], where, problems);
  checkStatMap(v.stats, STAT_KEYS, `${where}.stats`, problems);
  checkStatMap(v.combatChanges, COMBAT_STAT_KEYS, `${where}.combatChanges`, problems);
  if (v.hits !== undefined && !(Array.isArray(v.hits) && v.hits.every((n) => isInt(n) && n >= 0))) {
    problems.push(`${where}.hits: lista de daños (enteros desde 0)`);
  }
  for (const k of ['hpAfterCombat', 'hpFinal', 'specialCountEnd'] as const) {
    if (v[k] !== undefined && !isInt(v[k])) problems.push(`${where}.${k}: entero`);
  }
}

/** Valida el archivo de casos. Devuelve los problemas (vacío = válido). */
export function validateCases(json: unknown): { cases: GoldenCase[]; problems: string[] } {
  const problems: string[] = [];
  if (!isObj(json) || !Array.isArray(json.cases)) {
    return { cases: [], problems: ['el archivo debe tener la forma { "cases": [...] }'] };
  }
  const ids = new Set<string>();
  json.cases.forEach((c: unknown, i) => {
    const where = `cases[${i}]`;
    if (!isObj(c)) return void problems.push(`${where}: debe ser un objeto`);
    checkKeys(c, ['id', 'description', 'source', 'summonerDuels', 'noSupport', 'turn', 'spacesMoved', 'distance', 'attacker', 'defender', 'expected', 'notes'], where, problems);
    if (c.summonerDuels !== undefined && typeof c.summonerDuels !== 'boolean') problems.push(`${where}.summonerDuels: true o false`);
    if (c.noSupport !== undefined && typeof c.noSupport !== 'boolean') problems.push(`${where}.noSupport: true o false`);
    if (c.turn !== undefined && (!isInt(c.turn) || c.turn < 1)) problems.push(`${where}.turn: entero desde 1`);
    if (c.spacesMoved !== undefined && (!isInt(c.spacesMoved) || c.spacesMoved < 0)) problems.push(`${where}.spacesMoved: entero desde 0`);
    if (c.distance !== undefined && (!isInt(c.distance) || c.distance < 1)) problems.push(`${where}.distance: entero desde 1`);
    if (typeof c.id !== 'string' || c.id === '') problems.push(`${where}.id: falta`);
    else if (ids.has(c.id)) problems.push(`${where}.id: repetido "${c.id}"`);
    else ids.add(c.id);
    if (typeof c.description !== 'string') problems.push(`${where}.description: falta`);
    if (c.source !== 'forecast' && c.source !== 'result') problems.push(`${where}.source: "forecast" o "result"`);
    checkSide(c.attacker, `${where}.attacker`, problems);
    checkSide(c.defender, `${where}.defender`, problems);
    if (!isObj(c.expected)) return void problems.push(`${where}.expected: debe ser un objeto`);
    const e = c.expected;
    checkKeys(e, ['attacker', 'defender', 'aoeDamage', 'strikes'], `${where}.expected`, problems);
    checkExpectedSide(e.attacker, `${where}.expected.attacker`, problems);
    checkExpectedSide(e.defender, `${where}.expected.defender`, problems);
    if (e.aoeDamage !== undefined && !isInt(e.aoeDamage)) problems.push(`${where}.expected.aoeDamage: entero`);
    if (e.strikes !== undefined) {
      if (!Array.isArray(e.strikes)) problems.push(`${where}.expected.strikes: lista`);
      else {
        e.strikes.forEach((s: unknown, j) => {
          if (!isObj(s) || (s.side !== 'attacker' && s.side !== 'defender') || !isInt(s.damage)) {
            problems.push(`${where}.expected.strikes[${j}]: { "side": "attacker" | "defender", "damage": entero }`);
          }
        });
      }
    }
    const nothing = !e.attacker && !e.defender && e.aoeDamage === undefined && e.strikes === undefined;
    if (nothing) problems.push(`${where}.expected: no tiene nada que comparar`);
  });
  return { cases: problems.length === 0 ? (json.cases as GoldenCase[]) : [], problems };
}

// ── Preparación ───────────────────────────────────────────────────────────

export type Prepared =
  | { readonly ready: true; readonly attacker: BattleUnit; readonly defender: BattleUnit }
  /** Falta implementar algo: el caso queda pendiente (no es un fallo del motor todavía). */
  | { readonly ready: false; readonly missing: readonly string[] };

/**
 * Convierte un caso en entradas de runBattle. Lanza un error si el caso está
 * mal escrito (unidad o skill inexistente, build imposible); si solo faltan
 * skills por implementar, lo devuelve como pendiente.
 */
export function prepareCase(c: GoldenCase, lookup: GoldenLookup): Prepared {
  const missing: string[] = [];
  const sides = (['attacker', 'defender'] as const).map((key) => {
    const side = c[key];
    const where = `${c.id} (${key === 'attacker' ? 'atacante' : 'defensor'})`;
    const unit = lookup.unit(side.unit);
    if (!unit) throw new Error(`${where}: no existe la unidad "${side.unit}"`);

    const outOfCombat = new Set(side.outOfCombat ?? []);
    const skills: SkillData[] = [];
    let unknownAssist: string | null = null;
    const used: Partial<Record<SkillSlot, string>> = {};
    for (const slot of SKILL_SLOTS) {
      const id = side.skills[slot];
      if (id === undefined) continue;
      const skill = lookup.skill(id);
      // Los anillos de Engage no están en el catálogo: solo en data/skills/emblems.json.
      if (!lookup.inCatalog(id) && skill?.slot !== 'emblem') throw new Error(`${where}: la skill "${id}" no existe en el catálogo`);
      if (outOfCombat.has(id)) continue;
      if (!skill) {
        if (slot === 'assist') unknownAssist = id;
        // Las asistencias son acciones del mapa: solo hacen falta si otra skill pregunta por ellas.
        if (slot === 'assist') continue;
        missing.push(id.includes('#') ? `refinado ${id}` : id);
        continue;
      }
      if (skill.pending) missing.push(`${id} (${skill.pending})`);
      skills.push(slot === 'seal' && skill.slot !== 'seal' ? asSacredSeal(skill) : skill);
      used[slot] = id;
    }
    if (unknownAssist && skills.some((s) => JSON.stringify(s.effects).includes('"has-assist"'))) missing.push(unknownAssist);
    for (const id of outOfCombat) {
      if (!Object.values(side.skills).includes(id)) throw new Error(`${where}: outOfCombat "${id}" no está equipada`);
    }

    const build: UnitBuild = {
      unitId: unit.id,
      asset: side.asset,
      flaw: side.flaw,
      merges: side.merges,
      dragonflowers: side.dragonflowers,
      resplendent: side.resplendent,
      summonerSupport: side.summonerSupport,
      ...(side.ascended && { ascended: side.ascended }),
      ...(side.vignettes !== undefined && { vignettes: side.vignettes }),
      ...(side.aidesEssence !== undefined && { aidesEssence: side.aidesEssence }),
      ...(side.blessingBonus !== undefined && { blessingBonus: side.blessingBonus }),
      ...(side.pairUp !== undefined && { pairUp: side.pairUp }),
      ...(side.engageMerges !== undefined && { engageMerges: side.engageMerges }),
      ...(side.chosenMerges !== undefined && { chosenMerges: side.chosenMerges }),
      ...(c.noSupport && { noSupport: true }),
      skills: used,
    };
    const problems = buildProblems(unit, build);
    if (problems.length > 0) throw new Error(`${where}: build imposible: ${problems.join('; ')}`);

    const statuses: StatusData[] = [];
    for (const id of side.statuses ?? []) {
      const st = lookup.status(id);
      if (!st) throw new Error(`${where}: no existe el estado "${id}"`);
      if (st.combat === 'pending') missing.push(`estado ${id}`);
      statuses.push(st);
    }

    const nearby = (u: GoldenNearby): NearbyUnit => {
      const { skills: skillIds, ...rest } = u;
      const own = (u.statuses ?? []).map((id) => {
        const st = lookup.status(id);
        if (!st) throw new Error(`${where}: no existe el estado "${id}"`);
        return st;
      });
      const auras: SkillData[] = [];
      for (const id of skillIds ?? []) {
        if (!lookup.inCatalog(id) && lookup.skill(id)?.slot !== 'emblem') throw new Error(`${where}: la skill "${id}" no existe en el catálogo`);
        const skill = lookup.skill(id);
        if (!skill) missing.push(id);
        else {
          if (skill.pending) missing.push(`${id} (${skill.pending})`);
          auras.push(skill);
        }
      }
      const bonusEffects = own.filter((s) => s.kind === 'bonus').length;
      const penaltyEffects = own.filter((s) => s.kind === 'penalty').length;
      const auraStatuses = own.filter((s) => s.effects.some((b) => 'aura' in b && b.aura));
      return { ...rest, ...(auraStatuses.length > 0 && { auraStatuses }), ...(bonusEffects > 0 && { bonusEffects }), ...(penaltyEffects > 0 && { penaltyEffects }), ...(skillIds && { skills: auras }) };
    };
    const { allies, foes, ...otherSituation } = side.situation ?? {};
    const situation: CombatSituation = {
      ...otherSituation,
      ...(allies && { allies: allies.map(nearby) }),
      ...(foes && { foes: foes.map(nearby) }),
    };

    const input: BattleUnit = {
      unit,
      build,
      skills,
      ...(side.hp !== undefined && { hp: side.hp }),
      ...(side.specialCount !== undefined && { specialCount: side.specialCount }),
      ...(side.bonuses && { bonuses: side.bonuses }),
      ...(side.penalties && { penalties: side.penalties }),
      ...(side.defensiveTerrain !== undefined && { defensiveTerrain: side.defensiveTerrain }),
      ...(statuses.length > 0 && { statuses }),
      ...(side.greatTalent && { greatTalent: side.greatTalent }),
      ...(side.situation && { situation }),
    };
    return input;
  });
  if (missing.length > 0) return { ready: false, missing };
  return { ready: true, attacker: sides[0]!, defender: sides[1]! };
}

// ── Comparación ───────────────────────────────────────────────────────────

/** Diferencias entre el motor y el juego (vacío = coinciden). */
export function compareCase(c: GoldenCase, r: BattleResult): string[] {
  const diffs: string[] = [];
  const check = (what: string, engine: number | null, game: number | undefined) => {
    if (game !== undefined && engine !== game) diffs.push(`${what}: el juego dio ${game}, el motor ${engine}`);
  };
  for (const key of ['attacker', 'defender'] as const) {
    const e = c.expected[key];
    if (!e) continue;
    const side = r[key];
    const name = key === 'attacker' ? 'atacante' : 'defensor';
    for (const k of STAT_KEYS) check(`${name} ${k} de la ficha`, side.visibleStats[k], e.stats?.[k]);
    check(`${name} HP al terminar los golpes`, side.hpAfterCombat, e.hpAfterCombat);
    check(`${name} HP final`, side.hpFinal, e.hpFinal);
    check(`${name} contador del Special al terminar`, side.specialCountEnd, e.specialCountEnd);
    for (const k of COMBAT_STAT_KEYS) {
      // El pronóstico del juego enseña como mucho ±99.
      const shown = Math.max(-99, Math.min(99, side.combatChanges[k]));
      check(`${name} cambio de ${k} en combate`, shown, e.combatChanges?.[k]);
    }
    const planned = r.combat.plan.strikes.filter((s) => s.side === key).length;
    check(`${name} golpes previstos`, planned, e.plannedStrikes);
    if (e.hits) {
      const engine = r.combat.strikes.filter((s) => s.side === key).map((s) => s.damage);
      if (engine.join(' ') !== e.hits.join(' ')) {
        diffs.push(`${name} golpes: el juego dio [${e.hits.join(' ')}], el motor [${engine.join(' ')}]`);
      }
    }
  }
  check('daño del Special de área', r.aoeDamage, c.expected.aoeDamage);
  const strikes = c.expected.strikes;
  if (strikes) {
    const show = (list: readonly GoldenStrike[]) =>
      list.map((s) => `${s.side === 'attacker' ? 'A' : 'D'}${s.damage}`).join(' ');
    const engine = r.combat.strikes.map((s) => ({ side: s.side, damage: s.damage }));
    if (show(engine) !== show(strikes)) {
      diffs.push(`golpes: el juego dio [${show(strikes)}], el motor [${show(engine)}]`);
    }
  }
  return diffs;
}
