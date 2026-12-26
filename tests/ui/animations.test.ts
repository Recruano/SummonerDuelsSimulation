/** Las animaciones del duelo solo enseñan lo que ya pasó: al acabar cada una, el tablero es el de la partida. */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadMaps } from '../../src/data/maps';
import { CAPTURE_ZONE, attackSquares, cantoMoves, livingHeroes, matchBoard, matchUnit, matchUnits, otherSide, tileAt, type MatchStep, type Square } from '../../src/engine';
import { MS, kindsOf } from '../../src/ui/map/anim/director';
import { cornerOf, type Stage } from '../../src/ui/map/anim/stage';
import { readAnimations } from '../../src/ui/map/anim/useStage';
import { addStep, assistOptions, assistPlan, cantoAssistOptions, reachOf, reachable, standSquares, startRun, stateOf, veinStep, type MatchContext, type MatchRun } from '../../src/ui/map/matchModel';
import type { ReadyState } from '../../src/ui/map/model';
import { exampleMapState } from './examples';
import { ofState, ofView, rig, settle } from './stage-rig';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const game = await loadAllSkills(loadGameData(), catalog, descriptions);
const ctx: MatchContext = { calc: { game, catalog, descriptions }, maps: { maps: loadMaps(), unitsById: game.unitsById } };
const status = (id: string) => game.statusesById.get(id);
const setup = exampleMapState(ctx.maps);

/** Enseña el último paso de la partida. */
const playLast = (play: ReturnType<typeof rig>['play'], run: MatchRun) => play(run.match, run.entries.at(-2)?.state ?? run.match.start, run.entries.at(-1)!);

/** Los mismos equipos en las salidas de otro mapa. */
const atStarts = (mapId: string): ReadyState['teams'] => {
  const map = ctx.maps.maps.find((m) => m.id === mapId)!;
  const on = (side: 'blue' | 'red') => setup.teams[side].map((u, i) => ({ ...u, square: map[side][i]! }));
  return { blue: on('blue'), red: on('red') };
};

/** Azar que siempre sale igual. */
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/** Un paso cualquiera de los que se pueden dar ahora; mejor atacar o asistir que solo moverse. */
function anyStep(run: MatchRun, random: () => number): MatchStep {
  const state = stateOf(run);
  const { match } = run;
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  if (state.status === 'turn-over') return { type: 'next-turn' };
  if (state.open) {
    const { unit, cadenza } = state.open;
    if (cadenza.length > 0 && random() < 0.7) return { type: 'cadenza', target: pick(cadenza) };
    const squares = cantoMoves(match, state);
    const helps = [...cantoAssistOptions(run, unit, squares)];
    if (helps.length > 0 && random() < 0.5) {
      const [assist, from] = pick(helps);
      return { type: 'canto', to: pick(from), assist };
    }
    return squares.size > 0 && random() < 0.8 ? { type: 'canto', to: pick([...squares]) } : { type: 'done' };
  }
  const ready = livingHeroes(match, state, state.phase!).filter((h) => !matchUnit(state, h.id).acted);
  const hero = pick(ready);
  if (hero.unit.duo && random() < 0.3) return { type: 'duo', unit: hero.id };
  const squares = reachable(run, hero.id, false);
  const reach = reachOf(match, state, hero.id, false, false);
  const foes = matchUnits(match, state).filter((u) => u.side !== hero.side);
  const attacks = [...squares].flatMap((to) => {
    const hit = attackSquares(matchBoard(match, state, hero.side), [to], reach.from, reach.to);
    return foes.filter((f) => hit.has(f.square)).map((f) => ({ type: 'attack' as const, unit: hero.id, to, target: f.id }));
  });
  if (attacks.length > 0 && random() < 0.8) return pick(attacks);
  const plan = assistPlan(match, state, hero.id, false, false);
  const helps = plan && !plan.byHand ? [...assistOptions(run, hero.id, squares, plan)] : [];
  if (helps.length > 0 && random() < 0.6) {
    const [target, from] = pick(helps);
    return { type: 'assist', unit: hero.id, to: pick(from), target };
  }
  return random() < 0.03 ? { type: 'end-turn' } : { type: 'move', unit: hero.id, to: pick([...squares]) };
}

describe('animar una partida', () => {
  const seen = new Set<string>();
  it.each([3, 11, 29, 57, 101, 211])('cada jugada acaba como la partida (azar %i)', async (seed) => {
    const random = dice(seed);
    const { stage, play } = rig(status);
    let run = startRun(setup, ctx);
    for (let i = 0, tries = 0; stateOf(run).status !== 'finished' && i < 90 && tries < 600; tries++) {
      let next: MatchRun;
      try {
        next = addStep(run, anyStep(run, random));
      } catch {
        continue; // Un paso que las reglas no dejan dar: se prueba otro.
      }
      run = next;
      i++;
      const { view, ms } = await playLast(play, run);
      const { step, events } = run.entries.at(-1)!;
      expect(ofView(view), `${i}: ${JSON.stringify(step)}`).toEqual(ofState(stateOf(run)));
      expect(ms).toBeLessThan(20_000);
      expect(stage.view).toBeNull();
      for (const e of events) seen.add(e.type);
    }
  });
  it('entre todas salen los sucesos que se animan', () => {
    for (const type of ['moved', 'combat', 'defeated', 'effects', 'assisted', 'again', 'veins', 'captured', 'turn-started']) expect([...seen]).toContain(type);
  });
});

describe('el final de la partida', () => {
  it('los puntos de la zona del último turno no preparan otro: quien ya actuó sigue en gris', async () => {
    let run = startRun(setup, ctx);
    for (const unit of ['blue-0', 'blue-1']) {
      const square = [...standSquares(run.match, stateOf(run), unit)].find((s) => CAPTURE_ZONE.has(s))!;
      run = addStep(run, { type: 'adjust', changes: [{ unit, square }] });
    }
    while (stateOf(run).status !== 'finished') run = addStep(run, { type: stateOf(run).status === 'turn-over' ? 'next-turn' : 'end-turn' });
    expect(run.entries.at(-1)!.events).toContainEqual(expect.objectContaining({ type: 'captured', side: 'blue' }));
    const { view } = await playLast(rig(status).play, run);
    expect(ofView(view)).toEqual(ofState(stateOf(run)));
  });
});

describe('romper lo que tapa el paso', () => {
  it('un bloque de hielo desaparece del tablero', async () => {
    const start = startRun(setup, ctx);
    const near = addStep(start, veinStep(start.match, 'a5', 0, { status: 'divine-vein-ice', side: 'red' }));
    const { play } = rig(status);
    const broken = addStep(near, { type: 'break-wall', unit: 'blue-0', to: 'a4', wall: 'a5' });
    const { view } = await playLast(play, broken);
    expect(view.veins).not.toHaveProperty('a5');
    expect(ofView(view)).toEqual(ofState(stateOf(broken)));
  });

  it('un muro sigue entero hasta que le llega el golpe', async () => {
    const start = startRun({ ...setup, mapId: 'enclosed-ruins', teams: atStarts('enclosed-ruins') }, ctx);
    const state = stateOf(start);
    const { stage, director, play } = rig(status);
    const hits = livingHeroes(start.match, state, 'blue').flatMap(({ id }) =>
      [...reachable(start, id, false)].flatMap((to) => {
        try {
          return [addStep(start, { type: 'break-wall', unit: id, to, wall: 'h3' })];
        } catch {
          return []; // Desde ahí no llega.
        }
      }),
    );
    const run = hits[0]!;
    void director.start(run.match, state, run.entries.at(-1)!);
    expect(tileAt(stage.view!.board!, 'h3')).toEqual(tileAt(matchBoard(run.match, state), 'h3'));
    expect(tileAt(stage.view!.board!, 'h3')).not.toEqual(tileAt(matchBoard(run.match, stateOf(run)), 'h3'));
    const { view } = await playLast(play, run);
    expect(view.board).toBeNull();
    expect(ofView(view)).toEqual(ofState(stateOf(run)));
  });
});

describe('preparar una acción', () => {
  const start = startRun(setup, ctx);
  const state = stateOf(start);
  const from = matchUnit(state, 'blue-4').square!;
  const to = [...reachable(start, 'blue-4', false)].find((s) => s !== from)!;
  const aim = { unit: 'blue-4', from, target: null, bubble: null };
  const at = (stage: Stage) => [stage.pose('blue-4').x, stage.pose('blue-4').y];

  it('anda hasta la casilla, y al confirmar no vuelve a empezar', async () => {
    const { stage, director, play } = rig(status);
    director.aim(start.match, state, { ...aim, to });
    await settle();
    expect(at(stage)).toEqual([...cornerOf(from)]);
    for (let i = 0; i < 40; i++) {
      stage.tick(40);
      await settle();
    }
    expect(at(stage)).toEqual([...cornerOf(to)]);
    const moved = addStep(start, { type: 'move', unit: 'blue-4', to });
    const { view, ms } = await playLast(play, moved);
    expect(view.units['blue-4']!.square).toBe(to);
    // Solo falta el destello con el que termina la acción.
    expect(ms).toBeLessThan(MS.flash + 200);
  });

  it('confirmar antes de que llegue la deja llegar', async () => {
    const { stage, director, play } = rig(status);
    director.aim(start.match, state, { ...aim, to });
    stage.tick(40);
    await settle();
    const { view } = await playLast(play, addStep(start, { type: 'move', unit: 'blue-4', to }));
    expect(view.units['blue-4']!.square).toBe(to);
    expect(at(stage)).toEqual([...cornerOf(view.units['blue-4']!.square as Square)]);
  });

  it('soltarla la devuelve a su casilla', async () => {
    const { stage, director } = rig(status);
    stage.place('blue-4', from, { setAttribute: () => {} } as unknown as SVGGElement);
    director.aim(start.match, state, { ...aim, to });
    stage.tick(80);
    await settle();
    director.aim(start.match, state, null);
    expect(at(stage)).toEqual([...cornerOf(from)]);
    expect(stage.aim).toBeNull();
  });

  it('otra jugada corta la que estaba en marcha', async () => {
    const { stage, director, play } = rig(status);
    const one = addStep(start, { type: 'move', unit: 'blue-4', to });
    const cut = director.start(one.match, state, one.entries[0]!);
    stage.tick(40);
    await settle();
    const mover = livingHeroes(one.match, stateOf(one), otherSide('blue'))[0]!;
    const two = addStep(one, { type: 'move', unit: mover.id, to: matchUnit(stateOf(one), mover.id).square! });
    const { view } = await playLast(play, two);
    await cut;
    expect(ofView(view)).toEqual(ofState(stateOf(two)));
  });
});

describe('qué efecto le toca a cada cambio', () => {
  const none = { atk: 0, spd: 0, def: 0, res: 0 };
  const plain = { bonuses: none, penalties: none, statuses: [] as string[] };
  const after = (patch: Partial<typeof plain>, before: Partial<typeof plain> = {}) => kindsOf({ ...plain, ...before }, { ...plain, ...before, ...patch }, status);

  it('separa bonus, estados y penalizaciones', () => {
    expect(after({ bonuses: { ...none, atk: 6 } })).toEqual(['gold']);
    expect(after({ statuses: ['null-panic'] })).toEqual(['cyan']);
    expect(after({ penalties: { ...none, spd: 7 } })).toEqual(['blueFall']);
    expect(after({ statuses: ['gravity'] })).toEqual(['rings']);
    expect(after({ statuses: ['isolation'] })).toEqual(['dust']);
    expect(after({ statuses: ['panic'] })).toEqual(['smoke']);
    expect(after({})).toEqual([]);
  });
  it('perder los Bonus es la nube roja, y no se junta con la columna azul', () => {
    expect(after({ statuses: [] }, { statuses: ['null-panic'] })).toEqual(['ember']);
    expect(after({ statuses: ['exposure'], penalties: { ...none, def: 5 } })).toEqual(['ember']);
  });
  it('que se le pase una penalización no se anima', () => {
    expect(after({ penalties: none, statuses: [] }, { penalties: { ...none, atk: 5 }, statuses: ['panic'] })).toEqual([]);
  });
});

describe('la opción de las animaciones', () => {
  it('de inicio son normales, o ninguna si el sistema pide menos movimiento', () => {
    expect(readAnimations(null, false)).toBe('normal');
    expect(readAnimations(null, true)).toBe('off');
    expect(readAnimations('"raro"', false)).toBe('normal');
  });
  it('manda lo que se eligió', () => {
    expect(readAnimations('"fast"', true)).toBe('fast');
    expect(readAnimations('"off"', false)).toBe('off');
  });
});
