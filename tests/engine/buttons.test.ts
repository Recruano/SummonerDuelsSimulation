/**
 * Los botones Duo y Harmonized escritos (data/buttons.json), pulsados en un
 * tablero llano: qué le pasa a cada unidad.
 */
import { describe, expect, it } from 'vitest';
import { applyStep, createMatch, matchHero, matchUnit, type Match, type MatchState, type MatchStep, type SkillData, type Square, type UnitBuild, type UnitChange } from '../../src/engine';
import { loadGameData } from '../../src/data';
import { neutralBuild, skill, unit } from './fixtures';

const data = loadGameData();
/** Moonbow para cualquier arma: solo hace falta un contador. */
const { canUseWeapon: _any, ...SPECIAL } = skill('moonbow') as SkillData & { canUseWeapon?: unknown };
const MAX = 2;
const ROWS = Array.from({ length: 10 }, () => '........');
const FILLER = 'alfonse-prince-of-askr';
const LEFT: readonly Square[] = ['a1', 'b1', 'c1', 'd1', 'e1'];
const RIGHT: readonly Square[] = ['h10', 'g10', 'f10', 'e10', 'd10'];

interface Hero {
  readonly at?: Square;
  readonly id?: string;
  readonly skills?: readonly SkillData[];
}

/** `id` en c4 con el botón, y los demás donde se diga. */
function pressed(id: string, blue: readonly Hero[], red: readonly Hero[], changes: readonly UnitChange[] = [], skills: readonly SkillData[] = [SPECIAL as SkillData]) {
  const heroes = new Map<UnitBuild, { unit: ReturnType<typeof unit>; build: UnitBuild; skills: readonly SkillData[] }>();
  const team = (list: readonly Hero[], starts: readonly Square[]) =>
    starts.map((start, i) => {
      const hero = list[i] ?? {};
      const build = neutralBuild(unit(hero.id ?? FILLER));
      heroes.set(build, { unit: unit(hero.id ?? FILLER), build, skills: hero.skills ?? [SPECIAL as SkillData] });
      return { build, square: hero.at ?? start };
    });
  const match: Match = createMatch(
    { map: { rows: ROWS }, teams: { blue: team([{ at: 'c4', id, skills }, ...blue], LEFT), red: team(red, RIGHT) } },
    { hero: (b) => heroes.get(b)!, status: (s) => data.statusesById.get(s), button: (u) => data.buttonsByUnit.get(u) },
  );
  const steps: MatchStep[] = [{ type: 'adjust', changes }, { type: 'duo', unit: 'blue-0' }];
  const state = steps.reduce<MatchState>((s, step) => applyStep(match, s, step).state, match.start);
  return { match, state, of: (who: string) => matchUnit(state, who) };
}
type Result = ReturnType<typeof pressed>;
const each = <T>(r: Result, get: (u: ReturnType<Result['of']>) => T, ...ids: string[]): T[] => ids.map((id) => get(r.of(id)));
const acted = (r: Result, ...ids: string[]) => each(r, (u) => u.acted, ...ids);
const done = (...ids: string[]): UnitChange[] => ids.map((id) => ({ unit: id, acted: true }));

describe('todos los botones', () => {
  const duos = data.units.filter((u) => u.duo);

  it('están los 104, y ninguno más', () => {
    expect([...data.buttonsByUnit.keys()].sort()).toEqual(duos.map((u) => u.id).sort());
    expect(duos).toHaveLength(104);
  });

  it('cada uno hace algo si se dan sus condiciones', () => {
    // Todos ya actuaron y combatieron, con penalizaciones, heridos y a medio cargar.
    const spent = { acted: true, hp: 20, penalties: { atk: 7 }, statuses: ['panic', 'vantage'], specialCount: 2 } as const;
    const idle = duos.filter(({ id }) => {
      const near: Hero[] = [{ at: 'c5', id }, { at: 'd4', id: 'cordelia-knight-paragon' }];
      const everyone = ['blue-0', 'blue-1', 'blue-2', 'red-0', 'red-1'].map((who) => ({ unit: who, ...spent, ...(who === 'blue-2' ? { hp: 10 } : {}) }));
      const ready = data.buttonsByUnit.get(id)!.if ? everyone.map((c) => ({ ...c, flags: ['fought' as const] })) : everyone;
      const { state, match } = pressed(id, near, [{ at: 'c7', id: 'norne-the-volunteer' }, { at: 'd8' }], ready);
      const same = everyone.every(({ unit: who, hp }) => {
        const u = matchUnit(state, who);
        return u.acted && u.hp === hp && u.specialCount === 2 && u.square === matchUnit(match.start, who).square && u.statuses.join() === 'panic,vantage' && Object.keys(u.bonuses).length === 0;
      });
      return same && Object.keys(state.veins).length === 0;
    });
    expect(idle.map((u) => u.id)).toEqual([]);
  });
});

describe('otra acción a un aliado', () => {
  const near: Hero[] = [{ at: 'c5' }, { at: 'd4' }, { at: 'h1' }];
  const tired = done('blue-0', 'blue-1', 'blue-2', 'blue-3');

  it('Dimitri: el que ya actuó con más HP a 2 casillas; si no hay, él mismo', () => {
    expect(acted(pressed('dimitri-dual-idealists', near, [], [...tired, { unit: 'blue-2', hp: 9 }]), 'blue-0', 'blue-1', 'blue-2')).toEqual([true, false, true]);
    expect(acted(pressed('dimitri-dual-idealists', near, [], tired), 'blue-0', 'blue-1', 'blue-2')).toEqual([true, true, true]);
    expect(acted(pressed('dimitri-dual-idealists', near, [], done('blue-0', 'blue-3')), 'blue-0', 'blue-3')).toEqual([false, true]);
  });

  it('Alm: de sus mismos juegos y en todo el mapa; Azura, a 2 casillas y sin alternativa', () => {
    // Celica sale en los dos juegos de Alm; Alfonse, en ninguno.
    const celica: Hero[] = [{ at: 'h1', id: 'celica-caring-princess' }, { at: 'c5' }];
    expect(acted(pressed('alm-for-others-sake', celica, [], tired), 'blue-0', 'blue-1', 'blue-2')).toEqual([true, false, true]);
    expect(acted(pressed('caeda-sea-blossom-pair', near, [], tired), 'blue-0', 'blue-1')).toEqual([true, true]);
  });

  it('Lyn (Earth and Sky): también con Laws of Sacae', () => {
    const r = pressed('lyn-earth-and-sky', near, [], [...tired, { unit: 'blue-3', acted: true, statuses: ['laws-of-sacae'] }]);
    expect(acted(r, 'blue-0', 'blue-1', 'blue-3')).toEqual([true, true, false]);
    expect(r.of('blue-3').statuses).toContain('resonance-blades');
  });

  it('Peony: el de al lado con más HP; Fortuna y Marth le dan además sus estados', () => {
    const more = [...tired, { unit: 'blue-2', hp: 9 }];
    expect(pressed('peony-alfar-dream-duo', near, [], more).of('blue-1')).toMatchObject({ acted: false, bonuses: { atk: 3, spd: 3, def: 3, res: 3 }, statuses: ['air-orders'] });
    expect(pressed('fortuna-snowy-feathers', near, [], more).of('blue-1')).toMatchObject({ acted: false, statuses: ['goddess-of-fate', 'atk-liberate', 'spd-liberate'] });
    expect(pressed('marth-love-and-courage', near, [], more).of('blue-1')).toMatchObject({ acted: false, statuses: ['potent-follow', 'neutralize-bonuses'] });
  });

  it('los que piden haber combatido no se pueden usar antes', () => {
    expect(() => pressed('lucina-shadows-of-fate', near, [], tired)).toThrow('no puede usar');
    expect(acted(pressed('lucina-shadows-of-fate', near, [], [...tired, { unit: 'blue-0', acted: true, flags: ['fought'] }]), 'blue-0')).toEqual([false]);
    expect(() => pressed('sharena-pillars-of-peace', near, [], tired)).toThrow('no puede usar');
    // Plumeria, al revés: solo si no ha combatido.
    expect(acted(pressed('plumeria-spring-dance', near, [], tired), 'blue-0')).toEqual([false]);
    expect(acted(pressed('plumeria-spring-dance', near, [], [...tired, { unit: 'blue-0', acted: true, flags: ['fought'] }]), 'blue-0')).toEqual([true]);
  });
});

describe('a quién alcanzan', () => {
  it('Hector, solo sus 3 columnas; Líf, la mitad de los HP perdidos por los suyos', () => {
    const foes: Hero[] = [{ at: 'd9' }, { at: 'e4' }];
    const hector = pressed('hector-dressed-up-duo', [], foes);
    const full = hector.match.heroes.get('red-0')!.maxHp;
    expect(each(hector, (u) => u.hp, 'red-0', 'red-1')).toEqual([full - 20, full]);
    const lif = pressed('lif-undying-ties-duo', [{ at: 'c5' }, { at: 'h1' }], foes, [{ unit: 'blue-1', hp: full - 21 }, { unit: 'blue-2', hp: 1 }]);
    expect(each(lif, (u) => u.hp, 'red-0', 'red-1')).toEqual([full, full - 20]);
    expect(lif.of('red-1').penalties).toEqual({ atk: 7, spd: 7 });
  });

  it('Marth (Royal Altean): voladores y acorazados de sus 3 filas, sin contarse', () => {
    const r = pressed('marth-royal-altean-duo', [{ at: 'h5', id: 'cordelia-knight-paragon' }, { at: 'c6', id: 'cordelia-knight-paragon' }, { at: 'c5' }], []);
    expect(each(r, (u) => u.statuses, 'blue-0', 'blue-1', 'blue-2', 'blue-3')).toEqual([[], ['bonus-doubler'], [], []]);
  });

  it('Nina: en línea recta o con algún Penalty', () => {
    const r = pressed('nina-shadowy-figures', [], [{ at: 'c9' }, { at: 'h8' }, { at: 'g7' }], [{ unit: 'red-1', statuses: ['guard'] }]);
    expect(each(r, (u) => u.penalties.atk, 'red-0', 'red-1', 'red-2')).toEqual([7, 7, undefined]);
    expect(r.of('blue-0').statuses).toEqual(['mobility-increased']);
  });

  it('Lyon: termina la acción a quien no ha actuado; a los demás, la del turno siguiente', () => {
    const r = pressed('lyon-esteemed-royals', [], [{ at: 'c9' }, { at: 'h4' }, { at: 'g7' }], done('red-1'));
    expect(acted(r, 'red-0', 'red-1', 'red-2')).toEqual([true, true, false]);
    expect(each(r, (u) => u.statuses, 'red-0', 'red-1')).toEqual([[], ['action-ends-after-start-of-turn']]);
  });

  it('Freyja quita dos efectos Bonus, no los de stats; Sothis carga a quien está en su máximo', () => {
    const r = pressed('freyja-parallel-hearts', [], [{ at: 'c9' }], [{ unit: 'red-0', bonuses: { atk: 6 }, statuses: ['vantage', 'dodge', 'empathy'] }]);
    expect(r.of('red-0')).toMatchObject({ bonuses: { atk: 6 }, statuses: ['vantage', 'frozen', 'discord'] });
    const sothis = pressed('sothis-bound-spirit-duo', [{ at: 'c5' }, { at: 'd4' }], [], [{ unit: 'blue-1', specialCount: 1 }]);
    expect(each(sothis, (u) => u.specialCount, 'blue-0', 'blue-1', 'blue-2')).toEqual([MAX - 1, 1, MAX - 1]);
  });

  it('Sigurd (Destined Duo): los de al lado pasan al otro lado', () => {
    const r = pressed('sigurd-destined-duo', [{ at: 'c5' }, { at: 'b4' }, { at: 'd4' }], []);
    expect(each(r, (u) => u.square, 'blue-1', 'blue-2', 'blue-3')).toEqual(['c3', 'b4', 'd4']);
    // Con un aliado a cada lado, o con nadie al lado, no se puede usar (confirmado jugando).
    expect(() => pressed('sigurd-destined-duo', [{ at: 'b4' }, { at: 'd4' }], [])).toThrow('Ningún aliado');
    expect(() => pressed('sigurd-destined-duo', [], [])).toThrow('Ningún aliado');
  });
});
