import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadMaps } from '../../src/data/maps';
import { TEAM_SIDES } from '../../src/engine';
import { PICK_SLOTS, canEquip, resolveSide, sideFromBuild, skillOptions, type CalcContext } from '../../src/ui/calculator/model';
import { teamOf } from '../../src/ui/map/duel';
import { EMPTY_TEAM, chooseTeam, emptyMapState, parseMapState, plainBuild, replaceUnit, setBuild, setPair, swapInMenu, type MapContext, type MapState, type Slot, type TeamChoice } from '../../src/ui/map/model';
import { readBuild, readTeam, sameTeam } from '../../src/ui/teams/readTeam';
import { dropEmptyLinks, linkStatus, parseLinks, suggestedName, teamShelf } from '../../src/ui/teams/savedTeams';
import { MAX_NAME_LENGTH, cleanName, type Outcome, type TextStorage } from '../../src/ui/teams/shelf';
import { exampleTeams } from './examples';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const game = await loadAllSkills(loadGameData(), catalog, descriptions);
const calc: CalcContext = { game, catalog, descriptions };
const ctx: MapContext = { maps: loadMaps(), unitsById: game.unitsById };
const examples = exampleTeams(ctx);
const example = (id: string): TeamChoice => {
  const { units, supports = [] } = examples.find((t) => t.id === id)!;
  return { units, supports };
};
const [sigurd, leonie, gullveig] = [example('sigurd'), example('leonie'), example('gullveig')];

/** Un navegador de mentira: `full` es que ya no deja guardar. */
function browser(start: Record<string, string> = {}) {
  const data = new Map(Object.entries(start));
  const state = { full: false };
  const storage: TextStorage = {
    read: (key) => data.get(key) ?? null,
    write: (key, value) => {
      if (state.full) return false;
      data.set(key, JSON.stringify(value));
      return true;
    },
  };
  const list = () => {
    const shelf = teamShelf.open(storage.read(teamShelf.key));
    if (shelf.status !== 'ready') throw new Error(shelf.status);
    return teamShelf.list(shelf.entries, calc);
  };
  return {
    data, state, storage, list,
    names: () => list().items.map((t) => t.name),
    add: (name: string, team: TeamChoice) => done(teamShelf.change(storage, (e) => teamShelf.add(e, name, team, calc))),
    raw: () => JSON.parse(data.get(teamShelf.key)!) as { version: number; teams: Record<string, unknown>[] },
  };
}

function done<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.value;
}

const withSkill = (team: TeamChoice, index: number, patch: Record<string, string>): TeamChoice => ({
  ...team,
  units: team.units.map((b, i) => (i === index && b ? { ...b, skills: { ...b.skills, ...patch } } : b)),
});

describe('leer un equipo', () => {
  it('los de ejemplo se leen iguales, sin perder nada', () => {
    for (const team of [sigurd, leonie, gullveig]) expect(readTeam(JSON.parse(JSON.stringify(team)), calc)).toEqual({ ...team, lost: [] });
  });

  it('uno sin completar también vale, y las builds se quedan en su puesto', () => {
    const units = [null, sigurd.units[1]!, null, null, sigurd.units[4]!];
    expect(readTeam({ units, supports: [] }, calc)).toEqual({ units, supports: [], lost: [] });
    expect(readTeam(EMPTY_TEAM, calc)).toEqual({ ...EMPTY_TEAM, supports: [], lost: [] });
  });

  it('lo que ya no existe se quita solo, y dice qué es', () => {
    const { a: _a, ...rest } = sigurd.units[0]!.skills;
    const read = readTeam(withSkill(sigurd, 0, { a: 'no-existe' }), calc)!;
    expect(read.lost).toEqual(['la skill «no-existe» de Sigurd (A) ya no existe']);
    expect(read.units).toEqual([{ ...sigurd.units[0]!, skills: rest }, ...sigurd.units.slice(1)]);

    const weapon = leonie.units[0]!.skills.weapon!.split('#')[0]!;
    const refine = readTeam(withSkill(leonie, 0, { weapon: `${weapon}#nada` }), calc)!;
    expect(refine.lost).toEqual(['el refinado «nada» del arma de Leonie ya no existe']);
    expect(refine.units[0]!.skills.weapon).toBe(weapon);

    const units = [{ ...sigurd.units[0]!, unitId: 'nadie' }, ...sigurd.units.slice(1)];
    expect(readTeam({ units, supports: [{ heroes: [0, 1], rank: 'S' }, { heroes: [3, 2], rank: 'A' }] }, calc)).toEqual({
      units: [null, ...sigurd.units.slice(1)],
      supports: [{ heroes: [2, 3], rank: 'A' }],
      lost: ['el héroe «nadie» ya no existe y su puesto queda vacío'],
    });
  });

  it('una skill de otra ranura o de otra arma no entra', () => {
    const read = readTeam(withSkill(sigurd, 0, { b: 'death-blow-3' }), calc)!;
    expect(read.lost).toEqual(['Sigurd ya no puede llevar Death Blow 3 (B)']);
    expect(read.units[0]!.skills.b).toBeUndefined();
  });

  it('no se cree nada: datos cambiados a mano', () => {
    const base = sigurd.units[0]!;
    const { build, lost } = readBuild({ ...base, merges: 99, dragonflowers: -3, asset: 'hp', flaw: 'hp', vignettes: 'dos', noSupport: true, blessingBonus: { atk: 50 }, extra: 1 }, calc);
    expect(lost).toEqual(['Sigurd tenía merges, flores o stats que no valen, y se corrigieron']);
    expect(build).toMatchObject({ merges: 10, dragonflowers: 0, asset: null, flaw: null });
    for (const key of ['noSupport', 'blessingBonus', 'extra']) expect(build).not.toHaveProperty(key);
    for (const bad of [3, 'x', [], {}, { unitId: 4 }]) expect(readBuild(bad, calc)).toEqual({ build: null, lost: ['un puesto no se entiende y queda vacío'] });
    for (const bad of [null, 3, [], {}, { units: 3 }, { units: [] }, { units: [null, null] }]) expect(readTeam(bad, calc)).toBeNull();
    for (const skills of [null, 3, [], { a: 7, weapon: {}, nada: 'x' }]) expect(readBuild({ ...base, skills }, calc).build!.skills).toEqual({});
    expect(readTeam({ ...sigurd, supports: [{ heroes: [0, 9] }] }, calc)).toMatchObject({ supports: [], lost: ['las parejas de apoyo no se entienden'] });
  });

  it('lo leído siempre se puede usar, y leerlo otra vez no lo cambia', () => {
    for (const unit of game.units.filter((_, i) => i % 40 === 0)) {
      const picks = Object.fromEntries(PICK_SLOTS.map((slot) => [slot, skillOptions(slot, unit, calc).at(-1)?.id]).filter(([, id]) => id));
      const { build } = readBuild({ ...plainBuild(unit.id), merges: 40, resplendent: true, pairUp: { spd: 9, atk: 2 }, skills: picks }, calc);
      expect(() => resolveSide(sideFromBuild(build!), calc)).not.toThrow();
      expect(readBuild(build, calc)).toEqual({ build, lost: [] });
    }
  });

  it('"puede llevarla" es lo mismo que salir en la lista de skills', () => {
    const ids = [...new Set([...game.skills.map((s) => s.id), ...catalog.keys()])];
    for (const id of ['sigurd-legacy-of-justice', 'leonie-relentless-rays', 'ophelia-dramatic-heroine', 'edelgard-beyond-bounds']) {
      const unit = game.unitsById.get(id)!;
      for (const slot of PICK_SLOTS) {
        const listed = new Set(skillOptions(slot, unit, calc).map((o) => o.id));
        expect(ids.filter((s) => canEquip(slot, s, unit, calc) !== listed.has(s)), `${id} ${slot}`).toEqual([]);
      }
    }
  });
});

describe('mis equipos: la lista', () => {
  it('guarda varios, el último primero, y se leen iguales al volver', () => {
    const b = browser();
    expect(b.list()).toEqual({ items: [], unreadable: [] });
    b.add('Sigurd', sigurd);
    const { link } = b.add('  Leonie \n y  Edelgard ', leonie);
    b.add('A medias', { units: [sigurd.units[0]!, null, null, null, null] });
    expect(b.names()).toEqual(['A medias', 'Leonie y Edelgard', 'Sigurd']);
    expect(b.list().items[1]).toEqual({ ...link, name: 'Leonie y Edelgard', ...leonie, lost: [] });
    expect(b.raw().version).toBe(1);
  });

  it('no repite nombres: añade un número', () => {
    const b = browser();
    for (let i = 0; i < 3; i++) b.add('Sigurd', sigurd);
    expect(b.names()).toEqual(['Sigurd (3)', 'Sigurd (2)', 'Sigurd']);
    expect(teamShelf.freeName('sigurd (2)', b.names())).toBe('sigurd (4)');
    expect(teamShelf.freeName('   ', [])).toBe('Equipo sin nombre');
    const long = 'x'.repeat(60);
    expect(cleanName(long)).toHaveLength(MAX_NAME_LENGTH);
    expect(teamShelf.freeName(long, [cleanName(long)])).toBe(`${'x'.repeat(MAX_NAME_LENGTH - 4)} (2)`);
    expect(suggestedName(leonie, calc)).toBe('Equipo de Leonie');
    expect(suggestedName(EMPTY_TEAM, calc)).toBe('Equipo nuevo');
  });

  it('cambiar el nombre, duplicar, borrar y deshacer', () => {
    const b = browser();
    const { link } = b.add('Uno', sigurd);
    b.add('Dos', leonie);
    expect(done(teamShelf.change(b.storage, (e) => teamShelf.rename(e, link.id, 'Dos')))).toBe('Dos (2)');
    expect(done(teamShelf.change(b.storage, (e) => teamShelf.rename(e, link.id, 'uno')))).toBe('uno');
    expect(done(teamShelf.change(b.storage, (e) => teamShelf.rename(e, link.id, 'Uno')))).toBe('Uno');
    expect(done(teamShelf.change(b.storage, (e) => teamShelf.rename(e, link.id, '  ')))).toBe('Uno');
    expect(done(teamShelf.change(b.storage, (e) => teamShelf.duplicate(e, link.id)))).toBe('Uno (2)');
    expect(b.names()).toEqual(['Dos', 'Uno', 'Uno (2)']);
    const [, one, copy] = b.list().items;
    expect(copy).toMatchObject({ units: one!.units, rev: 1 });
    expect(copy!.id).not.toBe(one!.id);

    const before = b.raw();
    const removed = done(teamShelf.change(b.storage, (e) => teamShelf.remove(e, link.id)));
    expect(removed.name).toBe('Uno');
    expect(b.names()).toEqual(['Dos', 'Uno (2)']);
    expect(teamShelf.change(b.storage, (e) => teamShelf.remove(e, link.id))).toEqual({ ok: false, error: 'missing' });
    for (let i = 0; i < 2; i++) done(teamShelf.change(b.storage, (e) => teamShelf.restore(e, removed)));
    expect(b.raw()).toEqual(before);
  });
});

describe('mis equipos: no perder ninguno', () => {
  it('uno dañado no borra los demás, y sigue guardado tal cual', () => {
    const b = browser();
    b.add('Sigurd', sigurd);
    b.add('Leonie', leonie);
    const bad = [{ id: 'roto', name: 'Roto', units: 'nada' }, null, 7, { name: 'Sin id', ...sigurd }];
    b.data.set(teamShelf.key, JSON.stringify({ version: 1, teams: [bad[0], ...b.raw().teams, ...bad.slice(1)] }));
    expect(b.names()).toEqual(['Leonie', 'Sigurd']);
    expect(b.list().unreadable.map((u) => u.name)).toEqual(['Roto', 'Equipo sin nombre', 'Equipo sin nombre', 'Sin id']);

    b.add('Otro', gullveig);
    expect(b.raw().teams).toHaveLength(7);
    for (const entry of bad) expect(b.raw().teams).toContainEqual(entry);
    const { key } = b.list().unreadable[3]!;
    const removed = done(teamShelf.change(b.storage, (e) => teamShelf.remove(e, key)));
    expect([removed.name, b.raw().teams.length, b.list().items.length]).toEqual(['Sin id', 6, 3]);
  });

  it('una skill que ya no existe sigue guardada hasta que guardas encima', () => {
    const b = browser();
    const { link, name } = b.add('Sigurd', sigurd);
    const raw = b.raw();
    const units = withSkill(sigurd, 0, { a: 'no-existe' }).units;
    b.data.set(teamShelf.key, JSON.stringify({ ...raw, teams: [{ ...raw.teams[0], units, futuro: 1 }] }));
    done(teamShelf.change(b.storage, (e) => teamShelf.rename(e, link.id, 'Otro nombre')));
    done(teamShelf.change(b.storage, (e) => teamShelf.duplicate(e, link.id)));
    expect(b.list().items.map((t) => t.lost.length)).toEqual([1, 1]);
    expect(b.raw().teams[0]).toMatchObject({ name: 'Otro nombre', units, futuro: 1 });
    done(teamShelf.change(b.storage, (e) => teamShelf.saveChanges(e, { ...link, name }, sigurd, calc)));
    expect(b.list().items.map((t) => t.lost.length)).toEqual([0, 1]);
    expect(b.raw().teams[0]).toMatchObject({ rev: 2, units: sigurd.units, futuro: 1 });
  });

  it('si el navegador no puede guardar, lo dice y no cambia nada', () => {
    const b = browser();
    const { link, name } = b.add('Sigurd', sigurd);
    const before = b.data.get(teamShelf.key);
    b.state.full = true;
    const failed = { ok: false, error: 'not-saved' };
    expect(teamShelf.change(b.storage, (e) => teamShelf.add(e, 'Leonie', leonie, calc))).toEqual(failed);
    expect(teamShelf.change(b.storage, (e) => teamShelf.saveChanges(e, { ...link, name }, leonie, calc))).toEqual(failed);
    expect(teamShelf.change(b.storage, (e) => teamShelf.remove(e, link.id))).toEqual(failed);
    expect(b.data.get(teamShelf.key)).toBe(before);
  });

  it('una lista que no se entiende se aparta antes de empezar otra', () => {
    for (const text of ['{"version":1,"teams":[', 'null', '[]', '{"version":1}', '{"teams":[]}']) {
      const b = browser({ [teamShelf.key]: text });
      expect(teamShelf.open(text)).toEqual({ status: 'broken', text });
      b.state.full = true;
      expect(teamShelf.change(b.storage, (e) => teamShelf.add(e, 'Sigurd', sigurd, calc)).ok).toBe(false);
      expect(b.data.get(teamShelf.key)).toBe(text);
      b.state.full = false;
      b.add('Sigurd', sigurd);
      expect([b.names(), JSON.parse(b.data.get(teamShelf.brokenKey)!)]).toEqual([['Sigurd'], text]);
    }
  });

  it('no toca lo que guardó una versión posterior de la página', () => {
    const text = JSON.stringify({ version: 2, teams: { a: 1 } });
    const b = browser({ [teamShelf.key]: text });
    expect(teamShelf.change(b.storage, (e) => teamShelf.add(e, 'Sigurd', sigurd, calc))).toEqual({ ok: false, error: 'newer' });
    expect([...b.data]).toEqual([[teamShelf.key, text]]);
  });

  it('dos pestañas: cada una ve lo que guardó la otra y no lo pisa', () => {
    const b = browser();
    const { link, name } = b.add('Sigurd', sigurd);
    const mine = withSkill(sigurd, 0, { a: 'death-blow-3' });
    // La otra pestaña cargó el mismo equipo, le puso otro héroe y lo guardó.
    const other = { ...sigurd, units: [...sigurd.units.slice(0, 4), leonie.units[0]!] };
    expect(done(teamShelf.change(b.storage, (e) => teamShelf.saveChanges(e, { ...link, name }, other, calc)))).toMatchObject({ link: { id: link.id, rev: 2 }, aside: false });
    expect(done(teamShelf.change(b.storage, (e) => teamShelf.saveChanges(e, { ...link, name }, mine, calc)))).toMatchObject({ name: 'Sigurd (2)', link: { rev: 1 }, aside: true });
    const [aside, stored] = b.list().items;
    expect([aside!.units, stored!.units]).toEqual([mine.units, other.units]);
    // Si guardó justo lo mismo, no hace falta otra copia.
    expect(done(teamShelf.change(b.storage, (e) => teamShelf.saveChanges(e, { ...link, name }, other, calc))).aside).toBe(false);
    // Si lo borró, tampoco se pierde.
    done(teamShelf.change(b.storage, (e) => teamShelf.remove(e, link.id)));
    expect(done(teamShelf.change(b.storage, (e) => teamShelf.saveChanges(e, { ...link, name }, mine, calc)))).toMatchObject({ name: 'Sigurd', aside: true });
    expect(b.list().items).toHaveLength(2);
  });
});

describe('mis equipos: el que está puesto', () => {
  const put = (state: MapState, side: 'blue' | 'red', team: TeamChoice) => chooseTeam<Slot>(state, side, team, ctx);

  it('un equipo guardado se pone en cualquier lado y en cualquier mapa, con sus parejas', () => {
    const b = browser();
    b.add('Leonie', leonie);
    const [saved] = b.list().items;
    for (const side of TEAM_SIDES) {
      const state = put(emptyMapState(ctx), side, saved!);
      expect(teamOf(state, side)).toEqual(leonie);
      expect(parseMapState(JSON.stringify(state), ctx)).toEqual(state);
    }
  });

  it('sabe si está guardado, si tiene cambios o si el guardado ya es otro', () => {
    const b = browser();
    const { link, name } = b.add('Leonie', leonie);
    const status = (state: MapState, from = link) => linkStatus(from, teamOf(state, 'blue'), b.list().items, calc).status;
    const state = put(emptyMapState(ctx), 'blue', b.list().items[0]!);
    expect(status(state)).toBe('saved');
    const first = { side: 'blue', index: 0 } as const;
    const { build } = state.teams.blue[0]!;
    const changed = setBuild(state, first, { ...build!, merges: 3 }, ctx);
    expect(status(changed)).toBe('changed');
    expect(status(swapInMenu(state, 'blue', 0, 1))).toBe('changed');
    expect(status(setPair(state, first, null))).toBe('changed');
    expect(status(replaceUnit(state, first, null, ctx))).toBe('changed');
    // Deshacer el cambio a mano lo deja como estaba; el mapa y las reglas no son del equipo.
    expect(status({ ...setBuild(changed, first, build, ctx), noSupport: true, season: ['water'] })).toBe('saved');
    expect(status(swapInMenu(swapInMenu(state, 'blue', 0, 1), 'blue', 0, 1))).toBe('saved');

    const next = done(teamShelf.change(b.storage, (e) => teamShelf.saveChanges(e, { ...link, name }, teamOf(changed, 'blue'), calc)));
    expect([status(changed, next.link), status(state), status(changed)]).toEqual(['saved', 'outdated', 'saved']);
    done(teamShelf.change(b.storage, (e) => teamShelf.remove(e, link.id)));
    expect(status(state)).toBe('none');
    expect(linkStatus(null, leonie, b.list().items, calc)).toEqual({ status: 'none' });
  });

  it('las parejas dan igual en el orden en que se eligieron', () => {
    const pairs = [{ heroes: [0, 1], rank: 'S' }, { heroes: [2, 3], rank: 'A' }] as const;
    expect(sameTeam({ ...sigurd, supports: pairs }, { ...sigurd, supports: [{ heroes: [3, 2], rank: 'A' }, pairs[0]] }, calc)).toBe(true);
    expect(sameTeam({ ...sigurd, supports: pairs }, sigurd, calc)).toBe(false);
  });

  it('de qué equipo viene se guarda con el tablero, y se olvida al vaciarlo', () => {
    const links = { blue: { id: 'abc', rev: 3 }, red: null };
    const state = put(emptyMapState(ctx), 'blue', sigurd);
    const json = JSON.stringify({ ...state, links });
    expect(parseLinks(json)).toEqual(links);
    expect(parseMapState(json, ctx)).toEqual(state);
    expect(dropEmptyLinks(links, state)).toBe(links);
    expect(dropEmptyLinks(links, emptyMapState(ctx))).toEqual({ blue: null, red: null });
    for (const bad of [null, '{', '3', '{"links":3}', '{"links":{"blue":{"id":4,"rev":1},"red":{"id":"x"}}}']) expect(parseLinks(bad)).toEqual({ blue: null, red: null });
  });
});
