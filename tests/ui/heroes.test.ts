import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadMaps } from '../../src/data/maps';
import { TEAM_SIDES, type UnitBuild } from '../../src/engine';
import { buildFromSide, computeBattle, defaultSide, newCalc, parseState, putBuild, sideFromBuild, type CalcContext } from '../../src/ui/calculator/model';
import { chooseTeam, emptyMapState, pairOf, parseMapState, plainBuild, replaceUnit, restoreSlot, setPair, slotContent, unitAt, type MapContext, type MapState, type Slot, type TeamChoice } from '../../src/ui/map/model';
import { readBackup, writeBackup } from '../../src/ui/teams/backup';
import { readHero } from '../../src/ui/teams/readTeam';
import { heroShelf, suggestedHeroName } from '../../src/ui/teams/savedHeroes';
import { teamShelf } from '../../src/ui/teams/savedTeams';
import { readCode, writeCode, type Share } from '../../src/ui/teams/share';
import type { Outcome, TextStorage } from '../../src/ui/teams/shelf';
import links from './enlaces-v1.json';
import { exampleTeams } from './examples';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const game = await loadAllSkills(loadGameData(), catalog, descriptions);
const calc: CalcContext = { game, catalog, descriptions };
const maps = loadMaps();
const ctx: MapContext = { maps, unitsById: game.unitsById };
const examples = exampleTeams(ctx);
const [gullveigTeam, leonieTeam] = ['gullveig', 'leonie'].map((id): TeamChoice => {
  const { units, supports = [] } = examples.find((t) => t.id === id)!;
  return { units, supports };
}) as [TeamChoice, TeamChoice];
const gullveig = gullveigTeam.units[0]!;
const leonie = leonieTeam.units[0]!;

function browser(start: Record<string, string> = {}) {
  const data = new Map(Object.entries(start));
  const storage: TextStorage = { read: (key) => data.get(key) ?? null, write: (key, value) => (data.set(key, JSON.stringify(value)), true) };
  const list = () => {
    const opened = heroShelf.open(storage.read(heroShelf.key));
    if (opened.status !== 'ready') throw new Error(opened.status);
    return heroShelf.list(opened.entries, calc);
  };
  return { data, storage, list, add: (name: string, build: UnitBuild) => done(heroShelf.change(storage, (e) => heroShelf.add(e, name, { build }, calc))) };
}

function done<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.value;
}

describe('mis héroes: la lista', () => {
  it('guarda la build y nada del duelo ni del combate', () => {
    const b = browser();
    b.add(suggestedHeroName(leonie, calc), leonie);
    b.add('Leonie', { ...leonie, merges: 3, noSupport: true, blessingBonus: { hp: 3 } });
    expect(b.list().items.map((h) => h.name)).toEqual(['Leonie (2)', 'Leonie']);
    expect(b.list().items.map((h) => h.build)).toEqual([{ ...leonie, merges: 3 }, leonie]);
    expect(JSON.parse(b.data.get(heroShelf.key)!)).toMatchObject({ version: 1, heroes: [{ rev: 1 }, { rev: 1, name: 'Leonie', build: leonie }] });
    expect([...b.data.keys()]).toEqual(['feh-pvp-sim:heroes']);
  });

  it('todos los de ejemplo se leen iguales y se reconocen, se llamen como se llamen', () => {
    const b = browser();
    const builds = examples.flatMap((t) => t.units);
    for (const [i, build] of builds.entries()) b.add(`Héroe ${i}`, build);
    const { items } = b.list();
    for (const [i, build] of builds.entries()) {
      const read = readHero({ build }, calc)!;
      expect(read).toEqual({ build, lost: [] });
      expect(heroShelf.findSame(items, read)?.build).toEqual(items.find((h) => h.name === `Héroe ${i}`)!.build);
    }
    expect(heroShelf.findSame(items, { build: plainBuild('abel-the-panther') })).toBeUndefined();
  });

  it('se guarda en lugar de otro, y no pisa lo que guardó otra pestaña', () => {
    const b = browser();
    const { link, name } = b.add('Leonie', leonie);
    const put = (build: UnitBuild) => done(heroShelf.change(b.storage, (e) => heroShelf.saveChanges(e, { ...link, name }, { build }, calc)));
    expect(put({ ...leonie, merges: 1 })).toMatchObject({ aside: false, name: 'Leonie' });
    expect(put({ ...leonie, merges: 2 })).toMatchObject({ aside: true, name: 'Leonie (2)' });
    expect(b.list().items.map((h) => h.build.merges)).toEqual([2, 1]);
  });

  it('uno dañado o de una unidad que ya no existe no afecta a los demás, y sigue guardado', () => {
    const bad = [null, { id: 'a', name: 'Sin build' }, { id: 'b', name: 'Nadie', build: { ...leonie, unitId: 'nadie' } }];
    const b = browser({ [heroShelf.key]: JSON.stringify({ version: 1, heroes: bad }) });
    b.add('Leonie', { ...leonie, skills: { ...leonie.skills, a: 'no-existe' } });
    expect(b.list().items.map((h) => h.name)).toEqual(['Leonie']);
    expect(b.list().unreadable.map((h) => h.name)).toEqual(['Héroe sin nombre', 'Sin build', 'Nadie']);
    expect(JSON.parse(b.data.get(heroShelf.key)!).heroes.slice(1)).toEqual(bad);
    for (const raw of [null, 3, [], {}, { build: null }, { build: 3 }, { build: [] }]) expect(readHero(raw, calc)).toBeNull();
  });
});

describe('usar un héroe guardado', () => {
  it('en cualquier puesto de cualquier equipo', () => {
    for (const side of TEAM_SIDES) {
      for (const index of [0, 4]) {
        const ref = { side, index };
        const state = restoreSlot(emptyMapState(ctx), ref, { build: leonie, pair: undefined }, ctx);
        expect(unitAt(state, ref).build).toEqual(leonie);
        expect(parseMapState(JSON.stringify(state), ctx)).toEqual(state);
      }
    }
  });

  it('deshacer deja el puesto como estaba, con su pareja de apoyo', () => {
    const ref = { side: 'blue', index: 1 } as const;
    const pair = { heroes: [1, 3], rank: 'S' } as const;
    const before: MapState = setPair(chooseTeam<Slot>(emptyMapState(ctx), 'blue', { units: gullveigTeam.units }, ctx), ref, pair);
    const kept = slotContent(before, ref);
    const put = restoreSlot(before, ref, { build: leonie, pair: undefined }, ctx);
    expect([unitAt(put, ref).build, pairOf(put, ref)]).toEqual([leonie, undefined]);
    const back = restoreSlot(put, ref, kept, ctx);
    expect([unitAt(back, ref).build, back.supports]).toEqual([unitAt(before, ref).build, before.supports]);
    // El otro ya no está, o ya tiene otra pareja: vuelve el héroe sin ella.
    const alone = restoreSlot(replaceUnit(put, { side: 'blue', index: 3 }, null, ctx), ref, kept, ctx);
    const taken = restoreSlot(setPair(put, { side: 'blue', index: 3 }, { heroes: [3, 4], rank: 'A' }), ref, kept, ctx);
    expect([pairOf(alone, ref), pairOf(taken, ref)]).toEqual([undefined, undefined]);
    expect(taken.supports.blue).toEqual([{ heroes: [3, 4], rank: 'A' }]);
    // Otra build de la misma unidad no rompe la pareja, y un puesto vacío vuelve a estarlo.
    expect(pairOf(restoreSlot(before, ref, { build: { ...kept.build!, merges: 0 }, pair: undefined }, ctx), ref)).toEqual(pair);
    expect(unitAt(restoreSlot(put, ref, { build: null, pair: undefined }, ctx), ref).build).toBeNull();
  });

  it('en la calculadora: la misma build, y un combate que se puede jugar', () => {
    const [attacker, defender] = [putBuild(null, gullveig), putBuild(defaultSide('abel-the-panther'), leonie)];
    expect([buildFromSide(attacker), buildFromSide(defender)]).toEqual([gullveig, leonie]);
    expect(attacker.isCaptain).toBe(gullveig.skills.captain !== undefined);
    const state = newCalc(attacker, defender);
    expect(parseState(JSON.stringify(state), calc)).toEqual(state);
    expect(computeBattle(state, calc)).toMatchObject({ ok: true });
  });

  it('en la calculadora conserva la situación puesta a mano, menos el HP y el contador', () => {
    const side = { ...defaultSide('abel-the-panther'), hp: 5, specialCount: 1, bonuses: { atk: 6 }, statuses: ['guard'], allies: [{ distance: 1 }], blessingBonus: { hp: 3 }, isCaptain: true };
    expect(putBuild(side, leonie)).toEqual({ ...sideFromBuild(leonie), bonuses: { atk: 6 }, statuses: ['guard'], allies: [{ distance: 1 }], blessingBonus: { hp: 3 }, isCaptain: true });
  });
});

describe('compartir un héroe', () => {
  const read = (code: string) => readCode(code, calc, maps);
  const forge = (wire: unknown): string => `1.${deflateSync(JSON.stringify(wire)).toString('base64url')}`;

  it('llega igual, con su nombre o con el de la unidad', async () => {
    for (const build of examples.flatMap((t) => t.units)) {
      const code = await writeCode({ kind: 'hero', hero: { name: 'El mío', build } });
      expect(await read(code)).toEqual({ ok: true, value: { kind: 'hero', hero: { name: 'El mío', build, lost: [] } } });
      expect(code.length).toBeLessThan(320);
    }
    expect(await read(await writeCode({ kind: 'hero', hero: { name: '', build: leonie } }))).toMatchObject({ value: { hero: { name: 'Leonie' } } });
  });

  /** Este enlace ya puede estar mandado: si deja de pasar, está mal el código, no la prueba. */
  it('el enlace fijo de la versión 1 se sigue abriendo', async () => {
    const { code, share } = links.heroe as unknown as { readonly code: string; readonly share: Extract<Share, { kind: 'hero' }> };
    expect(await read(code)).toEqual({ ok: true, value: { kind: 'hero', hero: { ...share.hero, lost: [] } } });
  });

  it('lo que no se entiende da un aviso, y lo que ya no vale se quita y se dice', async () => {
    for (const wire of [['h'], ['h', 'x'], ['h', 'x', 0], ['h', 'x', 'hola'], ['h', 7, [leonie.unitId]]]) expect(await read(forge(wire)), JSON.stringify(wire)).toEqual({ ok: false, error: 'unreadable' });
    for (const wire of [['h', 'x', ['nadie']], ['h', 'x', [{}]], ['h', 'x', []]]) expect(await read(forge(wire)), JSON.stringify(wire)).toEqual({ ok: false, error: 'no-heroes' });
    expect(await read(forge(['h', ' <b>\n', [leonie.unitId, ['no-existe'], 99]]))).toEqual({
      ok: true,
      value: {
        kind: 'hero',
        hero: {
          name: '<b>',
          build: { ...plainBuild(leonie.unitId), merges: 10 },
          lost: ['la skill «no-existe» de Leonie (Arma) ya no existe', 'Leonie tenía merges, flores o stats que no valen, y se corrigieron'],
        },
      },
    });
  });
});

describe('copia de seguridad con héroes', () => {
  const teams = teamShelf.add([], 'Equipo', gullveigTeam, calc).entries;
  const heroes = heroShelf.add([], 'Leonie', { build: leonie }, calc).entries;

  it('lleva las dos listas, y cargarla dos veces no repite nada', () => {
    const backup = readBackup(writeBackup({ teams, heroes }));
    expect(backup).toEqual({ teams, heroes });
    const first = heroShelf.merge([], (backup as { heroes: readonly unknown[] }).heroes, calc);
    expect(first.value).toEqual({ added: 1, known: 0, unreadable: 0, lost: [] });
    expect(heroShelf.list(first.entries, calc).items[0]).toMatchObject({ name: 'Leonie', build: leonie });
    expect(heroShelf.merge(first.entries, heroes, calc).value).toMatchObject({ added: 0, known: 1 });
  });

  it('las de antes de «Mis héroes» se siguen leyendo, y la nueva la lee también la página de antes', () => {
    expect(readBackup(JSON.stringify({ version: 1, teams }))).toEqual({ teams, heroes: [] });
    expect(teamShelf.open(writeBackup({ teams, heroes }))).toEqual({ status: 'ready', entries: teams });
  });

  it('la de la calculadora lleva solo los héroes, y se carga en los dos sitios', () => {
    const text = writeBackup({ teams: [], heroes });
    expect(readBackup(text)).toEqual({ teams: [], heroes });
    expect(teamShelf.open(text)).toEqual({ status: 'ready', entries: [] });
  });

  it('lo que no es una copia no se carga', () => {
    for (const text of ['', '{', 'null', '[]', '{"version":1}', '{"version":1,"heroes":[]}', '{"version":1,"teams":[],"heroes":3}']) expect(readBackup(text), text).toBe('broken');
    expect(readBackup('{"version":2,"teams":[]}')).toBe('newer');
  });
});
