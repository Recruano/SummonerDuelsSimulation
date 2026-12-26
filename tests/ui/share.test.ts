import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { loadMaps } from '../../src/data/maps';
import { PICK_SLOTS, skillOptions, type CalcContext } from '../../src/ui/calculator/model';
import { EMPTY_TEAM, plainBuild, type MapContext, type Slot, type TeamChoice } from '../../src/ui/map/model';
import { readTeam, sameTeam } from '../../src/ui/teams/readTeam';
import { teamShelf } from '../../src/ui/teams/savedTeams';
import { MAX_NAME_LENGTH } from '../../src/ui/teams/shelf';
import { MAX_CODE_LENGTH, MAX_JSON_BYTES, codeInHash, codeInText, hashOf, readCode, writeCode, type NamedTeam, type Received, type ReceivedDuel, type ReceivedTeam, type Share } from '../../src/ui/teams/share';
import links from './enlaces-v1.json';
import newer from './enlaces-v2.json';
import { exampleTeams } from './examples';

const { skills, descriptions } = await loadCatalog();
const catalog = new Map(skills.map((s) => [s.id, s]));
const game = await loadAllSkills(loadGameData(), catalog, descriptions);
const calc: CalcContext = { game, catalog, descriptions };
const maps = loadMaps();
const ctx: MapContext = { maps, unitsById: game.unitsById };
const examples = exampleTeams(ctx);
const example = (id: string): NamedTeam => {
  const { name, units, supports = [] } = examples.find((t) => t.id === id)!;
  return { name, units, supports };
};
const [sigurd, leonie, gullveig] = [example('sigurd'), example('leonie'), example('gullveig')];
const duel: Share = { kind: 'duel', mapId: 'underwater', season: ['fire', 'wind'], noSupport: false, teams: { blue: sigurd, red: gullveig } };

const read = (code: string) => readCode(code, calc, maps);
async function received(code: string): Promise<Received> {
  const result = await read(code);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}
async function team(code: string): Promise<ReceivedTeam> {
  const value = await received(code);
  if (value.kind !== 'team') throw new Error('Es un duelo');
  return value.team;
}

/** Un código hecho a mano, con la suma de comprobación bien puesta. */
const forge = (wire: unknown, version = 1): string => `${version}.${deflateSync(typeof wire === 'string' ? wire : JSON.stringify(wire)).toString('base64url')}`;
const NOBODY = [0, 0, 0, 0, 0];

describe('compartir: ida y vuelta', () => {
  it('los equipos de ejemplo llegan iguales, con su nombre', async () => {
    for (const sent of [sigurd, leonie, gullveig]) {
      const code = await writeCode({ kind: 'team', team: sent });
      expect(await team(code)).toEqual({ ...sent, lost: [] });
      expect(code).toMatch(/^1\.[\w-]*[A-Za-z0-9]$/);
      expect(code.length).toBeLessThan(800);
    }
  });

  it('un duelo lleva los dos equipos, el mapa, la temporada y las reglas', async () => {
    const code = await writeCode({ ...duel, season: ['earth'], noSupport: true });
    expect(await received(code)).toEqual({ ...duel, season: ['earth'], noSupport: true, teams: { blue: { ...sigurd, lost: [] }, red: { ...gullveig, lost: [] } }, lost: [] });
    expect(code.length).toBeLessThan(1_300);
  });

  it('uno sin completar llega sin completar, y sin nombre se le pone uno', async () => {
    const units: Slot[] = [null, leonie.units[0]!, null, null, null];
    expect(await team(await writeCode({ kind: 'team', team: { name: '', units } }))).toEqual({ name: 'Equipo de Leonie', units, supports: [], lost: [] });
  });

  it('cualquier héroe con sus skills llega igual', async () => {
    const heroes = game.units.filter((_, i) => i % 29 === 0);
    for (let i = 0; i + 5 <= heroes.length; i += 5) {
      const units = heroes.slice(i, i + 5).map((unit, j) => ({
        ...plainBuild(unit.id),
        merges: j * 2,
        skills: Object.fromEntries(PICK_SLOTS.flatMap((slot) => skillOptions(slot, unit, calc).slice(-1 - j, -j || undefined).map((o) => [slot, o.id]))),
      }));
      const { name: _name, ...arrived } = await team(await writeCode({ kind: 'team', team: { name: 'x', units } }));
      expect(arrived).toEqual({ units, supports: [], lost: [] });
    }
  });

  it('el más largo posible cabe de sobra en los límites', async () => {
    const longest = (ids: readonly string[]) => [...ids].sort((a, b) => b.length - a.length);
    const heroes = longest(game.units.map((u) => u.id));
    const bySlot = PICK_SLOTS.map((slot) => [slot, longest([...game.skills.filter((s) => s.slot === slot), ...skills.filter((s) => s.category === slot)].map((s) => s.id))] as const);
    const full = (from: number): NamedTeam => ({
      name: '🏹'.repeat(MAX_NAME_LENGTH),
      units: [0, 1, 2, 3, 4].map((i) => ({
        ...plainBuild(heroes[from + i]!), merges: 10, dragonflowers: 45, summonerSupport: 'S+', asset: 'atk', flaw: 'res', ascended: 'spd', resplendent: true, vignettes: 2, aidesEssence: true, engageMerges: 10, chosenMerges: 10, blessing: 'water', pairUp: { atk: 4, spd: 3, def: 2, res: 1 },
        skills: Object.fromEntries(bySlot.map(([slot, ids]) => [slot, ids[from + i] ?? ids[0]!])),
      })),
      supports: [{ heroes: [0, 1], rank: 'S+', bouquet: ['atk', 'spd'] }, { heroes: [2, 3], rank: 'S+', bouquet: ['def', 'res'] }],
    });
    const code = await writeCode({ kind: 'duel', mapId: 'x'.repeat(40), season: ['fire', 'water', 'earth', 'wind'], noSupport: true, teams: { blue: full(0), red: full(5) } });
    expect(code.length * 3).toBeLessThan(MAX_CODE_LENGTH);
    expect((await read(code)).ok).toBe(true);
  });
});

/** Estos enlaces ya pueden estar mandados: si algo de aquí deja de pasar, está mal el código, no la prueba. */
describe('compartir: los enlaces de la versión 1 se siguen abriendo', () => {
  const fixed = links as unknown as Readonly<Record<'leonie' | 'todo' | 'duelo', { readonly code: string; readonly share: Share }>>;

  it('un equipo entero y otro con todos los datos que puede llevar una build', async () => {
    for (const { code, share } of [fixed.leonie, fixed.todo]) expect({ kind: 'team', team: await team(code) }).toEqual({ ...share, team: { ...(share as { team: NamedTeam }).team, lost: [] } });
  });

  it('un duelo', async () => {
    const { code, share } = fixed.duelo;
    const { blue, red } = (share as Extract<Share, { kind: 'duel' }>).teams;
    expect(await received(code)).toEqual({ ...share, teams: { blue: { ...blue, lost: [] }, red: { ...red, name: 'Equipo de Gullveig', lost: [] } }, lost: [] });
  });
});

describe('compartir: la versión 2 (merges del Chosen Hero y bendición de un mítico)', () => {
  const one = { ...plainBuild('sigurd-legacy-of-justice'), chosenMerges: 7 };
  const mythic = { ...plainBuild('alfador-celestial-king'), blessing: 'fire' as const };
  const content: NamedTeam = { name: 'x', units: [one, mythic, null, null, null], supports: [] };

  it('solo se usa si hace falta; un equipo, un héroe y un duelo llegan enteros', async () => {
    const code = await writeCode({ kind: 'team', team: content });
    expect(code).toMatch(/^2\./);
    expect(await team(code)).toEqual({ ...content, lost: [] });
    for (const build of [one, mythic]) expect(await received(await writeCode({ kind: 'hero', hero: { name: 'x', build } }))).toMatchObject({ kind: 'hero', hero: { build } });
    const inRed = await writeCode({ ...duel, teams: { blue: sigurd, red: content } });
    expect(inRed).toMatch(/^2\./);
    expect((await received(inRed) as ReceivedDuel).teams.red.units).toEqual(content.units);
    expect(await writeCode(duel)).toMatch(/^1\./);
  });

  it('la versión 1 sigue sin leerlos, y lo que no vale se quita', async () => {
    const id = mythic.unitId;
    const slot = [id, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7, 'fire'];
    expect((await team(forge(['t', 'x', [slot, 0, 0, 0, 0], []]))).units[0]).toEqual(plainBuild(id));
    expect((await team(forge(['t', 'x', [slot, 0, 0, 0, 0], []], 2))).units[0]).toEqual({ ...mythic, chosenMerges: 7 });
    for (const bad of [[id, 99, 'fire'], [id, 3, 'light'], [one.unitId, 3, 'fire'], [id, 'x', {}]]) {
      const arrived = await team(forge(['t', 'x', [[bad[0], 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, bad[1], bad[2]], 0, 0, 0, 0], []], 2));
      expect(arrived.lost, JSON.stringify(bad)).toHaveLength(1);
      expect(readTeam(arrived, calc)).toMatchObject({ units: arrived.units, lost: [] });
    }
  });

  it('este enlace ya puede estar mandado', async () => {
    const { code, share } = newer as unknown as { readonly code: string; readonly share: { readonly team: NamedTeam } };
    expect(await team(code)).toEqual({ ...share.team, lost: [] });
  });
});

describe('compartir: el enlace y lo que se pega', () => {
  it('encuentra el código en un enlace, en un mensaje o suelto', async () => {
    const code = await writeCode({ kind: 'team', team: sigurd });
    const link = `http://localhost:5173/${hashOf(code)}`;
    expect(codeInHash(hashOf(code))).toBe(code);
    for (const hash of ['', '#', '#mapa', '#calculadora', '#compartir', `#${code}`]) expect(codeInHash(hash)).toBeNull();
    expect(codeInHash('#compartir=')).toBe('');
    const halves = `${code.slice(0, 80)}\r\n  ${code.slice(80)}`;
    for (const text of [link, `  ${link}\n`, `Mira mi equipo: ${link} ¿qué te parece?`, code, `\n${code} `, halves]) expect(codeInText(text)).toBe(code);
  });
});

describe('compartir: lo que no se puede leer', () => {
  it('cortado por cualquier sitio', async () => {
    const code = await writeCode({ kind: 'team', team: sigurd });
    for (let length = 0; length < code.length; length += 7) expect(await read(code.slice(0, length)), String(length)).toEqual({ ok: false, error: 'unreadable' });
    expect(await read(code.slice(0, -1))).toEqual({ ok: false, error: 'unreadable' });
  });

  it('con una letra cambiada o con algo de más', async () => {
    const code = await writeCode({ kind: 'team', team: leonie });
    for (let i = 2; i < code.length; i += 5) {
      const changed = `${code.slice(0, i)}${code[i] === 'A' ? 'B' : 'A'}${code.slice(i + 1)}`;
      const result = await read(changed);
      // El último carácter puede llevar bits que no cuentan: entonces el equipo tiene que ser el mismo.
      if (result.ok) expect(result.value).toEqual({ kind: 'team', team: { ...leonie, lost: [] } });
      else expect(result.error).toBe('unreadable');
    }
    for (const extra of ['AAAA', '.', '!', '%20']) expect((await read(code + extra)).ok).toBe(false);
  });

  it('inventado', async () => {
    const wires = [null, 3, 'hola', '[', {}, [], [3], ['t'], ['t', 'x'], ['t', 'x', [], []], ['t', 'x', [0, 0], []], ['t', 7, NOBODY, []], ['t', 'x', 'nada', []], ['t', 'x', NOBODY], ['d'], ['d', 'underwater', ['fire'], 0], ['d', 'underwater', 'fire', 0, ['a', NOBODY, []], ['b', NOBODY, []]], ['d', 4, [], 0, ['a', NOBODY, []], ['b', NOBODY, []]]];
    for (const wire of wires) expect(await read(forge(wire)), JSON.stringify(wire)).toEqual({ ok: false, error: 'unreadable' });
    for (const code of ['', '1', '1.', '1.hola', '0.abc', '2.abc', 'x.abc', '.', '-1.abc', '1.<script>', `1.${Buffer.from('["t"]').toString('base64url')}`]) expect(await read(code), code).toEqual({ ok: false, error: 'unreadable' });
  });

  it('de una versión posterior: lo dice, en lugar de darlo por roto', async () => {
    for (const code of ['3.abc', '12.', `3.${'x'.repeat(MAX_CODE_LENGTH)}`, forge(['z', 'algo que aún no existe'])]) expect(await read(code), code.slice(0, 20)).toEqual({ ok: false, error: 'newer' });
  });

  it('demasiado grande, también si solo lo es al descomprimirlo', async () => {
    const long = JSON.stringify(['t', 'x', [[sigurd.units[0]!.unitId], 0, 0, 0, 0], []]);
    expect((await read(forge(long + ' '.repeat(MAX_JSON_BYTES - long.length)))).ok).toBe(true);
    expect(await read(forge(long + ' '.repeat(MAX_JSON_BYTES - long.length + 1)))).toEqual({ ok: false, error: 'unreadable' });
    // 7 MB en menos de 10.000 caracteres.
    const bomb = forge(long + ' '.repeat(7_000_000));
    expect(bomb.length).toBeLessThan(MAX_CODE_LENGTH);
    expect(await read(bomb)).toEqual({ ok: false, error: 'unreadable' });
    expect(await read(`1.${'A'.repeat(MAX_CODE_LENGTH)}`)).toEqual({ ok: false, error: 'unreadable' });
  });

  it('sin ningún héroe que exista', async () => {
    expect(await read(forge(['t', 'x', [['nadie'], 0, 0, 0, 0], []]))).toEqual({ ok: false, error: 'no-heroes' });
    expect(await read(forge(['d', 'underwater', [], 0, ['a', NOBODY, []], ['b', NOBODY, []]]))).toEqual({ ok: false, error: 'no-heroes' });
  });
});

describe('compartir: no se cree nada de lo que llega', () => {
  const id = sigurd.units[0]!.unitId;

  it('lo que ya no vale se quita, y dice qué', async () => {
    const arrived = await team(forge(['t', 'x', [[id, ['no-existe', 0, 0, 0, 0, 'death-blow-3'], 99], ['nadie'], 0, 0, 0], [[0, 1, 'S'], [2, 7, 'Z']]]));
    expect(arrived.units).toEqual([{ ...plainBuild(id), merges: 10 }, null, null, null, null]);
    expect(arrived.supports).toEqual([]);
    expect(arrived.lost).toEqual([
      'la skill «no-existe» de Sigurd (Arma) ya no existe',
      'Sigurd ya no puede llevar Death Blow 3 (B)',
      'Sigurd tenía merges, flores o stats que no valen, y se corrigieron',
      'el héroe «nadie» ya no existe y su puesto queda vacío',
      'las parejas de apoyo no se entienden',
    ]);
  });

  it('formas raras en cualquier dato: nunca falla y siempre da un equipo que se puede usar', async () => {
    const odd: unknown[] = [null, true, -1, 1.5, 1e99, '', 'x', [], ['a', 'b', 'c'], {}, { toString: 1, valueOf: 1 }, { atk: { toString: 1 } }, [[[]]], JSON.parse('{"__proto__":1,"constructor":1}')];
    const wires = odd.flatMap((v) => [
      ...Array.from({ length: 13 }, (_, i) => [id, ...Array.from({ length: 12 }, () => 0)].map((x, at) => (at === i ? v : x))).map((unit) => ['t', 'x', [unit, 0, 0, 0, [id]], []]),
      ['t', 'x', [v, 0, 0, 0, [id]], []],
      ['t', 'x', [[id, [v, v, v, v, v, v, v, v, v, v]], 0, 0, 0, [id]], []],
      ['t', 'x', [[id], 0, 0, 0, [id]], [v]],
      ['t', 'x', [[id], 0, 0, 0, [id]], [[0, 4, v, v]]],
    ]);
    for (const wire of wires) {
      const { name: _name, lost: _lost, ...content } = await team(forge(wire));
      expect(readTeam(content, calc), JSON.stringify(wire)).toEqual({ ...content, lost: [] });
      expect(content.units[4]).toEqual(plainBuild(id));
    }
  });

  it('el nombre queda en una línea, con un largo máximo y sin dar la vuelta al texto', async () => {
    const units = [[id], 0, 0, 0, 0];
    expect((await team(forge(['t', '  Uno\n\tdos \u202EserT\u2069 ', units, []]))).name).toBe('Uno dos serT');
    expect((await team(forge(['t', 'x'.repeat(5_000), units, []]))).name).toHaveLength(MAX_NAME_LENGTH);
    expect((await team(forge(['t', ' \n ', units, []]))).name).toBe('Equipo de Sigurd');
    expect((await team(forge(['t', '<img src=x onerror=alert(1)>', units, []]))).name).toBe('<img src=x onerror=alert(1)>');
  });

  it('un duelo con un mapa o una temporada que no existen', async () => {
    const one = ['a', [[id], 0, 0, 0, 0], []];
    const arrived = (await received(forge(['d', 'atlantis', ['fire', 'light', 3], 'sí', one, ['b', NOBODY, []]]))) as ReceivedDuel;
    expect(arrived).toMatchObject({ mapId: null, season: ['fire'], noSupport: false, lost: ['el mapa «atlantis» ya no existe, y se queda el que tienes puesto', 'parte de la temporada no se entiende'] });
    expect(arrived.teams.red).toMatchObject(EMPTY_TEAM);
  });
});

describe('copia de seguridad', () => {
  const save = (teams: readonly NamedTeam[]) => teams.reduceRight<readonly unknown[]>((entries, t) => teamShelf.add(entries, t.name, t, calc).entries, []);
  const names = (entries: readonly unknown[]) => teamShelf.list(entries, calc).items.map((t) => t.name);
  /** Lo que se descarga es el texto guardado, y se lee como lo guardado. */
  const file = (entries: readonly unknown[]) => {
    const shelf = teamShelf.open(JSON.stringify({ version: 1, teams: entries }));
    if (shelf.status !== 'ready') throw new Error(shelf.status);
    return shelf.entries;
  };
  const other = (t: TeamChoice): TeamChoice => ({ ...t, units: [...t.units.slice(0, 4), null] });

  it('sin nada guardado, vuelven todos, iguales y en su orden', () => {
    const saved = save([sigurd, leonie, gullveig, { ...sigurd, name: 'Copia de Sigurd' }]);
    const { entries, value } = teamShelf.merge([], file(saved), calc);
    expect(value).toEqual({ added: 4, known: 0, unreadable: 0, lost: [] });
    const content = (list: readonly unknown[]) => teamShelf.list(list, calc).items.map(({ name, units, supports }) => ({ name, units, supports }));
    expect(content(entries)).toEqual(content(saved));
    expect(new Set(teamShelf.list(entries, calc).items.map((t) => t.id)).size).toBe(4);
  });

  it('no toca los que hay: añade los que faltan, y cargarla dos veces no repite ninguno', () => {
    const backup = file(save([sigurd, leonie, gullveig]));
    // Después de la copia se borró uno, se cambió otro y se cambió de nombre el tercero.
    const now = [...save([{ ...sigurd, ...other(sigurd) }, { ...leonie, name: 'Otro nombre' }]), { id: 'roto', name: 'Roto', units: 3 }];
    const { entries, value } = teamShelf.merge(now, backup, calc);
    expect(value).toMatchObject({ added: 2, known: 1, unreadable: 0 });
    expect(entries.slice(2)).toEqual(now);
    expect(names(entries)).toEqual([`${sigurd.name} (2)`, gullveig.name, sigurd.name, 'Otro nombre']);
    expect(sameTeam(teamShelf.list(entries, calc).items[0]!, sigurd, calc)).toBe(true);
    const again = teamShelf.merge(entries, backup, calc);
    expect(again.value).toMatchObject({ added: 0, known: 3 });
    expect(again.entries).toEqual(entries);
  });

  it('un equipo que no se entiende se queda fuera, y lo que ya no existe se quita y se dice', () => {
    const units = [{ ...sigurd.units[0]!, skills: { a: 'no-existe' } }, null, null, null, null];
    const { entries, value } = teamShelf.merge([], [null, 3, { units: [] }, { name: 'Vacío', ...EMPTY_TEAM }, { id: 7, name: 'Bueno\n', units, secreto: 1 }], calc);
    expect(value).toEqual({ added: 1, known: 0, unreadable: 4, lost: ['Bueno: la skill «no-existe» de Sigurd (A) ya no existe'] });
    expect(Object.keys(entries[0] as object).sort()).toEqual(['id', 'name', 'rev', 'supports', 'units']);
    expect(teamShelf.list(entries, calc).items[0]).toMatchObject({ name: 'Bueno', rev: 1, lost: [] });
  });

  it('miles de equipos con el mismo nombre no la dejan colgada', () => {
    const many = Array.from({ length: 6_000 }, (_, i) => ({ name: 'Igual', units: [{ ...plainBuild(game.units[i % 500]!.id), merges: i % 11 }, null, null, null, null] }));
    const start = performance.now();
    const { entries, value } = teamShelf.merge([], many, calc);
    expect(value.added).toBe(6_000);
    expect(new Set(names(entries)).size).toBe(6_000);
    // Tarda unas décimas; cuando cada nombre volvía a empezar por el 2, más de un minuto.
    expect(performance.now() - start).toBeLessThan(15_000);
  });

  it('reconoce un equipo que ya tienes, se llame como se llame', () => {
    const saved = save([sigurd, leonie]);
    const [first] = teamShelf.list(saved, calc).items;
    const arrived = readTeam({ units: sigurd.units, supports: sigurd.supports }, calc)!;
    expect(teamShelf.findSame(teamShelf.list(saved, calc).items, arrived)).toEqual(first);
    const without = teamShelf.remove(saved, first!.id)!.entries;
    expect(teamShelf.findSame(teamShelf.list(without, calc).items, arrived)).toBeUndefined();
  });
});
