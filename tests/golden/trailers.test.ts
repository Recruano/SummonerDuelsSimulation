/**
 * Combates leídos en videos públicos del juego, sobre todo en los tráileres oficiales de héroes nuevos
 * (trailers.json, con enlace y minuto). En los tráileres todos llevan sus skills de serie, neutrales y sin
 * mejoras: se sabe todo de los dos lados. Los números los pinta el juego; aquí se comprueba que el motor
 * da los mismos. Ninguno es de Summoner Duels, así que:
 * - no hay +7 de rango 1;
 * - `waits` es el equipo cuya fase aún no ha empezado: no ha tenido su "inicio de turno", solo lo de "fase del
 *   jugador o enemiga". Lo que ya tenía de antes va en `changes`;
 * - los edificios y las trampas de Aether Raids no están: lo que hicieron va también en `changes`.
 */
import { describe, expect, it } from 'vitest';
import kits from '../../data/catalog/kits.json';
import { applyStep, areaSpecialDamage, cantoMoves, createMatch, matchMoves, matchUnit, prepareBattle, runBattle, type BattleOrder, type BattleSideResult, type BattleUnit, type SkillEffectBlock, type Square } from '../../src/engine';
import type { Stats, UnitBuild } from '../../src/engine/types';
import type { UnitChange } from '../../src/engine/map/match';
import { sequenceSteps } from '../../src/ui/calculator/sequenceSteps';
import { neutralBuild, unit } from '../engine/fixtures';
import { ctx } from './gameData';
import file from './trailers.json';

interface TrailerMove {
  readonly id: string;
  readonly video: string;
  readonly minute: string;
  readonly what: string;
  readonly map: string;
  readonly blue: readonly Placed[];
  readonly red: readonly Placed[];
  readonly unit: string;
  readonly changes?: TrailerCombat['changes'];
  /** Ya habían actuado. */
  readonly acted?: readonly string[];
  /** Primero usa su asistencia, sin moverse: `reach` es su Canto. `leaves`: lo que le queda al aliado. */
  readonly assist?: { readonly target: string; readonly style?: true; readonly leaves?: readonly string[] };
  /** Casillas en azul, sin la suya. */
  readonly reach: readonly string[];
}

/** Héroe, casilla en la que empieza el turno y, si se movió antes del combate, la que tiene en él. */
type Placed = readonly [id: string, start: string, now?: string];

interface SeenSide {
  /** Atk, Spd, Def y Res del pronóstico. */
  readonly changes?: readonly number[];
  /** Daño por golpe del pronóstico (sin pasar de 99) y golpes previstos. */
  readonly forecast?: number;
  readonly planned?: number;
  /** HP al terminar. */
  readonly hp?: number;
  readonly count?: number;
}

interface TrailerCombat {
  readonly id: string;
  readonly video: string;
  readonly minute: string;
  readonly what: string;
  /** Fila 1 = la de arriba; columna 1 = la de la izquierda. */
  readonly blue: readonly Placed[];
  readonly red: readonly Placed[];
  readonly waits?: 'red' | 'blue';
  /** Skills del equipo que espera cuyo "después del inicio de turno" es de la fase enemiga: ese sí actúa. */
  readonly enemyPhase?: readonly string[];
  /** `add`: estados que se suman a los que ya tiene. */
  readonly changes?: readonly (UnitChange & { readonly add?: readonly string[] })[];
  /** Divine Veins que ya estaban, y de quién. */
  readonly veins?: Readonly<Record<string, { readonly side: 'blue' | 'red'; readonly squares: readonly string[] }>>;
  /** Casillas con hielo del rival que otras unidades rompieron antes, en el mismo turno. */
  readonly broken?: readonly string[];
  readonly skills?: Readonly<Record<string, Partial<UnitBuild['skills']>>>;
  /** Efectos "una vez por mapa" que ya gastó en un turno anterior: su clave en `MatchUnit.used`. */
  readonly spent?: Readonly<Record<string, readonly string[]>>;
  /** Asistencia de antes, en el mismo turno, a dónde va con Canto y si después usa su botón. */
  readonly helped?: { readonly unit: string; readonly to: string; readonly target: string; readonly canto?: string; readonly button?: true };
  /**
   * Stats que no son del héroe (bendiciones y edificios de Aether Raids, que no se ven): se deducen de su HP y del
   * pronóstico. Lo que comprueba el combate es lo demás.
   */
  readonly deduced?: Readonly<Record<string, Partial<Stats>>>;
  /** Mapa con montañas o casillas que no se pisan; si no, todo llano. */
  readonly map?: string;
  readonly attack: { readonly unit: string; readonly to: string; readonly target: string; readonly style?: true; readonly cadenza?: true; readonly spacesMoved?: number };
  readonly seen: {
    /** Todos los estados de una unidad antes de atacar, como los enseña su ficha. */
    readonly had?: Readonly<Record<string, readonly string[]>>;
    /** Bonus y penalizaciones de stats al empezar el turno, antes de mover a nadie: salen de la ficha y de sus flechas. */
    readonly begins?: Readonly<Record<string, { readonly bonuses: Partial<Stats>; readonly penalties: Partial<Stats> }>>;
    /** Contadores de Special al empezar el turno, antes de mover a nadie. */
    readonly start?: Readonly<Record<string, number>>;
    /** Los daños, en orden, con el del Special de área y los de antes de los golpes. */
    readonly sequence?: readonly number[];
    /** En qué golpes, contando desde 1, se activa un Special de quien golpea (el icono de la secuencia). */
    readonly specials?: readonly number[];
    /** Lo que le queda al rival o a otros: estados y si ya no puede actuar. */
    readonly leaves?: Readonly<Record<string, { readonly statuses?: readonly string[]; readonly acted?: boolean }>>;
    readonly attacker?: SeenSide;
    readonly defender?: SeenSide;
    /** HP de los demás al terminar. */
    readonly others?: Readonly<Record<string, number>>;
    /** Daño del Special de área a los demás. */
    readonly area?: Readonly<Record<string, number>>;
    /** Great Talent de los demás al terminar: se ve en su combate siguiente. */
    readonly talents?: Readonly<Record<string, Partial<Stats>>>;
    /** Casillas con Divine Vein al terminar. */
    readonly veins?: Readonly<Record<string, readonly string[]>>;
  };
}

const PLAIN = Array<string>(10).fill('........');
const rowsOf = (map: string | undefined) => (map ? file.maps[map as keyof typeof file.maps] : PLAIN);
const at = (square: string) => {
  const [row, column] = square.split(',').map(Number);
  return `${'abcdefgh'[column! - 1]}${11 - row!}` as Square;
};

const OWN_TURN = ['start-of-turn', 'after-start-of-turn', 'after-acting'];
const waits = (b: SkillEffectBlock, enemyPhase: boolean) => b.when === 'on-map' && b.at.every((moment) => OWN_TURN.includes(moment) && !(enemyPhase && moment === 'after-start-of-turn'));

function open(c: Pick<TrailerCombat, 'blue' | 'red' | 'skills' | 'waits' | 'enemyPhase' | 'map' | 'changes' | 'veins' | 'broken' | 'spent' | 'helped'> & { readonly seen?: TrailerCombat['seen'] }, unitId: string) {
  const team = (side: 'blue' | 'red') =>
    c[side].map(([id, start], i) => ({
      build: { ...neutralBuild(unit(id)), skills: { ...(kits[id as keyof typeof kits] as UnitBuild['skills']), ...c.skills?.[`${side}-${i}`] } },
      square: at(start),
    }));
  const teams = { blue: team('blue'), red: team('red') };
  const waiting = new Set<UnitBuild>(c.waits ? teams[c.waits].map((h) => h.build) : []);
  const hero: typeof ctx.lookup.hero = (build) => {
    const h = ctx.lookup.hero(build);
    return waiting.has(build) ? { ...h, skills: h.skills.map((s) => ({ ...s, effects: s.effects.filter((b) => !waits(b, c.enemyPhase?.includes(s.id) ?? false)) })) } : h;
  };
  const match = createMatch({ map: { rows: rowsOf(c.map) }, teams }, { ...ctx.lookup, hero });
  const moved = (['blue', 'red'] as const).flatMap((side) => c[side].flatMap(([, , now], i) => (now ? [{ unit: `${side}-${i}`, square: at(now) }] : [])));
  for (const [id, count] of Object.entries(c.seen?.start ?? {})) expect([id, matchUnit(match.start, id).specialCount]).toEqual([id, count]);
  for (const [id, begins] of Object.entries(c.seen?.begins ?? {})) {
    const { bonuses, penalties } = matchUnit(match.start, id);
    expect([id, { bonuses, penalties }]).toEqual([id, begins]);
  }
  let state = match.start;
  if (c.helped) {
    state = applyStep(match, state, { type: 'assist', unit: c.helped.unit, to: at(c.helped.to), target: c.helped.target }).state;
    if (c.helped.canto) state = applyStep(match, state, { type: 'canto', to: at(c.helped.canto) }).state;
    if (state.open) state = applyStep(match, state, { type: 'done' }).state;
    if (c.helped.button) {
      // Con un Style por usar, el botón espera a que actúe; y fuera de Summoner Duels el turno no pasa al rival en cada acción.
      state = applyStep(match, state, { type: 'adjust', changes: [{ unit: c.helped.unit, acted: true }] }).state;
      state = applyStep(match, { ...state, phase: 'blue' }, { type: 'duo', unit: c.helped.unit }).state;
      expect(matchUnit(state, c.helped.unit).acted).toBe(false);
    }
  }
  if (c.broken) state = applyStep(match, state, { type: 'adjust', changes: [], veins: Object.fromEntries(c.broken.map((s) => [at(s), null])) }).state;
  if (moved.length) state = applyStep(match, state, { type: 'adjust', changes: moved }).state;
  const changes = (c.changes ?? []).map(({ add, ...change }) => (add ? { ...change, statuses: [...new Set([...matchUnit(state, change.unit).statuses, ...add])] } : change));
  const veins = Object.fromEntries(Object.entries(c.veins ?? {}).flatMap(([vein, v]) => v.squares.map((s) => [at(s), { status: `divine-vein-${vein}`, side: v.side }])));
  state = applyStep(match, state, { type: 'adjust', changes, veins }).state;
  for (const [id, keys] of Object.entries(c.spent ?? {})) state = { ...state, units: { ...state.units, [id]: { ...matchUnit(state, id), used: Object.fromEntries(keys.map((k) => [k, 1])) } } };
  return { match, state: { ...state, phase: unitId.startsWith('red') ? ('red' as const) : ('blue' as const) } };
}

const side = (r: BattleSideResult) => (['atk', 'spd', 'def', 'res'] as const).map((k) => r.combatChanges[k]);

describe('combates de los tráileres y otros videos públicos', () => {
  for (const c of file.combats as unknown as readonly TrailerCombat[]) {
    it(`${c.id} (${c.minute}): ${c.what}`, () => {
      const { match, state } = open(c, c.attack.unit);
      const order: BattleOrder = { ...c.attack, to: at(c.attack.to) };
      for (const [id, statuses] of Object.entries(c.seen.had ?? {})) expect([id, [...matchUnit(state, id).statuses].sort()]).toEqual([id, [...statuses].sort()]);
      const { defenderId, rules, ...units } = prepareBattle(match, state, order);
      const extra = (id: string, u: BattleUnit): BattleUnit => {
        const more = c.deduced?.[id];
        return more ? { ...u, build: { ...u.build, blessingBonus: more }, hp: (u.hp ?? 0) + (more.hp ?? 0) } : u;
      };
      const attacker = extra(order.unit, units.attacker);
      const defender = extra(defenderId, units.defender);
      const raids = { ...rules, summonerDuels: false };
      const r = runBattle(attacker, defender, raids);
      const strikes = r.combat.strikes;
      const read = (who: 'attacker' | 'defender', seen: SeenSide | undefined) => {
        if (!seen) return {};
        const first = strikes.find((s) => s.side === who);
        // El pronóstico no cuenta lo que cambia durante el combate, como el daño por los HP perdidos o el que se devuelve.
        const fixed = first?.parts.extra.reduce((sum, e) => sum + ('kind' in e && (e.kind === 'lost-hp' || e.kind === 'returned') ? 0 : e.amount), 0) ?? 0;
        return {
          ...(seen.changes ? { changes: side(r[who]) } : {}),
          ...(seen.forecast !== undefined ? { forecast: first ? Math.min(99, Math.max(0, first.detail.baseDamage + Math.floor(fixed / 100))) : null } : {}),
          ...(seen.planned !== undefined ? { planned: r.combat.plan.strikes.filter((s) => s.side === who).length } : {}),
          ...(seen.hp !== undefined ? { hp: r[who].hpFinal } : {}),
          ...(seen.count !== undefined ? { count: r[who].specialCountEnd } : {}),
        };
      };
      expect(read('attacker', c.seen.attacker)).toEqual(c.seen.attacker ?? {});
      expect(read('defender', c.seen.defender)).toEqual(c.seen.defender ?? {});
      if (c.seen.sequence) expect(sequenceSteps(r).flatMap((s) => s.damage ?? [])).toEqual(c.seen.sequence);
      if (c.seen.specials) expect(strikes.flatMap((k, i) => (k.offensiveSpecial ? [i + 1] : []))).toEqual(c.seen.specials);
      for (const [id, damage] of Object.entries(c.seen.area ?? {})) {
        // Quien recibe el área sin combatir: el mismo ataque, contra él.
        const near = prepareBattle(match, { ...state, units: { ...state.units, [id]: { ...matchUnit(state, id), square: at('4,1') } } }, { ...order, to: at('6,1'), target: id });
        expect([id, areaSpecialDamage(near.attacker, near.defender, raids)]).toEqual([id, damage]);
      }
      if (c.seen.others || c.seen.veins || c.seen.talents || c.seen.leaves) {
        const after = applyStep(match, state, { type: 'attack', ...order }).state;
        if (c.seen.others) expect(Object.fromEntries(Object.keys(c.seen.others).map((id) => [id, matchUnit(after, id).hp]))).toEqual(c.seen.others);
        for (const [id, left] of Object.entries(c.seen.leaves ?? {})) {
          const u = matchUnit(after, id);
          expect([id, (left.statuses ?? []).filter((x) => !u.statuses.includes(x)), u.acted]).toEqual([id, [], left.acted ?? u.acted]);
        }
        for (const [id, talent] of Object.entries(c.seen.talents ?? {})) expect([id, matchUnit(after, id).greatTalent]).toEqual([id, talent]);
        for (const [vein, squares] of Object.entries(c.seen.veins ?? {})) {
          const found = Object.entries(after.veins).flatMap(([square, v]) => (v?.status === `divine-vein-${vein}` ? [square] : []));
          expect(squares.map(at).filter((s) => !found.includes(s))).toEqual([]);
        }
      }
    });
  }

  for (const c of file.moves as unknown as readonly TrailerMove[]) {
    it(`${c.id} (${c.minute}): ${c.what}`, () => {
      const { match, state } = open({ ...c, waits: 'red' }, c.unit);
      const own = matchUnit(state, c.unit).square!;
      const blue = (moves: ReadonlySet<Square>) => [...moves].filter((s) => s !== own).sort();
      if (!c.assist) {
        expect(blue(matchMoves(match, state, c.unit))).toEqual(c.reach.map(at).sort());
        return;
      }
      const { target, style, leaves = [] } = c.assist;
      const ready = applyStep(match, state, { type: 'adjust', changes: (c.acted ?? []).map((unit) => ({ unit, acted: true })) }).state;
      const after = applyStep(match, ready, { type: 'assist', unit: c.unit, to: own, target, ...(style ? { style } : {}) }).state;
      expect(blue(cantoMoves(match, after))).toEqual(c.reach.map(at).sort());
      const ally = matchUnit(after, target);
      expect({ acted: ally.acted, missing: leaves.filter((x) => !ally.statuses.includes(x)) }).toEqual({ acted: false, missing: [] });
    });
  }
});
