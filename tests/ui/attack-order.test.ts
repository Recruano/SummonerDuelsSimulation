import { afterAll, describe, expect, it } from 'vitest';
import { runBattle, type BattleUnit, type SkillData } from '../../src/engine';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { explain, SIDES, type OrderCell, type OrderRow, type Outcome } from '../../src/ui/calculator/explain';
import { setLang } from '../../src/ui/i18n';
import { anySides } from '../engine/any-side';
import { ALFONSE, OPHELIA, fighter } from '../engine/fixtures';
import { SWORD, combat } from '../engine/map-setup';

const { skills: catalog, descriptions } = await loadCatalog();
const data = await loadAllSkills(loadGameData(), new Map(catalog.map((s) => [s.id, s])), descriptions);
const side = anySides(data);
afterAll(() => setLang('es'));

const lookups = { statusName: (id: string) => data.statusesById.get(id)?.name ?? id, skillName: (id: string) => data.skillsById.get(id)?.name ?? id };
const outcomeOf = (a: BattleUnit, d: BattleUnit): Outcome => {
  const resolved = (x: BattleUnit) => ({ unit: x.unit, build: x.build, skills: x.skills, warnings: [] }) as unknown as Outcome['attacker'];
  return { ok: true, result: runBattle(a, d, { summonerDuels: true }), attacker: resolved(a), defender: resolved(d) };
};
const effect = (id: string, ...then: readonly object[]): SkillData => ({ ...combat(id, { then }), name: id });
const duel = (a: readonly SkillData[], d: readonly SkillData[], foe = ALFONSE) => explain(outcomeOf(fighter(ALFONSE, [SWORD, ...a]), fighter(foe, [foe === ALFONSE ? SWORD : 'missiletainn-tome', ...d])), lookups);
const plain = (text: string) => text.replace(/[\u2068\u2069]/g, '');
const cell = (rows: readonly OrderRow[], key: OrderRow['key'], who: 'attacker' | 'defender'): OrderCell | null | undefined => rows.find((r) => r.key === key)?.cells[who];
const why = (c: OrderCell | null | undefined) => c?.why.map((w) => plain(w.text) + (w.cancelledBy ? ` [${plain(w.cancelledBy)}]` : ''));
const TOUGH = { type: 'flat-damage-reduction', amount: 99 };

describe('orden de los ataques', () => {
  it('una ficha por ataque, en el orden en que pasan', () => {
    setLang('en');
    const five = [{ type: 'attacks-twice' }, { type: 'guarantee-follow-up' }, { type: 'potent-follow', percent: 40 }, TOUGH];
    const e = duel([effect('a', ...five)], [effect('d', ...five, { type: 'vantage' })]);
    expect(e.attackSteps().map((s) => `${s.side[0]} ${s.label} ${s.landed}/${s.hits}`)).toEqual([
      'd Counterattack 2/2', 'a Attack 2/2', 'd Follow-up 2/2', 'd Potent Follow 40% 1/1', 'a Follow-up 2/2', 'a Potent Follow 40% 1/1',
    ]);
    expect(e.cutShortBy()).toBeNull();
    expect(e.orderRows().map((r) => r.key)).toEqual(['counterattack', 'follow-up', 'potent', 'twice', 'vantage']);
  });

  it('si alguien cae antes, dice quién y qué no llega a pasar', () => {
    const e = duel([], [effect('d', { type: 'guarantee-follow-up' }, { type: 'stat-boost', stats: { atk: 99 } })]);
    expect(e.attackSteps().map((s) => s.landed)).toEqual([1, 1, 0]);
    expect(e.cutShortBy()).toBe('attacker');
  });

  it('el ataque doble dice qué decide: los efectos o la Spd', () => {
    setLang('en');
    const both = duel([effect('Yes', { type: 'guarantee-follow-up' })], [effect('Nope', { type: 'prevent-follow-up', target: 'foe' })]).orderRows();
    expect(why(cell(both, 'follow-up', 'attacker'))).toEqual(['Guaranteed by Yes', 'Prevented by Nope (Alfonse (defender))', '1 for and 1 against: Spd decides', 'Spd 25 vs. 25: ±0', 'Needs +5']);
    const sure = duel([effect('Yes', { type: 'guarantee-follow-up' })], []).orderRows();
    expect(cell(sure, 'follow-up', 'attacker')).toMatchObject({ value: 'Yes', tone: 'yes' });
    expect(why(cell(sure, 'follow-up', 'attacker'))).toEqual(['Guaranteed by Yes', 'Spd does not count (25 vs. 25)']);
  });

  it('quien no contraataca dice por qué, y su ataque doble no cuenta', () => {
    setLang('en');
    const rows = duel([], [], OPHELIA).orderRows();
    expect(cell(rows, 'counterattack', 'defender')).toMatchObject({ value: 'No', tone: 'no' });
    expect(why(cell(rows, 'counterattack', 'defender'))).toEqual(['Its range is 2 and it is attacked from another distance']);
    expect(cell(rows, 'follow-up', 'defender')).toMatchObject({ value: '—', tone: 'none' });
  });

  it('en 3000 combates de todo tipo, las fichas son lo que hizo el motor y cada respuesta tiene su motivo', () => {
    setLang('en');
    const wrong: string[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const [a, d] = [side(i), side(i * 13 + 5)];
      const o = outcomeOf(a, d);
      const e = explain(o, lookups);
      const { plan, strikes } = o.result.combat;
      const steps = e.attackSteps();
      const say = (m: string) => wrong.push(`${i}, ${a.unit.id} contra ${d.unit.id}: ${m}`);
      if (steps.reduce((n, s) => n + s.hits, 0) !== plan.strikes.length) say('faltan golpes previstos');
      if (steps.reduce((n, s) => n + s.landed, 0) !== strikes.length) say('no son los golpes que hubo');
      if (steps.flatMap((s) => Array<string>(s.landed).fill(s.side)).join() !== strikes.map((s) => s.side).join()) say('otro orden');
      if ((e.cutShortBy() === null) !== (strikes.length === plan.strikes.length)) say('no dice quién cayó');
      for (const row of e.orderRows()) {
        for (const who of SIDES) {
          const c = row.cells[who];
          if (!c) continue;
          seen.add(row.key);
          if (c.why.length === 0 && !(row.key === 'counterattack' && c.tone === 'yes')) say(`${row.key} sin motivo`);
        }
      }
    }
    expect(wrong.slice(0, 10)).toEqual([]);
    expect([...seen].sort()).toEqual(['counterattack', 'desperation', 'follow-up', 'potent', 'twice', 'vantage']);
  });
});
