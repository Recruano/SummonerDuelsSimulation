/** Lo que comparten las pruebas de mapa con skills inventadas: un tablero vacío y cómo escribir bloques en una línea. */
import {
  applyStep,
  createMatch,
  matchMoves,
  matchUnit,
  type ButtonData,
  type MapBlock,
  type MapEffect,
  type MapGroup,
  type MapProperty,
  type Match,
  type MatchState,
  type MatchStep,
  type PassiveSkillData,
  type SkillCondition,
  type SkillData,
  type SkillEffectBlock,
  type Square,
  type StatusData,
  type UnitBuild,
  type UnitChange,
} from '../../src/engine';
import { loadGameData } from '../../src/data';
import { neutralBuild, skill, unit } from './fixtures';

export const data = loadGameData();
export const INFANTRY = 'alfonse-prince-of-askr';
export const ARCHER = 'norne-the-volunteer';
export const DUO = 'alm-lovebird-duo';
export const SWORD = 'silver-sword-plus';
export const ROWS = ['xx......', 'xx......', '........', '........', '........', '........', '........', '........', '......xx', '......xx'];
export const LEFT: readonly Square[] = ['a1', 'b1', 'c1', 'd1', 'e1'];
export const RIGHT: readonly Square[] = ['h10', 'g10', 'f10', 'e10', 'd10'];

export interface Hero {
  readonly at?: Square;
  readonly id?: string;
  readonly skills?: readonly (string | SkillData)[];
}

export const passive = (id: string, effects: readonly SkillEffectBlock[], slot = 'c'): PassiveSkillData =>
  ({ id, name: id, wikiPage: '(ficticio)', slot, exclusive: false, effects }) as PassiveSkillData;
export const on = (id: string, at: MapBlock['at'][number], then: readonly MapEffect[], more: Partial<MapBlock> = {}) => passive(id, [{ when: 'on-map', at: [at], then, ...more }]);
export const can = (id: string, then: readonly MapProperty[], cond?: SkillCondition) => passive(id, [{ when: 'always', ...(cond ? { if: cond } : {}), then }]);
export const combat = (id: string, block: object) => passive(id, [{ when: 'during-combat', ...block } as SkillEffectBlock]);
export const afterCombat = (id: string, then: readonly object[], more: object = {}) => passive(id, [{ when: 'after-combat', then, ...more } as unknown as SkillEffectBlock]);

export function setUp(blue: readonly Hero[], red: readonly Hero[] = [], button?: Pick<ButtonData, 'effects'>): Match {
  const heroes = new Map<UnitBuild, { unit: ReturnType<typeof unit>; build: UnitBuild; skills: readonly SkillData[] }>();
  const team = (list: readonly Hero[], starts: readonly Square[]) =>
    starts.map((start, i) => {
      const { at = start, id = INFANTRY, skills = [] } = list[i] ?? {};
      const build = neutralBuild(unit(id));
      const slots = (['c', 'b', 'a', 'x'] as const).values();
      const own = skills.map((s) => (typeof s === 'string' ? skill(s) : s.slot === 'c' ? ({ ...s, slot: slots.next().value } as SkillData) : s));
      heroes.set(build, { unit: unit(id), build, skills: own });
      return { build, square: at };
    });
  return createMatch(
    { map: { rows: ROWS }, teams: { blue: team(blue, LEFT), red: team(red, RIGHT) } },
    {
      hero: (b) => heroes.get(b)!,
      status: (id): StatusData | undefined => data.statusesById.get(id),
      button: (id) => (button && id === DUO ? { unitId: DUO, description: 'Prueba', ...button } : undefined),
    },
  );
}

export const run = (m: Match, steps: readonly MatchStep[], from: MatchState = m.start) => steps.reduce((s, step) => applyStep(m, s, step).state, from);
export const adjust = (...changes: UnitChange[]): MatchStep => ({ type: 'adjust', changes });
export const attack = (id: string, to: Square, target: string, more: object = {}): MatchStep => ({ type: 'attack', unit: id, to, target, ...more });
export const move = (id: string, to: Square): MatchStep => ({ type: 'move', unit: id, to });
export const over: MatchStep = { type: 'end-turn' };
export const nextTurn = (m: Match, state: MatchState) => {
  let s = state;
  while (s.status === 'playing') s = applyStep(m, s, s.open ? { type: 'done' } : over).state;
  return applyStep(m, s, { type: 'next-turn' }).state;
};
export const at = (m: Match, id: string, state = m.start) => matchUnit(state, id);
export const reaches = (m: Match, id: string, to: Square, state = m.start) => matchMoves(m, state, id).has(to);
export const veinOn = (id: string, moment: MapBlock['at'][number], area: object, turns: 1 | 2 = 1) =>
  on(id, moment, [{ type: 'divine-vein', vein: `divine-vein-${id}`, area, turns } as MapEffect]);
export const button = (then: readonly MapEffect[], more: Partial<MapBlock> = {}): Pick<ButtonData, 'effects'> => ({ effects: [{ when: 'on-map', at: ['button'], then, ...more }] });
export const press: MatchStep = { type: 'duo', unit: 'blue-0' };
export const bonus = (target: MapGroup | 'unit', stats: object) => ({ type: 'stat-bonus', target, stats }) as MapEffect;
