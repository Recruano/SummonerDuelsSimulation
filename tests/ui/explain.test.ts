/**
 * El detalle del combate (explain.ts): cada cuenta que se enseña suma justo su total, y todo
 * tiene nombre. Se comprueba con las batallas reales y con miles
 * de skills repartidas entre todas las unidades del juego.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { runBattle, type BattleUnit } from '../../src/engine';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { explain, nameParts, otherSide, SIDES, type Outcome, type Row } from '../../src/ui/calculator/explain';
import { setLang } from '../../src/ui/i18n';
import casesJson from '../golden/casos.json';
import { anySides } from '../engine/any-side';
import { caseRules, prepareCase, validateCases } from '../golden/cases';

const { skills: catalog, descriptions } = await loadCatalog();
const data = await loadAllSkills(loadGameData(), new Map(catalog.map((s) => [s.id, s])), descriptions);
const side = anySides(data);
afterAll(() => setLang('es'));

const lookups = { statusName: (id: string) => data.statusesById.get(id)?.name ?? id, skillName: (id: string) => data.skillsById.get(id)?.name ?? id };
const outcomeOf = (a: BattleUnit, d: BattleUnit, rules: Parameters<typeof runBattle>[2]): Outcome => {
  const resolved = (x: BattleUnit) => ({ unit: x.unit, build: x.build, skills: x.skills, warnings: [] }) as unknown as Outcome['attacker'];
  return { ok: true, result: runBattle(a, d, rules), attacker: resolved(a), defender: resolved(d) };
};

const number = (text: string) => (text === '' || text === '—' || text === '±0' ? 0 : Number(text.replace('−', '-').replace('+', '')));
/** Suma las líneas y mira que cada subtotal y el total sean lo que va sumando. */
function badSum(rows: readonly Row[]): string | null {
  let sum = 0;
  for (const row of rows) {
    const n = number(row.value);
    if (Number.isNaN(n)) return `"${row.value}" no es un número`;
    if (row.kind !== 'total' && row.kind !== 'subtotal') sum = Math.round((sum + n) * 100) / 100;
    else if (sum !== n) return `${row.label}: pone ${n} y las líneas suman ${sum} [${rows.map((x) => `${x.label} ${x.value}`).join(' | ')}]`;
  }
  return null;
}

function problems(o: Outcome): string[] {
  const e = explain(o, lookups);
  const out: string[] = [];
  const hits = e.hits();
  hits.forEach((h, i) => {
    // Un golpe anulado enseña la cuenta y luego 0.
    const s = o.result.combat.strikes[i]!;
    const bad = s.parts.nullified ? null : badSum(h.rows);
    if (bad) out.push(`golpe ${i + 1}: ${bad}`);
    const [before, after] = h.changes[0]!.value.split(' → ').map(Number);
    if (after !== 0 && !s.miracle && !s.survived && before! - s.damage !== after) out.push(`golpe ${i + 1}: ${before} HP − ${s.damage} no es ${after}`);
  });
  if (o.result.area && !o.result.area.outOfArea) {
    const bad = badSum(e.areaRows());
    if (bad) out.push(`área: ${bad}`);
  }
  for (const side of SIDES) {
    const rows = e.statsOf(side);
    for (let k = 0; k < 4; k++) {
      const bad = badSum(rows.slice(0, -1).map((x) => ({ label: x.label, value: x.values[k]!, ...(x.kind && { kind: x.kind }) })));
      if (bad) out.push(`stats de ${side}: ${bad}`);
    }
  }
  for (const row of [...hits.flatMap((h) => h.rows), ...e.areaRows()]) {
    if (row.by !== undefined && !nameParts(row.by).some((p) => p.name)) out.push(`${row.label}: "${row.by}" no destaca ningún nombre`);
  }
  const facts = SIDES.flatMap((side) => [e.specialOf, e.beginsOf, e.afterOf, e.activeOf].flatMap((of) => of(side)));
  const texts = [
    ...hits.flatMap((h) => [h.title, ...h.tags, ...h.rows.flatMap((x) => [x.label, x.by ?? '-']), ...h.changes.flatMap((c) => [c.label, c.value, ...c.why])]),
    ...facts.flatMap((f) => [f.label, ...f.why]),
    ...e.attackSteps().map((s) => s.label),
    ...e.orderRows().flatMap((r) => [r.label, r.hint, ...SIDES.flatMap((side) => (r.cells[side]?.why ?? []).flatMap((w) => [w.text, w.cancelledBy ?? '-']))]),
    ...SIDES.flatMap((side) => e.statsOf(side).map((x) => x.label)),
  ];
  for (const text of texts) if (text.trim() === '' || /undefined|NaN|null|\[object|: $|\(\)|\u2068\u2069/.test(text)) out.push(`texto raro: "${text}"`);
  return out;
}

describe('detalle del combate', () => {
  it('cada cuenta suma su total en las batallas reales, en los dos idiomas', () => {
    const lookup = {
      unit: (id: string) => data.unitsById.get(id),
      skill: (id: string) => data.skillsById.get(id) ?? data.skillsById.get(id.split('#')[0]!),
      inCatalog: () => true,
      status: (id: string) => data.statusesById.get(id),
    };
    const wrong = (['en', 'es'] as const).flatMap((lang) => {
      setLang(lang);
      return validateCases(casesJson).cases.flatMap((c) => {
        const p = prepareCase(c, lookup);
        return p.ready ? problems(outcomeOf(p.attacker, p.defender, caseRules(c))).map((m) => `${lang} ${c.id}: ${m}`) : [`${c.id}: no está listo`];
      });
    });
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('y en 3000 combates con skills y estados de todo tipo', () => {
    setLang('en');
    const wrong = Array.from({ length: 3000 }, (_, i) => i).flatMap((i) => {
      const [a, d] = [side(i), side(i * 13 + 5)];
      return problems(outcomeOf(a, d, { summonerDuels: true, turn: 1 + (i % 5) })).map((m) => `${i}, ${a.unit.id} contra ${d.unit.id}: ${m}`);
    });
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('dice de quién es lo que no es suyo, y distingue a dos unidades con el mismo nombre', () => {
    setLang('en');
    const camilla = data.units.filter((u) => u.name === 'Camilla');
    const at = (n: number) => side(data.units.indexOf(camilla[n]!));
    const e = explain(outcomeOf(at(0), at(1), {}), lookups);
    expect(e.names).toEqual({ attacker: 'Camilla (attacker)', defender: 'Camilla (defender)' });
    expect(otherSide('attacker')).toBe('defender');
  });

  it('separa los nombres del resto del texto', () => {
    expect(nameParts('Guaranteed by \u2068Arcane Parasol\u2069 (Leonie), \u2068Dodge\u2069')).toEqual([
      { text: 'Guaranteed by ', name: false },
      { text: 'Arcane Parasol', name: true },
      { text: ' (Leonie), ', name: false },
      { text: 'Dodge', name: true },
    ]);
    expect(nameParts('Never below 0')).toEqual([{ text: 'Never below 0', name: false }]);
  });
});
