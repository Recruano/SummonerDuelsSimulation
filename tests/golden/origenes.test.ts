/**
 * El registro de orígenes (src/engine/trace.ts) cuenta todo lo que pasa en el combate: lo
 * que se enseña, sumado, da exactamente lo que calcula el motor, y cada cosa dice de quién es.
 * Se comprueba con las batallas reales y con miles
 * de skills repartidas entre todas las unidades del juego.
 */
import { describe, expect, it } from 'vitest';
import { applyPercentReductions, COMBAT_STAT_KEYS, runBattle, type BattleResult, type EffectOrigin } from '../../src/engine';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { anySides } from '../engine/any-side';
import casesJson from './casos.json';
import { caseRules, prepareCase, validateCases } from './cases';

const { skills: catalog, descriptions } = await loadCatalog();
const data = await loadAllSkills(loadGameData(), new Map(catalog.map((s) => [s.id, s])), descriptions);

const sum = (list: readonly { readonly amount: number }[]) => list.reduce((n, x) => n + x.amount, 0);
const RULES = ['range-1', 'ally-support'];

/** Lo que no cuadra entre el registro y el resultado. */
function mismatches(r: BattleResult): string[] {
  const out: string[] = [];
  const same = (what: string, shown: number | null, real: number | null) => {
    if (shown !== real) out.push(`${what}: se enseña ${shown} y es ${real}`);
  };
  const known = (what: string, from: EffectOrigin | undefined) => {
    if (!from) return out.push(`${what}: no dice de quién es`);
    const id = from.id.split('#')[0]!;
    if (!data.skillsById.has(id) && !data.statusesById.has(from.id) && !(from.kind === 'rule' && RULES.includes(from.id))) out.push(`${what}: ${from.id} no existe`);
  };
  for (const side of ['attacker', 'defender'] as const) {
    const x = r[side];
    for (const k of COMBAT_STAT_KEYS) {
      const p = x.beforeCombat;
      const parts = [p.transformed, p.greatTalent, p.bonuses, p.penalties, p.limited].reduce((n, v) => n + (v[k] ?? 0), x.visibleStats[k]);
      same(`${side} ${k} antes`, parts, x.statsBeforeCombat[k]);
      same(`${side} ${k} en combate`, sum(x.statChanges.filter((c) => c.stat === k)), x.combatChanges[k]);
    }
    for (const c of x.statChanges) known(`${side} ${c.stat} ${c.why ?? ''}`, c.from);
    for (const f of x.skills.facts) known(`${side} ${f.type}`, f.from);
    for (const a of x.afterCombat) known(`${side} después: ${a.type}`, a.from);
    const total = (type: string) => sum(x.afterCombat.filter((a) => a.type === type).map((a) => ({ amount: a.amount ?? 0 })));
    if (x.hpAfterCombat > 0 && x.skills.facts.every((f) => f.type !== 'healing-prevented' && f.type !== 'no-damage-after-combat')) {
      const hp = x.hpAfterCombat + total('heal') - total('damage');
      same(`${side} HP final`, total('heal') === total('damage') ? x.hpAfterCombat : Math.min(x.maxHp, Math.max(1, hp)), x.hpFinal);
    }
    const count = r.combat.strikes.at(-1)?.counts[side];
    if (count) same(`${side} contador al terminar`, count.end, r.combat[side].specialCount);
  }
  if (r.area) {
    const { base, boosts, percents, percentReduced, flats, flatReduced } = r.area;
    const boosted = base + Math.floor(sum(boosts) / 100);
    same('área %', boosted - applyPercentReductions(boosted, percents.map((p) => p.percent)), percentReduced);
    same('área', r.area.outOfArea ? 0 : boosted - percentReduced - flatReduced, r.aoeDamage);
    for (const x of [...boosts, ...percents, ...flats]) known('área', x.from);
  }
  r.combat.strikes.forEach((s, i) => {
    const { parts: p, detail: d } = s;
    const at = `golpe ${i + 1}`;
    same(`${at}, Atk − Def`, p.attack - p.mitigation, d.difference);
    same(`${at}, Special`, Math.max(0, Math.floor(sum(p.special) / 100 - p.specialWeakened)), d.special);
    same(`${at}, extra`, Math.floor(sum(p.extra) / 100), d.extra);
    const start = Math.max(0, d.difference + d.special) + d.extra;
    same(`${at}, antes de reducir`, start - p.staffReduced + d.raised, d.beforeReductions);
    same(`${at}, reducción %`, d.beforeReductions - applyPercentReductions(d.beforeReductions, p.percents.map((x) => x.applied)), d.percentReduced);
    const flats = Math.min(d.beforeReductions - d.percentReduced, Math.floor(sum(p.flats) / 100));
    if (!p.cap) same(`${at}, reducción fija`, flats, d.flatReduced);
    if (!p.nullified) same(`${at}, total`, d.beforeReductions - d.percentReduced - d.flatReduced + d.scaled + d.potent + d.floored, s.damage);
    for (const x of [...p.extra, ...p.percents.filter((y) => !y.special), ...p.weakenedBy, ...p.cancelled, ...p.flats, ...p.scales, ...(p.cap ? [p.cap] : [])]) known(at, x.from);
    for (const x of p.heals.filter((y) => !y.special)) known(`${at}, cura`, x.from);
    if (sum(p.heals) - p.healPrevented < s.heal) out.push(`${at}: cura ${s.heal} y se explican ${sum(p.heals)}`);
    for (const side of ['attacker', 'defender'] as const) {
      const c = s.counts[side];
      if (!c) continue;
      const max = r[side].specialMaxCooldown!;
      const clamp = (n: number) => Math.min(max, Math.max(0, n));
      same(`${at}, contador antes de ${side}`, clamp(c.start + sum(c.changes)), s.countsBefore[side]);
      const hit = c.triggered ? max : s.countsBefore[side]! - c.charge;
      same(`${at}, contador de ${side}`, clamp(hit + sum(c.after)), c.end);
      const next = r.combat.strikes[i + 1]?.counts[side];
      if (next) same(`${at}, contador que sigue de ${side}`, next.start, c.end);
      for (const x of [...c.changes, ...c.after]) known(`${at}, contador`, x.from);
    }
  });
  return out;
}

describe('registro de orígenes', () => {
  const lookup = {
    unit: (id: string) => data.unitsById.get(id),
    skill: (id: string) => data.skillsById.get(id) ?? data.skillsById.get(id.split('#')[0]!),
    inCatalog: () => true,
    status: (id: string) => data.statusesById.get(id),
  };

  it('cuadra en las batallas reales', () => {
    const wrong = validateCases(casesJson).cases.flatMap((c) => {
      const p = prepareCase(c, lookup);
      return p.ready ? mismatches(runBattle(p.attacker, p.defender, caseRules(c))).map((m) => `${c.id}: ${m}`) : [`${c.id}: no está listo`];
    });
    expect(wrong).toEqual([]);
  });

  it('cuadra en 3000 combates con skills, estados y Great Talent de todo tipo', () => {
    const side = anySides(data);
    const wrong = Array.from({ length: 3000 }, (_, i) => i).flatMap((i) => {
      const [a, d] = [side(i), side(i * 13 + 5)];
      return mismatches(runBattle(a, d, { summonerDuels: true, turn: 1 + (i % 5) })).map((m) => `${i}, ${a.unit.id} contra ${d.unit.id}: ${m}`);
    });
    expect(wrong.slice(0, 20)).toEqual([]);
  });
});
