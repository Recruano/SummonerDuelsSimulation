/**
 * Lógica de la calculadora 1 contra 1, sin DOM (se prueba en
 * tests/ui/model.test.ts): estado de cada lado, opciones de skills, avisos y
 * la llamada a runBattle.
 */
import type { CatalogDescriptions, CatalogSkill } from '../../data/catalog';
import {
  describe,
  effectFullyInData,
  passiveFromCatalog,
  refineImplementedWeapon,
  weaponFromCatalog,
} from '../../data/catalogSkills';
import type { GameData } from '../../data';
import { KIT_SLOTS, type Kit } from '../../data/kits';
import {
  ALLY_SUPPORT_RANKS,
  COMBAT_STAT_KEYS,
  SEASON_ELEMENTS,
  STAT_KEYS,
  SUMMONER_SUPPORT_RANKS,
  asSacredSeal,
  maxCooldown,
  maxDragonflowers,
  runBattle,
  visibleStats,
  type BattleResult,
  type BattleUnit,
  type CombatStatKey,
  type MoveType,
  type NearbyUnit,
  type SeasonElement,
  type SituationFlag,
  type SkillData,
  type SpecialSkillData,
  type StatKey,
  type Stats,
  type StatusData,
  type SummonerSupportRank,
  type UnitBuild,
  type UnitData,
  type WeaponSkillData,
  MAX_PAIR_UP_STAT,
  MAX_VIGNETTES,
  MOVE_TYPES,
  SITUATION_FLAGS,
  isWeaponTypeId,
} from '../../engine';
import { pick, t, table, type Text } from '../i18n';
import { errorText } from '../engineText';
import { TURN_STARTS, type TurnStart } from './phases';

export { COMBAT_STAT_KEYS };

/**
 * Ranuras que se eligen en la calculadora. La asistencia solo cuenta para las
 * skills que preguntan por ella; 'emblem' es el anillo de Engage.
 */
export const PICK_SLOTS = ['weapon', 'assist', 'special', 'emblem', 'a', 'b', 'c', 'seal', 'x', 'captain'] as const;
export type PickSlot = (typeof PICK_SLOTS)[number];

export const ELEMENT_NAME = table<SeasonElement>({ fire: 'Fire', water: 'Water', earth: 'Earth', wind: 'Wind' }, { fire: 'Fuego', water: 'Agua', earth: 'Tierra', wind: 'Viento' });

export const SLOT_NAME = table<PickSlot>({
  weapon: 'Weapon',
  assist: 'Assist',
  special: 'Special',
  emblem: 'Ring',
  a: 'A',
  b: 'B',
  c: 'C',
  seal: 'Seal',
  x: 'X',
  captain: 'Captain Skill',
}, {
  weapon: 'Arma',
  assist: 'Asistencia',
  special: 'Special',
  emblem: 'Anillo',
  a: 'A',
  b: 'B',
  c: 'C',
  seal: 'Sello',
  x: 'X',
  captain: 'Captain Skill',
});

/** Unidad cercana tal como se guarda: sus skills van por id. */
export type NearbyState = Omit<NearbyUnit, 'skills' | 'bonusEffects' | 'penaltyEffects'> & {
  /** Solo aliados: skills suyas que alcanzan a otros (y su asistencia). */
  readonly skills?: readonly string[];
};

export interface SideState {
  readonly unitId: string;
  readonly asset: StatKey | null;
  readonly flaw: StatKey | null;
  readonly merges: number;
  readonly dragonflowers: number;
  readonly resplendent: boolean;
  readonly summonerSupport: SummonerSupportRank;
  /** Ventaja ascendida. */
  readonly ascended: StatKey | null;
  readonly vignettes: number;
  readonly aidesEssence: boolean;
  /** Stats de la bendición de los legendarios o míticos de su equipo (HP +3, Spd +3…). */
  readonly blessingBonus: Readonly<Partial<Stats>>;
  /** Solo legendarios: stats de su compañero de Pair Up (hasta +4). */
  readonly pairUp: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Merges del Emblem Hero del anillo. */
  readonly engageMerges: number;
  /** Merges del Chosen Hero que lo eligió. */
  readonly chosenMerges: number;
  /** Solo míticos: el elemento de su bendición. Cuenta en un equipo; en la calculadora se escribe `blessingBonus`. */
  readonly blessing: SeasonElement | null;
  /** Juega con la opción "Lv.40, No Support" (la pone el combate o el duelo, no la build). */
  readonly noSupport: boolean;
  /** Great Talent que ya tiene (se gana en el mapa). */
  readonly greatTalent: Readonly<Partial<Record<CombatStatKey, number>>>;
  /** Id de la skill elegida en cada ranura (null = ninguna). */
  readonly skills: Readonly<Record<PickSlot, string | null>>;
  /** Ruta de refinado del arma (atk, spd, def, res, skill1…) o null. */
  readonly refine: string | null;
  /** HP al empezar; null = al máximo. */
  readonly hp: number | null;
  /** Contador del Special al empezar; null = su máximo. */
  readonly specialCount: number | null;
  readonly bonuses: Readonly<Partial<Record<CombatStatKey, number>>>;
  readonly penalties: Readonly<Partial<Record<CombatStatKey, number>>>;
  readonly defensiveTerrain: boolean;
  /** Ids de los estados activos (data/statuses.json). */
  readonly statuses: readonly string[];
  /** Es el capitán de su equipo. */
  readonly isCaptain: boolean;
  /** Es su primer combate del turno (como atacante o como defensora). */
  readonly firstCombatThisTurn: boolean;
  /** Otras cosas del mapa marcadas a mano (transformada, Savior…). */
  readonly flags: readonly SituationFlag[];
  /** Aliados cercanos (distancia y, si importa, lo demás). */
  readonly allies: readonly NearbyState[];
  /** Otros rivales cercanos (sin contar a su rival en este combate). */
  readonly foes: readonly NearbyState[];
}

export const CALC_ROLES = ['attacker', 'defender'] as const;
export type CalcRole = (typeof CALC_ROLES)[number];
export const ROLE_NAME = table<CalcRole>({ attacker: 'Attacker', defender: 'Defender' }, { attacker: 'Atacante', defender: 'Defensor' });

/** Un lado sin unidad (null) es que aún no se ha elegido. */
export interface CalcState<S extends SideState | null = SideState | null> {
  readonly attacker: S;
  readonly defender: S;
  /** Reglas de Summoner Duels (bonus de rango 1). */
  readonly summonerDuels: boolean;
  /** Opción "Lv.40, No Support" de Summoner Duels. */
  readonly noSupport: boolean;
  /** Turno del combate (1 a 5 en Summoner Duels). */
  readonly turn: number;
  /** Con lo que hacen las skills al empezar ese turno, o esa fase (turnStart.ts); null: solo lo escrito a mano. */
  readonly turnStart: TurnStart | null;
  /** Casillas entre donde empezó y donde acabó quien inicia el combate. */
  readonly spacesMoved: number;
  /** Casillas entre los dos con un Style de alcance o en Cadenza (null = el alcance del arma). */
  readonly distance: number | null;
}

/** Con las dos unidades elegidas. */
export type ReadyCalc = CalcState<SideState>;
export const isReadyCalc = (state: CalcState): state is ReadyCalc => state.attacker !== null && state.defender !== null;

/** Distancia máxima que se puede dar a una unidad cercana en la calculadora. */
export const MAX_NEARBY_DISTANCE = 6;

export const MAX_SPACES_MOVED = 20;

/** Distancia máxima entre los dos que combaten (Cadenza llega a alcance + varias casillas). */
export const MAX_COMBAT_DISTANCE = 10;

export interface CalcContext {
  readonly game: GameData;
  readonly catalog: ReadonlyMap<string, CatalogSkill>;
  readonly descriptions: CatalogDescriptions;
}

export interface SkillOption {
  readonly id: string;
  readonly name: string;
  /** Tiene sus efectos implementados en el motor. */
  readonly implemented: boolean;
  /** 'map': solo hace cosas en el mapa. 'partial': le falta una parte del combate. 'other-modes': solo hace algo en otros modos. */
  readonly note?: 'map' | 'partial' | 'other-modes';
}

const NO_SKILLS = Object.fromEntries(PICK_SLOTS.map((s) => [s, null])) as Record<PickSlot, string | null>;

export function defaultSide(unitId: string, skills: Partial<Record<PickSlot, string>> = {}): SideState {
  return {
    unitId,
    asset: null,
    flaw: null,
    merges: 0,
    dragonflowers: 0,
    resplendent: false,
    summonerSupport: 'none',
    ascended: null,
    vignettes: 0,
    aidesEssence: false,
    blessingBonus: {},
    pairUp: {},
    engageMerges: 0,
    chosenMerges: 0,
    blessing: null,
    noSupport: false,
    greatTalent: {},
    skills: { ...NO_SKILLS, ...skills },
    refine: null,
    hp: null,
    specialCount: null,
    bonuses: {},
    penalties: {},
    defensiveTerrain: false,
    statuses: [],
    isCaptain: false,
    firstCombatThisTurn: false,
    flags: [],
    allies: [],
    foes: [],
  };
}

/** Un lado de la calculadora a partir de una build (los héroes del mapa). */
export function sideFromBuild(build: UnitBuild, isCaptain = false): SideState {
  const [weapon, refine] = (build.skills.weapon ?? '').split('#');
  const skills = Object.fromEntries(PICK_SLOTS.map((slot) => [slot, build.skills[slot] ?? null])) as Record<PickSlot, string | null>;
  return {
    ...defaultSide(build.unitId),
    asset: build.asset,
    flaw: build.flaw,
    merges: build.merges,
    dragonflowers: build.dragonflowers,
    resplendent: build.resplendent,
    summonerSupport: build.summonerSupport,
    ascended: build.ascended ?? null,
    vignettes: build.vignettes ?? 0,
    aidesEssence: build.aidesEssence ?? false,
    blessingBonus: build.blessingBonus ?? {},
    pairUp: build.pairUp ?? {},
    engageMerges: build.engageMerges ?? 0,
    chosenMerges: build.chosenMerges ?? 0,
    blessing: build.blessing ?? null,
    noSupport: build.noSupport ?? false,
    skills: { ...skills, weapon: weapon || null },
    refine: refine ?? null,
    isCaptain,
  };
}

/** La build de un lado: lo contrario de sideFromBuild (lo de antes del combate no es de la build). */
export function buildFromSide(side: SideState): UnitBuild {
  const skills = PICK_SLOTS.flatMap((slot) => {
    const id = side.skills[slot];
    return id ? [[slot, slot === 'weapon' && side.refine ? `${id}#${side.refine}` : id]] : [];
  });
  return {
    unitId: side.unitId,
    asset: side.asset,
    flaw: side.flaw,
    merges: side.merges,
    dragonflowers: side.dragonflowers,
    resplendent: side.resplendent,
    summonerSupport: side.summonerSupport,
    ...(side.ascended ? { ascended: side.ascended } : {}),
    ...(side.vignettes > 0 ? { vignettes: side.vignettes } : {}),
    ...(side.aidesEssence ? { aidesEssence: true } : {}),
    ...(Object.keys(side.blessingBonus).length > 0 ? { blessingBonus: side.blessingBonus } : {}),
    ...(Object.keys(side.pairUp).length > 0 ? { pairUp: side.pairUp } : {}),
    ...(side.engageMerges > 0 ? { engageMerges: side.engageMerges } : {}),
    ...(side.chosenMerges > 0 ? { chosenMerges: side.chosenMerges } : {}),
    ...(side.blessing ? { blessing: side.blessing } : {}),
    ...(side.noSupport ? { noSupport: true } : {}),
    skills: Object.fromEntries(skills),
  };
}

/** Pone la build de un héroe guardado en un lado. Lo de antes del combate se queda, menos el HP y el contador, como en changeUnit. */
export function putBuild(side: SideState | null, build: UnitBuild): SideState {
  // Quien lleva la Captain Skill es el capitán.
  const next = sideFromBuild(build, build.skills.captain !== undefined);
  if (!side) return next;
  const { blessingBonus, greatTalent, bonuses, penalties, defensiveTerrain, statuses, firstCombatThisTurn, flags, allies, foes } = side;
  return { ...next, isCaptain: next.isCaptain || side.isCaptain, blessingBonus, greatTalent, bonuses, penalties, defensiveTerrain, statuses, firstCombatThisTurn, flags, allies, foes };
}

const NORMAL_RULES = { summonerDuels: true, noSupport: false, turn: 1, turnStart: null, spacesMoved: 0, distance: null } as const;

export const newCalc = <S extends SideState | null>(attacker: S, defender: S): CalcState<S> => ({ attacker, defender, ...NORMAL_RULES });

/** Lo que encuentra quien entra por primera vez: sin unidades, para elegirlas. */
export const emptyCalc = (): CalcState => newCalc<SideState | null>(null, null);

// ── Opciones ─────────────────────────────────────────────────────────────

function usableBy(unit: UnitData, s: { canUseWeapon?: readonly string[] | null; canUseMove?: readonly string[] }): boolean {
  if (s.canUseWeapon && !s.canUseWeapon.includes(unit.weaponType)) return false;
  if (s.canUseMove && !s.canUseMove.includes(unit.moveType)) return false;
  return true;
}

/** Skill con efectos que va en esa ranura (como sello también valen las A, B y C que lo permiten). */
const goesIn = (slot: PickSlot, s: SkillData): boolean =>
  slot === 'seal' ? s.slot === 'seal' || ((s.slot === 'a' || s.slot === 'b' || s.slot === 'c') && s.sacredSeal === true) : s.slot === slot;

const canWear = (unit: UnitData, s: SkillData): boolean => usableBy(unit, s) && !('emblemUnit' in s && s.emblemUnit === unit.id);

/** ¿Puede llevar esa skill en esa ranura? Lo mismo que buscarla en skillOptions, sin montar la lista. */
export function canEquip(slot: PickSlot, id: string, unit: UnitData, ctx: CalcContext): boolean {
  const s = ctx.game.skillsById.get(id);
  if (s && goesIn(slot, s) && canWear(unit, s)) return true;
  const c = slot === 'special' || slot === 'emblem' ? undefined : ctx.catalog.get(id);
  return c !== undefined && c.category === slot && usableBy(unit, c);
}

/**
 * Skills que la unidad puede llevar en una ranura: las implementadas y, salvo
 * en Specials (sin su efecto no sirven), las del catálogo sin implementar.
 * Primero las implementadas; cada grupo por nombre.
 */
export function skillOptions(slot: PickSlot, unit: UnitData, ctx: CalcContext): SkillOption[] {
  const options: SkillOption[] = ctx.game.skills
    .filter((s) => goesIn(slot, s) && canWear(unit, s))
    .map((s) => ({ id: s.id, name: s.name, implemented: true, ...skillNote(s) }));
  const taken = new Set(options.map((o) => o.id));
  const fromCatalog: SkillOption[] = [];
  if (slot !== 'special' && slot !== 'emblem') {
    for (const c of ctx.catalog.values()) {
      if (c.category !== slot || taken.has(c.id) || !usableBy(unit, c)) continue;
      fromCatalog.push({ id: c.id, name: c.name, implemented: false });
    }
  }
  const byName = (x: SkillOption, y: SkillOption) => x.name.localeCompare(y.name, 'en');
  return [...options.sort(byName), ...fromCatalog.sort(byName)];
}

function skillNote(s: SkillData): Pick<SkillOption, 'note'> {
  if (s.pending) return { note: 'partial' };
  if (s.otherModes !== undefined && s.effects.length === 0) return { note: 'other-modes' };
  // Armas y asistencias, no: su poder y su clase ya cuentan en combate.
  const passive = s.slot !== 'weapon' && s.slot !== 'assist' && s.slot !== 'special';
  const onlyMap = s.effects.every(isMapBlock) && (s.effects.length > 0 || s.mapPart !== undefined);
  return passive && onlyMap && !s.statModifiers ? { note: 'map' } : {};
}

/** Un bloque que actúa en el mapa, no en el combate. */
export const isMapBlock = (b: SkillData['effects'][number]): boolean => b.when === 'on-map' || b.when === 'always';

/** Rutas de refinado del arma (vacío si no se puede refinar). */
export function refineOptions(weaponId: string | null, ctx: CalcContext): string[] {
  if (!weaponId) return [];
  return ctx.catalog.get(weaponId)?.refines?.map((r) => r.path) ?? [];
}

const REFINE_LABEL: Readonly<Record<string, string>> = table(
  { atk: 'Atk', spd: 'Spd', def: 'Def', res: 'Res', skill1: 'Refined', skill2: 'Refined 2' },
  { atk: 'Atk', spd: 'Spd', def: 'Def', res: 'Res', skill1: 'Refinada', skill2: 'Refinada 2' },
);

/** Nombre de un refinado para la interfaz: Atk, Spd, Def, Res y, para el de efecto, «Refined». */
export const refineLabel = (path: string): string =>
  REFINE_LABEL[path] ?? path.replace(/^skill(\d)(atk|spd|def|res)$/, (_m, n: string, st: string) => t(`Refined ${n} + ${REFINE_LABEL[st]}`, `Refinada ${n} + ${REFINE_LABEL[st]}`));

// ── De estado a BattleUnit ───────────────────────────────────────────────

export interface ResolvedSide {
  readonly unit: UnitData;
  readonly build: UnitBuild;
  readonly skills: readonly SkillData[];
  readonly statuses: readonly StatusData[];
  readonly allies: readonly NearbyUnit[];
  readonly foes: readonly NearbyUnit[];
  readonly visible: Stats;
  readonly specialMax: number | null;
  /** Avisos: skills sin implementar, eficacias que el motor no entiende… */
  readonly warnings: readonly string[];
}

function resolveWeapon(id: string, refine: string | null, ctx: CalcContext, warnings: string[]): WeaponSkillData {
  const implemented = ctx.game.skillsById.get(id);
  const c = ctx.catalog.get(id);
  if (implemented?.slot === 'weapon') {
    if (refine === null) return implemented;
    if (!c) throw new Error(t(`The weapon ${id} is not in the catalog: it cannot be refined`, `El arma ${id} no está en el catálogo: no se puede refinar`));
    const r = refineImplementedWeapon(implemented, c, refine, ctx.descriptions);
    if (r) return r;
  }
  if (!c) throw new Error(t(`Unknown weapon: ${id}`, `Arma desconocida: ${id}`));
  const { skill, ignoredEffectiveness } = weaponFromCatalog(c, refine);
  const label = refine ? `${c.name} (${refineLabel(refine)})` : c.name;
  if (!effectFullyInData(describe(ctx.descriptions, c.id, refine))) {
    warnings.push(t(`${label}: its effect is not implemented; only its might, range, stats, cooldown and effectiveness count.`, `${label}: su efecto no está implementado; solo cuentan su poder, alcance, stats, cooldown y eficacia.`));
  }
  if (ignoredEffectiveness.length > 0) {
    warnings.push(t(`${label}: its effectiveness against ${ignoredEffectiveness.join(', ')} is not applied (the engine does not understand it yet).`, `${label}: no se aplica su eficacia contra ${ignoredEffectiveness.join(', ')} (el motor aún no la entiende).`));
  }
  return skill;
}

function resolvePassive(slot: Exclude<PickSlot, 'weapon' | 'special' | 'assist'>, id: string, ctx: CalcContext, warnings: string[]): SkillData {
  const implemented = ctx.game.skillsById.get(id);
  if (implemented) {
    if (slot === 'seal' && implemented.slot !== 'seal') return asSacredSeal(implemented);
    return implemented;
  }
  const c = ctx.catalog.get(id);
  if (!c) throw new Error(t(`Unknown skill: ${id}`, `Skill desconocida: ${id}`));
  warnings.push(t(`${c.name}: its effect is not implemented; only its fixed stats count.`, `${c.name}: su efecto no está implementado; solo cuentan sus stats fijos.`));
  return passiveFromCatalog(c);
}

/** ¿Algún efecto de estas skills pregunta por la asistencia equipada? */
const asksForAssist = (skills: readonly SkillData[]) => skills.some((s) => JSON.stringify(s.effects).includes('"has-assist"'));

/** Skills de un aliado que pueden importar aquí: las que alcanzan a otros y las asistencias. */
export function reachesOthers(s: SkillData): boolean {
  return s.slot === 'assist' || s.effects.some((b) => 'aura' in b && b.aura !== undefined);
}

/** ¿Afecta a los rivales que están cerca de quien la lleva? Entonces hace falta esa distancia. */
const needsFoeDistance = (s: SkillData) =>
  s.effects.some((b) => 'aura' in b && b.aura?.to === 'foes' && (b.aura.within !== undefined || b.aura.rowsColumns !== undefined || b.aura.area !== undefined));

/** ¿Pregunta en qué filas y columnas está el rival? (Flower of Ease). Aquí solo se sabe a cuántas casillas. */
const needsFoePosition = (s: SkillData) => s.effects.some((b) => 'aura' in b && b.aura?.to === 'foes' && b.aura.area !== undefined);
const FOE_POSITION: Text = {
  en: 'here it only counts with the foe 1 space away; farther away it depends on its rows and columns, which are only known on the map.',
  es: 'aquí solo cuenta con el rival a 1 casilla; más lejos depende de sus filas y columnas, que solo se saben en el mapa.',
};

function toNearby(u: NearbyState, ctx: CalcContext): NearbyUnit {
  const { skills, bonuses: _bonuses, penalties: _penalties, greatTalent: _greatTalent, ...rest } = u;
  const effects = (kind: 'bonus' | 'penalty') => (u.statuses ?? []).filter((id) => ctx.game.statusesById.get(id)?.kind === kind).length;
  const bonusEffects = effects('bonus');
  const penaltyEffects = effects('penalty');
  const auraStatuses = (u.statuses ?? []).flatMap((id) => ctx.game.statusesById.get(id) ?? []).filter((s) => s.effects.some((b) => 'aura' in b && b.aura));
  return {
    ...rest,
    ...statsField(u, 'bonuses'),
    ...statsField(u, 'penalties'),
    ...statsField(u, 'greatTalent'),
    ...(auraStatuses.length > 0 ? { auraStatuses } : {}),
    ...(bonusEffects > 0 ? { bonusEffects } : {}),
    ...(penaltyEffects > 0 ? { penaltyEffects } : {}),
    ...(skills ? { skills: skills.map((id) => ctx.game.skillsById.get(id)).filter((s): s is SkillData => s !== undefined) } : {}),
  };
}

/** Une unidad, build y skills de un lado. Lanza un error si algo no es válido. */
export function resolveSide(side: SideState, ctx: CalcContext): ResolvedSide {
  const unit = ctx.game.unitsById.get(side.unitId);
  if (!unit) throw new Error(t(`Unknown unit: ${side.unitId}`, `Unidad desconocida: ${side.unitId}`));
  const warnings: string[] = [];
  const skills: SkillData[] = [];
  let unknownAssist: string | null = null;
  for (const slot of PICK_SLOTS) {
    const id = side.skills[slot];
    if (!id) continue;
    if (slot === 'weapon') skills.push(resolveWeapon(id, side.refine, ctx, warnings));
    else if (slot === 'special') {
      const s = ctx.game.skillsById.get(id);
      if (s?.slot !== 'special') throw new Error(t(`Special unknown or not implemented: ${id}`, `Special desconocido o sin implementar: ${id}`));
      skills.push(s);
    } else if (slot === 'assist') {
      const s = ctx.game.skillsById.get(id);
      if (s) skills.push(s);
      else unknownAssist = ctx.catalog.get(id)?.name ?? id;
    } else skills.push(resolvePassive(slot, id, ctx, warnings));
  }
  for (const s of skills) if (s.pending) warnings.push(t(`${s.name}: the engine is missing a part. ${s.pending}`, `${s.name}: falta una parte en el motor. ${s.pending}`));
  for (const s of skills) if (needsFoePosition(s)) warnings.push(`${s.name}: ${pick(FOE_POSITION)}`);
  if (unknownAssist && asksForAssist(skills)) {
    warnings.push(t(`${unknownAssist}: the engine does not know what kind of Assist this is, and an equipped skill asks for it.`, `${unknownAssist}: el motor no sabe de qué clase es esta asistencia, y alguna skill equipada lo pregunta.`));
  }
  if (side.skills.captain && !side.isCaptain) warnings.push(t('The Captain Skill only works if you check “It is the captain”.', 'La Captain Skill solo actúa si marcas «Es el capitán».'));
  const build: UnitBuild = {
    unitId: unit.id,
    asset: side.asset,
    flaw: side.flaw,
    merges: side.merges,
    dragonflowers: side.dragonflowers,
    resplendent: side.resplendent,
    summonerSupport: side.summonerSupport,
    ascended: side.ascended,
    vignettes: side.vignettes,
    aidesEssence: side.aidesEssence,
    ...(Object.keys(side.blessingBonus).length > 0 ? { blessingBonus: side.blessingBonus } : {}),
    ...(Object.keys(side.pairUp).length > 0 ? { pairUp: side.pairUp } : {}),
    // Sin anillo no hay stats del Emblem.
    engageMerges: side.skills.emblem ? side.engageMerges : 0,
    chosenMerges: side.chosenMerges,
    ...(side.blessing ? { blessing: side.blessing } : {}),
    ...(side.noSupport ? { noSupport: true } : {}),
    skills: {},
  };
  const statuses: StatusData[] = [];
  for (const id of side.statuses) {
    const st = ctx.game.statusesById.get(id);
    if (!st) throw new Error(t(`Unknown status: ${id}`, `Estado desconocido: ${id}`));
    if (st.combat === 'pending') warnings.push(t(`Status ${st.name}: its effect in combat is not implemented (${st.pending}).`, `Estado ${st.name}: su efecto en combate no está implementado (${st.pending}).`));
    statuses.push(st);
  }
  const allies = side.allies.map((u) => toNearby(u, ctx));
  allies.forEach((u, i) => {
    for (const s of u.skills ?? []) if (needsFoePosition(s)) warnings.push(`${t('Ally', 'Aliado')} ${i + 1}, ${s.name}: ${pick(FOE_POSITION)}`);
    if (u.foeDistance !== undefined || u.foeRowsColumns !== undefined) return;
    for (const s of u.skills ?? []) {
      if (needsFoeDistance(s)) warnings.push(t(`Ally ${i + 1}, ${s.name}: it affects the foes near that ally; for it to count, set its distance to the foe.`, `Aliado ${i + 1}, ${s.name}: afecta a los rivales cercanos a él; para que cuente, pon su distancia al rival.`));
    }
  });
  const special = skills.find((s): s is SpecialSkillData => s.slot === 'special');
  const cdChange = skills.reduce((sum, s) => sum + (s.specialCooldownChange ?? 0), 0);
  return {
    unit,
    build,
    skills,
    statuses,
    allies,
    foes: side.foes.map((u) => toNearby(u, ctx)),
    visible: visibleStats(unit, build, skills),
    specialMax: special ? maxCooldown(special.cooldown, cdChange) : null,
    warnings,
  };
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Sin los que están a 0: escrito a mano, un 0 quita lo que daría el inicio del turno, y para el motor es no tener nada. */
export function positives(values: Readonly<Partial<Record<CombatStatKey, number>>>): Partial<Record<CombatStatKey, number>> {
  const out: Partial<Record<CombatStatKey, number>> = {};
  for (const k of COMBAT_STAT_KEYS) {
    const v = values[k];
    if (v !== undefined && Number.isFinite(v) && v > 0) out[k] = Math.trunc(v);
  }
  return out;
}

export function toBattleUnit(side: SideState, r: ResolvedSide): BattleUnit {
  return {
    unit: r.unit,
    build: r.build,
    skills: r.skills,
    hp: side.hp === null ? r.visible.hp : clamp(Math.trunc(side.hp), 1, r.visible.hp),
    ...(r.specialMax !== null && side.specialCount !== null
      ? { specialCount: clamp(Math.trunc(side.specialCount), 0, r.specialMax) }
      : {}),
    bonuses: positives(side.bonuses),
    penalties: positives(side.penalties),
    defensiveTerrain: side.defensiveTerrain,
    statuses: r.statuses,
    ...statsField(side, 'greatTalent'),
    situation: {
      allies: r.allies,
      foes: r.foes,
      isCaptain: side.isCaptain,
      firstCombatThisTurn: side.firstCombatThisTurn,
      ...(side.flags.length > 0 ? { flags: side.flags } : {}),
    },
  };
}

export type CalcOutcome =
  | {
      readonly ok: true;
      readonly result: BattleResult;
      readonly attacker: ResolvedSide;
      readonly defender: ResolvedSide;
    }
  | { readonly ok: false; readonly error: string };

/** Un lado con las reglas del combate que cambian sus stats. */
export const withRules = (side: SideState, { noSupport }: Pick<CalcState, 'noSupport'>): SideState => ({ ...side, noSupport });

/** Corre la batalla con el estado de la calculadora. Nunca lanza: devuelve el error. */
export function computeBattle(state: ReadyCalc, ctx: CalcContext): CalcOutcome {
  try {
    const attacker = resolveSide(withRules(state.attacker, state), ctx);
    const defender = resolveSide(withRules(state.defender, state), ctx);
    const result = runBattle(toBattleUnit(state.attacker, attacker), toBattleUnit(state.defender, defender), {
      summonerDuels: state.summonerDuels,
      turn: state.turn,
      spacesMoved: state.spacesMoved,
      ...(state.distance !== null ? { distance: state.distance } : {}),
    });
    return { ok: true, result, attacker, defender };
  } catch (e) {
    return { ok: false, error: errorText(e) };
  }
}

// ── Cambios de estado ────────────────────────────────────────────────────

/**
 * Cambia la unidad de un lado: conserva las skills que la nueva unidad puede
 * llevar y ajusta flores y Resplendent a lo que permite.
 */
export function changeUnit(side: SideState, unitId: string, ctx: CalcContext): SideState {
  const unit = ctx.game.unitsById.get(unitId);
  if (!unit) return side;
  const skills = { ...side.skills };
  for (const slot of PICK_SLOTS) {
    const id = skills[slot];
    if (id && !canEquip(slot, id, unit, ctx)) skills[slot] = null;
  }
  return {
    ...side,
    unitId,
    skills,
    refine: skills.weapon === side.skills.weapon ? side.refine : null,
    dragonflowers: Math.min(side.dragonflowers, maxDragonflowers(unit)),
    resplendent: side.resplendent && unit.hasResplendent,
    pairUp: {},
    blessing: unit.mythic ? side.blessing : null,
    hp: null,
    specialCount: null,
  };
}

/** Con sus skills de serie, sin refinar. El sello, el anillo y la Captain Skill no vienen con el héroe: se quedan como estaban. */
export function withKit(side: SideState, kit: Kit): SideState {
  return { ...side, refine: null, skills: { ...side.skills, ...Object.fromEntries(KIT_SLOTS.map((slot) => [slot, kit[slot] ?? null])) } };
}

export const hasKit = (side: SideState, kit: Kit): boolean => side.refine === null && KIT_SLOTS.every((slot) => side.skills[slot] === (kit[slot] ?? null));

// ── Guardar y cargar ─────────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const intOr = (v: unknown, fallback: number) => (Number.isInteger(v) ? (v as number) : fallback);

function statOrNull(v: unknown): StatKey | null {
  return typeof v === 'string' && (STAT_KEYS as readonly string[]).includes(v) ? (v as StatKey) : null;
}

const isAuraSkill = (id: string, ctx: CalcContext) => {
  const s = ctx.game.skillsById.get(id);
  return s !== undefined && reachesOthers(s);
};

const listField = <K extends string>(key: K, list: string[]) => (list.length > 0 ? ({ [key]: list } as Record<K, string[]>) : {});

/** Filas o columnas centradas en la unidad: siempre un número impar. */
function oddField<K extends string>(item: Obj, key: K) {
  const v = item[key];
  return Number.isInteger(v) && (v as number) > 0 && (v as number) % 2 === 1 ? ({ [key]: v as number } as Record<K, number>) : {};
}

function statsField<K extends string>(item: { readonly [P in K]?: unknown }, key: K) {
  const v = statValues(item[key]);
  return Object.keys(v).length > 0 ? ({ [key]: v } as Record<K, typeof v>) : {};
}

/** Los escritos a mano antes del combate: el 0 también cuenta. */
function written(v: unknown): Partial<Record<CombatStatKey, number>> {
  if (!isObj(v)) return {};
  return Object.fromEntries(COMBAT_STAT_KEYS.flatMap((k) => (Number.isInteger(v[k]) && (v[k] as number) >= 0 ? [[k, v[k] as number]] : [])));
}

function writtenField<K extends string>(item: Obj, key: K) {
  const v = written(item[key]);
  return Object.keys(v).length > 0 ? ({ [key]: v } as Record<K, typeof v>) : {};
}

function statValues(v: unknown): Partial<Record<CombatStatKey, number>> {
  if (!isObj(v)) return {};
  return positives(Object.fromEntries(COMBAT_STAT_KEYS.map((k) => [k, intOr(v[k], 0)])));
}

function hpValue(v: unknown): Partial<Stats> {
  const hp = isObj(v) ? intOr(v.hp, 0) : 0;
  return hp > 0 ? { hp } : {};
}

/** Rango de Ally Support y stats del ramo de la pareja de apoyo. */
function allySupportFields(item: Record<string, unknown>): Pick<NearbyState, 'allySupport' | 'bouquet'> {
  const rank = ALLY_SUPPORT_RANKS.find((r) => r === item.allySupport);
  if (!rank) return {};
  const bouquet = COMBAT_STAT_KEYS.filter((k) => Array.isArray(item.bouquet) && item.bouquet.includes(k));
  return { allySupport: rank, ...(bouquet.length === 2 ? { bouquet } : {}) };
}

const ids = (v: unknown, known: (id: string) => boolean): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((id): id is string => typeof id === 'string' && known(id)))] : [];

/** Textos cortos sin repetir (los juegos de origen de un aliado). */
const textList = (v: unknown): string[] =>
  Array.isArray(v)
    ? [...new Set(v.filter((t): t is string => typeof t === 'string' && t.trim() !== '').map((t) => t.trim().slice(0, 40)))].slice(0, 4)
    : [];

/** Separación [vertical, horizontal]; tiene que sumar la distancia. */
function positionField(item: Record<string, unknown>): Pick<NearbyState, 'position'> {
  const p = item.position;
  const ok = Array.isArray(p) && p.length === 2 && p.every((n) => Number.isInteger(n) && n >= 0) && p[0] + p[1] === item.distance;
  return ok ? { position: [p[0] as number, p[1] as number] } : {};
}

/** Lee una lista de unidades cercanas guardada; descarta lo que no sirva. */
function nearbyList(v: unknown, ctx: CalcContext, areAllies: boolean): NearbyState[] {
  if (!Array.isArray(v)) return [];
  const out: NearbyState[] = [];
  for (const item of v) {
    if (!isObj(item) || !Number.isInteger(item.distance)) continue;
    out.push({
      distance: clamp(item.distance as number, 1, MAX_NEARBY_DISTANCE),
      ...(MOVE_TYPES.includes(item.moveType as MoveType) ? { moveType: item.moveType as MoveType } : {}),
      ...(isWeaponTypeId(item.weaponType) ? { weaponType: item.weaponType } : {}),
      ...oddField(item, 'rowsColumns'),
      ...positionField(item),
      ...(Number.isInteger(item.hpPercent) ? { hpPercent: clamp(item.hpPercent as number, 1, 100) } : {}),
      ...(item.acted === true ? { acted: true } : {}),
      ...listField('statuses', ids(item.statuses, (id) => ctx.game.statusesById.has(id))),
      ...writtenField(item, 'bonuses'),
      ...writtenField(item, 'penalties'),
      ...(areAllies
        ? {
            ...listField('skills', ids(item.skills, (id) => isAuraSkill(id, ctx))),
            ...writtenField(item, 'greatTalent'),
            ...statsField(item, 'stats'),
            ...(item.partner === true ? { partner: true } : {}),
            ...allySupportFields(item),
            ...(item.target === true ? { target: true } : {}),
            ...(item.engaged === true ? { engaged: true } : {}),
            ...(item.mythic === true ? { mythic: true } : {}),
            ...(item.marked === true ? { marked: true } : {}),
            ...(Number.isInteger(item.hp) ? { hp: clamp(item.hp as number, 1, 99) } : {}),
            ...listField('titles', textList(item.titles)),
            ...(Number.isInteger(item.foeDistance) ? { foeDistance: clamp(item.foeDistance as number, 1, 20) } : {}),
            ...oddField(item, 'foeRowsColumns'),
          }
        : {}),
    });
  }
  return out;
}

/**
 * Lee un lado guardado (localStorage). Lo que no sea válido vuelve a su valor
 * por defecto; si la unidad ya no existe, devuelve null.
 */
export function parseSide(raw: unknown, ctx: CalcContext): SideState | null {
  if (!isObj(raw) || typeof raw.unitId !== 'string') return null;
  const unit = ctx.game.unitsById.get(raw.unitId);
  if (!unit) return null;
  const savedSkills = isObj(raw.skills) ? raw.skills : {};
  const skills = { ...NO_SKILLS };
  for (const slot of PICK_SLOTS) {
    const id = savedSkills[slot];
    if (typeof id === 'string' && canEquip(slot, id, unit, ctx)) skills[slot] = id;
  }
  const refine = typeof raw.refine === 'string' && refineOptions(skills.weapon, ctx).includes(raw.refine) ? raw.refine : null;
  let asset = statOrNull(raw.asset);
  let flaw = statOrNull(raw.flaw);
  if (asset === null || flaw === null || asset === flaw) asset = flaw = null;
  const ascended = statOrNull(raw.ascended);
  const rank = SUMMONER_SUPPORT_RANKS.includes(raw.summonerSupport as SummonerSupportRank)
    ? (raw.summonerSupport as SummonerSupportRank)
    : 'none';
  return {
    unitId: unit.id,
    asset,
    flaw,
    merges: clamp(intOr(raw.merges, 0), 0, 10),
    dragonflowers: clamp(intOr(raw.dragonflowers, 0), 0, maxDragonflowers(unit)),
    resplendent: raw.resplendent === true && unit.hasResplendent,
    summonerSupport: rank,
    ascended: ascended === asset ? null : ascended,
    vignettes: clamp(intOr(raw.vignettes, 0), 0, MAX_VIGNETTES),
    aidesEssence: raw.aidesEssence === true,
    blessingBonus: { ...hpValue(raw.blessingBonus), ...statValues(raw.blessingBonus) },
    pairUp: unit.legendary ? Object.fromEntries(Object.entries(statValues(raw.pairUp)).map(([k, v]) => [k, Math.min(v, MAX_PAIR_UP_STAT)])) : {},
    engageMerges: clamp(intOr(raw.engageMerges, 0), 0, 10),
    chosenMerges: clamp(intOr(raw.chosenMerges, 0), 0, 10),
    blessing: (unit.mythic && SEASON_ELEMENTS.find((e) => e === raw.blessing)) || null,
    noSupport: raw.noSupport === true,
    greatTalent: written(raw.greatTalent),
    skills,
    refine,
    hp: Number.isInteger(raw.hp) && (raw.hp as number) >= 1 ? (raw.hp as number) : null,
    specialCount: Number.isInteger(raw.specialCount) && (raw.specialCount as number) >= 0 ? (raw.specialCount as number) : null,
    bonuses: written(raw.bonuses),
    penalties: written(raw.penalties),
    defensiveTerrain: raw.defensiveTerrain === true,
    statuses: ids(raw.statuses, (id) => ctx.game.statusesById.has(id)),
    isCaptain: raw.isCaptain === true,
    firstCombatThisTurn: raw.firstCombatThisTurn === true,
    flags: SITUATION_FLAGS.filter((f) => Array.isArray(raw.flags) && raw.flags.includes(f)),
    allies: nearbyList(raw.allies, ctx, true),
    foes: nearbyList(raw.foes, ctx, false),
  };
}

/** Lee un estado guardado; si no sirve, devuelve el estado inicial. */
export function parseState(json: string | null, ctx: CalcContext): CalcState {
  const fallback = emptyCalc();
  if (!json) return fallback;
  try {
    const raw: unknown = JSON.parse(json);
    if (!isObj(raw)) return fallback;
    return {
      attacker: parseSide(raw.attacker, ctx),
      defender: parseSide(raw.defender, ctx),
      summonerDuels: raw.summonerDuels !== false,
      noSupport: raw.noSupport === true,
      turn: clamp(intOr(raw.turn, 1), 1, 99),
      turnStart: TURN_STARTS.find((s) => s === raw.turnStart) ?? null,
      spacesMoved: clamp(intOr(raw.spacesMoved, 0), 0, MAX_SPACES_MOVED),
      distance: Number.isInteger(raw.distance) ? clamp(raw.distance as number, 1, MAX_COMBAT_DISTANCE) : null,
    };
  } catch {
    return fallback;
  }
}
