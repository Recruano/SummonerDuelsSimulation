/**
 * El combate, explicado: de dónde sale cada número. Junta lo que el motor apuntó
 * (src/engine/trace.ts) y lo pone en palabras, sin DOM (tests/ui/explain.test.ts).
 * La pantalla está en ResultView.tsx.
 */
import {
  applyEffectiveness,
  weaponRange,
  type CombatFact,
  type CombatStatKey,
  type EffectOrigin,
  type SpecialDamageFormula,
  type StrikeCount,
} from '../../engine';
import { capital, percent, t } from '../i18n';
import { COMBAT_STAT_KEYS, type CalcOutcome, type ResolvedSide } from './model';

export type Side = 'attacker' | 'defender';
export const SIDES: readonly Side[] = ['attacker', 'defender'];
export const otherSide = (side: Side): Side => (side === 'attacker' ? 'defender' : 'attacker');

export type Outcome = Extract<CalcOutcome, { ok: true }>;

/** Cómo se llaman las skills, los estados y (en el mapa) los aliados. */
export interface Lookups {
  readonly statusName?: (id: string) => string;
  readonly skillName?: (id: string) => string;
  /** Nombre de un aliado por su id en la partida ("blue-2"). */
  readonly unitName?: (id: string) => string;
}

/**
 * Los nombres de skills, estados y reglas van marcados dentro de los textos, para que la pantalla
 * los destaque del resto. La marca son los caracteres de Unicode para aislar un trozo de texto: no se ven.
 */
const [NAME_START, NAME_END] = ['\u2068', '\u2069'];
export const mark = (name: string): string => `${NAME_START}${name}${NAME_END}`;

/** Un texto en trozos: cuáles son nombres y cuáles no. */
export const nameParts = (text: string): { readonly text: string; readonly name: boolean }[] =>
  text
    .split(NAME_START)
    .flatMap((piece, i) => {
      const end = i === 0 ? -1 : piece.indexOf(NAME_END);
      return end < 0 ? [{ text: piece, name: false }] : [{ text: piece.slice(0, end), name: true }, { text: piece.slice(end + 1), name: false }];
    })
    .filter((p) => p.text !== '');

export const hasName = (text: string): boolean => text.includes(NAME_START);

/** Una línea de una cuenta: qué es, quién lo da y cuánto. */
export interface Row {
  readonly label: string;
  /** Skills, estados o reglas que lo dan, y lo que haga falta aclarar. */
  readonly by?: string;
  readonly value: string;
  /** 'stat': lo que importa es el stat, no la skill que lo cambia. 'note': solo aclara la cuenta. */
  readonly kind?: 'total' | 'subtotal' | 'stat' | 'note';
}

/** Una línea de la tabla de stats: Atk, Spd, Def y Res. */
export interface StatRow {
  readonly label: string;
  readonly values: readonly string[];
  readonly kind?: 'total' | 'subtotal';
}

/** Un golpe: su cuenta y lo que cambia con él. */
export interface Hit {
  readonly side: Side;
  readonly title: string;
  readonly damage: number;
  readonly tags: readonly string[];
  readonly rows: readonly Row[];
  /** HP y contador de Special que cambian con el golpe. */
  readonly changes: readonly Fact[];
}

/** Un dato con sus razones. */
export interface Fact {
  readonly label: string;
  readonly value: string;
  readonly why: readonly string[];
}

/** Un ataque previsto; con "ataca dos veces" son dos golpes. */
export interface AttackStep {
  readonly side: Side;
  readonly label: string;
  readonly hits: number;
  /** Cuántos llegaron a darse. */
  readonly landed: number;
}

/** Un motivo, con los nombres marcados; si algo lo anula, quién. */
export interface Reason {
  readonly text: string;
  readonly cancelledBy?: string;
}

/** Lo de una unidad en un tema del orden de los ataques. */
export interface OrderCell {
  readonly value: string;
  readonly tone: 'yes' | 'no' | 'none';
  readonly why: readonly Reason[];
}

export interface OrderRow {
  readonly key: 'counterattack' | 'follow-up' | 'potent' | 'twice' | 'vantage' | 'desperation';
  readonly label: string;
  /** Qué quiere decir, al pasar por encima. */
  readonly hint: string;
  readonly cells: Readonly<Record<Side, OrderCell | null>>;
}

const STAT: Readonly<Record<CombatStatKey, string>> = { atk: 'Atk', spd: 'Spd', def: 'Def', res: 'Res' };
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');
const plain = (n: number): string => (n < 0 ? `−${-n}` : `${n}`);
/** Centésimas sin ceros de más: 1750 → 17.5. */
const units = (hundredths: number): number => Math.round(hundredths) / 100;
const total = (list: readonly { readonly amount: number }[]): number => list.reduce((n, x) => n + x.amount, 0);
/** La línea que falta para que lo enseñado (en centésimas) dé justo lo que cuenta el motor. */
const settle = (shown: number, real: number): Row[] => {
  const left = real * 100 - shown;
  if (left === 0) return [];
  return [{ label: Math.abs(left) < 100 ? t('Rounded down', 'Se redondea hacia abajo') : t('Never below 0', 'Nunca menos de 0'), value: signed(units(left)), kind: 'note' }];
};
const unique = (list: readonly string[]): string[] => [...new Set(list)];
const withBy = (by: string): { by?: string } => (by === '' ? {} : { by });

const atMaxHp = (): string => t('It does not go over its max HP', 'No pasa de sus HP máximos');

export function explain(outcome: Outcome, lookups: Lookups) {
  const { result } = outcome;
  const { combat } = result;
  const names: Record<Side, string> = { attacker: outcome.attacker.unit.name, defender: outcome.defender.unit.name };
  // Dos unidades con el mismo nombre: sin esto no se sabría de quién se habla.
  if (names.attacker === names.defender) {
    for (const side of SIDES) names[side] = `${names[side]} (${side === 'attacker' ? t('attacker', 'atacante') : t('defender', 'defensor')})`;
  }
  const equipped = new Map([outcome.attacker, outcome.defender].flatMap((r: ResolvedSide) => r.skills.map((s) => [s.id, s.name] as const)));

  const effectName = (id: string): string => {
    const own = equipped.get(id);
    if (own) return own;
    const skill = lookups.skillName?.(id) ?? id;
    if (skill !== id) return skill;
    const status = lookups.statusName?.(id) ?? id;
    return status !== id ? status : (lookups.skillName?.(id.split('#')[0]!) ?? id);
  };

  /** "Storm's Eye (Hector)": el nombre y, si no es de la unidad de la que se habla, de quién. */
  const origin = (from: EffectOrigin | undefined, about: Side): string => {
    if (!from) return '';
    const ally = from.owner === undefined ? t('ally', 'aliado') : (lookups.unitName?.(from.owner) ?? t('ally', 'aliado'));
    if (from.kind === 'rule') return from.id === 'range-1' ? mark('Summoner Duels') + t(' (range 1 against range 2)', ' (alcance 1 contra alcance 2)') : `${mark('Ally Support')} (${ally})`;
    const name = mark(effectName(from.id));
    if (from.kind === 'aura') return `${name} (${ally})`;
    return from.side === about ? name : `${name} (${names[from.side]})`;
  };
  const origins = (list: readonly (EffectOrigin | undefined)[], about: Side): string => unique(list.map((o) => origin(o, about)).filter(Boolean)).join(', ');

  type FactType = CombatFact['type'];
  const factsOf = <T extends FactType>(side: Side, type: T): Extract<CombatFact, { type: T }>[] =>
    result[side].skills.facts.filter((f): f is Extract<CombatFact, { type: T }> => f.type === type);
  const givenBy = (side: Side, ...types: FactType[]): string => origins(types.flatMap((x) => factsOf(side, x).map((f) => f.from)), side);

  const specialName = (side: Side): string => mark(outcome[side].skills.find((s) => s.slot === 'special')?.name ?? 'Special');
  const canAttack = (side: Side): boolean => side === 'attacker' || combat.plan.defenderCounterattacks;

  // ── Orden de los ataques ───────────────────────────────────────────────

  /** Los ataques previstos, en orden. Los que no llegan a pasar porque alguien cae antes tienen `landed` 0. */
  function attackSteps(): AttackStep[] {
    const steps: AttackStep[] = [];
    for (const [i, planned] of combat.plan.strikes.entries()) {
      const real = combat.strikes[i];
      const landed = real ? 1 : 0;
      const last = steps.at(-1);
      // El segundo golpe de "ataca dos veces" va con el primero.
      if (planned.hit === 2 && last) steps[steps.length - 1] = { ...last, hits: last.hits + 1, landed: last.landed + landed };
      else {
        const potent = real?.potent ?? planned.potent;
        const first = planned.side === 'attacker' ? t('Attack', 'Ataque') : t('Counterattack', 'Contraataque');
        steps.push({ side: planned.side, label: potent !== undefined ? `Potent Follow ${percent(potent)}` : planned.followUp ? t('Follow-up', 'Ataque doble') : first, hits: 1, landed });
      }
    }
    return steps;
  }

  /** Quién cayó, si por eso no pasan todos los ataques previstos. */
  const cutShortBy = (): Side | null => (combat.strikes.length < combat.plan.strikes.length ? (SIDES.find((x) => result[x].hpAfterCombat === 0) ?? null) : null);

  const yesNo = (does: boolean): Pick<OrderCell, 'value' | 'tone'> => (does ? { value: t('Yes', 'Sí'), tone: 'yes' } : { value: t('No', 'No'), tone: 'no' });
  /** "Lo garantiza X", con quien lo anula. Sin nadie, nada. */
  const reason = (by: string, text: (by: string) => string, cancelledBy = ''): Reason[] => (by === '' ? [] : [{ text: text(by), ...(cancelledBy !== '' && { cancelledBy }) }]);

  function counterCell(): OrderCell {
    const side = 'defender';
    const prevented = givenBy(side, 'counter-prevented');
    const restored = givenBy(side, 'counter-prevention-neutralized');
    const does = combat.plan.defenderCounterattacks;
    const range = weaponRange(outcome.defender.unit.weaponType);
    return {
      ...yesNo(does),
      why: [
        ...reason(prevented, (by) => t(`Prevented by ${by}`, `Lo impide ${by}`), restored),
        ...reason(givenBy(side, 'counter-any-range'), (by) => t(`At any distance: ${by}`, `A cualquier distancia: ${by}`)),
        ...(!does && (prevented === '' || restored !== '') ? [{ text: t(`Its range is ${range} and it is attacked from another distance`, `Su alcance es ${range} y lo atacan desde otra distancia`) }] : []),
      ],
    };
  }

  function followUpCell(side: Side): OrderCell {
    if (!canAttack(side)) return { value: '—', tone: 'none', why: [{ text: t('It does not counterattack', 'No contraataca') }] };
    const spd = result[side].combatStats.spd;
    const foeSpd = result[otherSide(side)].combatStats.spd;
    const needed = 5 + result[side].skills.followUpSpdDifference;
    const changed = factsOf(side, 'spd-difference').map((f) => `${origin(f.from, side)} ${signed(f.amount)}`);
    const { guaranteedFollowUps: plus, preventedFollowUps: minus } = result[side].skills;
    return {
      ...yesNo(side === 'attacker' ? combat.plan.attackerFollowUp : combat.plan.defenderFollowUp),
      why: [
        ...reason(givenBy(side, 'guaranteed'), (by) => t(`Guaranteed by ${by}`, `Lo garantiza ${by}`), givenBy(side, 'guarantee-neutralized')),
        ...reason(givenBy(side, 'prevented'), (by) => t(`Prevented by ${by}`, `Lo impide ${by}`), givenBy(side, 'prevent-neutralized')),
        // Con la misma cantidad a favor y en contra decide la Spd; si no, los efectos.
        ...(plus > 0 && minus > 0 ? [{ text: plus === minus ? t(`${plus} for and ${minus} against: Spd decides`, `${plus} a favor y ${minus} en contra: decide la Spd`) : t(`${plus} for and ${minus} against`, `${plus} a favor y ${minus} en contra`) }] : []),
        ...(plus === minus
          ? [
              { text: t(`Spd ${spd} vs. ${foeSpd}: ${signed(spd - foeSpd)}`, `Spd ${spd} contra ${foeSpd}: ${signed(spd - foeSpd)}`) },
              { text: t(`Needs ${signed(needed)}`, `Necesita ${signed(needed)}`) + (changed.length > 0 ? ` (${['+5', ...changed].join(', ')})` : '') },
            ]
          : [{ text: t(`Spd does not count (${spd} vs. ${foeSpd})`, `La Spd no cuenta (${spd} contra ${foeSpd})`) }]),
      ],
    };
  }

  function potentCell(side: Side): OrderCell | null {
    const value = side === 'attacker' ? combat.plan.attackerPotent : combat.plan.defenderPotent;
    if (value == null || !canAttack(side)) return null;
    const raised = Math.max(0, ...combat.strikes.filter((s) => s.side === side && s.potent !== undefined).map((s) => s.potent!));
    const shown = Math.max(value, raised);
    const all = factsOf(side, 'potent');
    const exact = all.filter((f) => f.percent === value || f.percentNoFollowUp === value);
    const raisers = factsOf(side, 'potent-raise').filter((f) => f.percent === shown);
    const isRaised = raisers.length > 0 && !all.some((f) => f.percent === shown || f.percentNoFollowUp === shown);
    return {
      value: percent(shown),
      tone: 'yes',
      why: [
        ...reason(origins((exact.length > 0 ? exact : all).map((f) => f.from), side), (by) => by),
        ...(isRaised ? reason(origins(raisers.map((f) => f.from), side), (by) => t(`Raised by ${by}`, `Lo sube ${by}`)) : []),
      ],
    };
  }

  function twiceCell(side: Side): OrderCell | null {
    const by = givenBy(side, 'attacks-twice');
    return by !== '' && canAttack(side) ? { ...yesNo(true), why: [{ text: by }] } : null;
  }

  /** Vantage y Desperation: si los tiene y si algo los anula. */
  function priorityCell(side: Side, type: 'vantage' | 'desperation'): OrderCell | null {
    const by = givenBy(side, type);
    if (by === '' || !canAttack(side) || (type === 'vantage' && side === 'attacker')) return null;
    const everyone = [givenBy('attacker', 'priority-disabled'), givenBy('defender', 'priority-disabled')];
    const works = result[side].skills[type] && everyone.every((x) => x === '');
    const stopped = unique([...everyone, givenBy(side, 'own-priority-disabled'), type === 'desperation' ? givenBy(side, 'desperation-neutralized') : ''].filter(Boolean)).join(', ');
    return { ...yesNo(works), why: reason(by, (x) => x, works ? '' : stopped) };
  }

  /** Lo que decide cuándo y cuántas veces ataca cada unidad, tema por tema. Sin nada que decir de ninguna, no sale. */
  function orderRows(): OrderRow[] {
    const row = (key: OrderRow['key'], label: string, hint: string, of: (side: Side) => OrderCell | null): OrderRow => ({ key, label, hint, cells: { attacker: of('attacker'), defender: of('defender') } });
    return [
      row('counterattack', t('Counterattack', 'Contraataque'), t('If the unit that is attacked can strike back', 'Si quien recibe el ataque puede responder'), (side) => (side === 'defender' ? counterCell() : null)),
      row('follow-up', t('Follow-up', 'Ataque doble'), t('A second attack in the same combat', 'Un segundo ataque en el mismo combate'), followUpCell),
      row('potent', 'Potent Follow', t('One more hit, for that % of the damage', 'Un golpe más, con ese % del daño'), potentCell),
      row('twice', t('Attacks twice', 'Ataca dos veces'), t('Each attack is two hits in a row', 'Cada ataque son dos golpes seguidos'), twiceCell),
      row('vantage', 'Vantage', t('It counterattacks before the first attack', 'Contraataca antes del primer ataque'), (side) => priorityCell(side, 'vantage')),
      row('desperation', 'Desperation', t('Its follow-up comes right after its first attack', 'Su ataque doble va justo después del primero'), (side) => priorityCell(side, 'desperation')),
    ].filter(({ cells }) => SIDES.some((side) => cells[side]));
  }

  // ── Special ────────────────────────────────────────────────────────────

  /** Quién acelera o frena la carga del Special de una unidad en los golpes que da ('own') o recibe ('foe'). */
  function chargeOf(side: Side, on: 'own' | 'foe'): { readonly net: number; readonly why: string[] } {
    const { specialChargeOnAttack, specialChargeWhenAttacked } = result[side].skills;
    const list = factsOf(side, 'charge').filter((f) => f.on === on);
    const one = (amount: 1 | -1): string => {
      const by = origins(list.filter((f) => f.amount === amount).map((f) => f.from), side);
      if (!by) return '';
      const off = origins(factsOf(side, 'charge-neutralized').filter((f) => f.what === (amount > 0 ? 'bonus' : 'penalty')).map((f) => f.from), side);
      return (amount > 0 ? t(`faster: ${by}`, `más rápido: ${by}`) : t(`slower: ${by}`, `más lento: ${by}`)) + (off ? t(` — cancelled by ${off}`, ` — anulado por ${off}`) : '');
    };
    return { net: on === 'own' ? specialChargeOnAttack : specialChargeWhenAttacked, why: [one(1), one(-1)].filter(Boolean) };
  }

  function specialOf(side: Side): Fact[] {
    const r = result[side];
    if (r.specialMaxCooldown === null) return [];
    const base = outcome[side].skills.find((s) => s.slot === 'special');
    const movers = outcome[side].skills.flatMap((s) => (s.specialCooldownChange ? [`${mark(s.name)} ${signed(s.specialCooldownChange)}`] : []));
    const own = chargeOf(side, 'own');
    const foe = chargeOf(side, 'foe');
    const stopped = givenBy(side, 'special-prevented');
    const per = (net: number) => `−${1 + net}`;
    return [
      {
        label: specialName(side),
        value: `${r.specialCountStart} → ${r.specialCountEnd}`,
        why: [
          t(`Cooldown ${r.specialMaxCooldown}`, `Cooldown ${r.specialMaxCooldown}`) + (movers.length > 0 && base && 'cooldown' in base ? ` (${[base.cooldown, ...movers].join(', ')})` : ''),
          side === 'attacker' && result.area ? t('Triggers before combat', 'Se activa antes del combate') : '',
          stopped && t(`Cannot trigger: ${stopped}`, `No se puede activar: ${stopped}`),
        ].filter(Boolean),
      },
      { label: t('Each hit it deals', 'Cada golpe que da'), value: per(own.net), why: own.why },
      { label: t('Each hit it takes', 'Cada golpe que recibe'), value: per(foe.net), why: foe.why },
    ];
  }

  // ── Stats ──────────────────────────────────────────────────────────────

  function statsOf(side: Side): StatRow[] {
    const r = result[side];
    const line = (label: string, values: Readonly<Partial<Record<CombatStatKey, number>>>): StatRow[] =>
      COMBAT_STAT_KEYS.some((k) => values[k]) ? [{ label, values: COMBAT_STAT_KEYS.map((k) => (values[k] ? signed(values[k]) : '')) }] : [];
    const p = r.beforeCombat;
    const groups = new Map<string, Partial<Record<CombatStatKey, number>>>();
    for (const c of r.statChanges) {
      const by = origin(c.from, side);
      const label = {
        '': by,
        'bonus-neutralized': t(`Bonuses cancelled: ${by}`, `Bonus anulados: ${by}`),
        'penalty-neutralized': t(`Penalties cancelled: ${by}`, `Penalizaciones anuladas: ${by}`),
        panic: t(`Bonuses turned into penalties: ${by}`, `Bonus convertidos en penalización: ${by}`),
        'panic-neutralized': t(`Panic cancelled: ${by}`, `Panic anulado: ${by}`),
      }[c.why ?? ''];
      const group = groups.get(label) ?? {};
      group[c.stat] = (group[c.stat] ?? 0) + c.amount;
      groups.set(label, group);
    }
    return [
      { label: t('Status screen', 'Ficha'), values: COMBAT_STAT_KEYS.map((k) => `${r.visibleStats[k]}`) },
      ...line(t('Transformed', 'Transformada'), p.transformed),
      ...line('Great Talent', p.greatTalent),
      ...line(COMBAT_STAT_KEYS.some((k) => (p.bonuses[k] ?? 0) < 0) ? t('Bonuses (Panic)', 'Bonus (Panic)') : t('Bonuses', 'Bonus'), p.bonuses),
      ...line(t('Penalties', 'Penalizaciones'), p.penalties),
      ...line(t('Limit (0 to 99)', 'Límite (0 a 99)'), p.limited),
      { label: t('Before combat', 'Antes del combate'), values: COMBAT_STAT_KEYS.map((k) => `${r.statsBeforeCombat[k]}`), kind: 'subtotal' },
      ...[...groups].flatMap(([label, values]) => line(label, values)),
      ...line(t('Never below 0', 'Nunca menos de 0'), Object.fromEntries(COMBAT_STAT_KEYS.map((k) => [k, r.combatStats[k] - r.statsBeforeCombat[k] - r.combatChanges[k]]))),
      { label: t('In combat', 'En combate'), values: COMBAT_STAT_KEYS.map((k) => `${r.combatStats[k]}`), kind: 'total' },
      { label: t('Change', 'Cambio'), values: COMBAT_STAT_KEYS.map((k) => signed(r.combatChanges[k])) },
    ];
  }

  // ── Antes de los golpes ────────────────────────────────────────────────

  /** El Special de área, paso a paso. */
  function areaRows(): Row[] {
    const a = result.area;
    if (!a) return [];
    if (a.outOfArea) return [{ label: t(`${names.defender} was outside the area`, `${names.defender} estaba fuera de la zona`), value: '0', kind: 'total' }];
    const raw = Math.max(0, a.atk - a.defense);
    const one = a.percents.length === 1;
    return [
      { label: t(`${names.attacker}’s Atk before combat`, `Atk de ${names.attacker} antes del combate`), value: `${a.atk}` },
      { label: t(`${names.defender}’s ${STAT[a.defenseStat]}`, `${STAT[a.defenseStat]} de ${names.defender}`), value: `−${a.defense}` },
      ...settle((a.atk - a.defense) * 100, raw),
      ...(a.base !== raw ? [{ label: `×${percent(a.multiplierPercent)}`, by: specialName('attacker'), value: signed(a.base - raw) }] : []),
      ...a.boosts.map((b) => ({ label: t('Extra damage', 'Daño extra'), ...withBy(origin(b.from, 'attacker')), value: signed(units(b.amount)) })),
      ...settle(total(a.boosts), Math.floor(total(a.boosts) / 100)),
      ...a.percents.map((p): Row => ({ label: t(`Reduced by ${percent(p.percent)}`, `Reducido un ${percent(p.percent)}`), ...withBy(origin(p.from, 'defender')), value: one ? signed(-a.percentReduced) : '' })),
      ...(a.percents.length > 1 ? [{ label: t('All % reductions together', 'Todas las reducciones % juntas'), value: signed(-a.percentReduced), kind: 'note' as const }] : []),
      ...a.flats.map((f) => ({ label: t('Reduced', 'Reducido'), ...withBy(origin(f.from, 'defender')), value: signed(-units(f.amount)) })),
      ...settle(-total(a.flats), -a.flatReduced),
      { label: t('Damage', 'Daño'), value: `${result.aoeDamage}`, kind: 'total' },
    ];
  }

  /** Daño y curación al empezar el combate. */
  /** Quién cura a esa unidad al empezar el combate: cuenta la mayor. */
  const beginsHealer = (side: Side): string => origin([...factsOf(side, 'begins-heal')].sort((x, y) => y.amount - x.amount)[0]?.from, side);

  function beginsOf(side: Side): Fact[] {
    const { combatBeginsDamage: damage, combatBeginsHeal: heal } = combat[side];
    const out: Fact[] = [];
    if (damage > 0) {
      const all = factsOf(side, 'begins-damage').filter((f) => f.attacks === undefined || canAttack(f.attacks === 'self' ? side : otherSide(side)));
      const alone = all.filter((f) => f.alone).sort((x, y) => y.amount - x.amount)[0];
      const together = all.filter((f) => !f.alone);
      const used = alone && alone.amount >= total(together) ? [alone] : together;
      out.push({ label: 'HP', value: `−${damage}`, why: used.map((f) => `${origin(f.from, side)}: ${f.amount}`) });
    }
    if (heal > 0) {
      const healer = beginsHealer(side);
      out.push({ label: 'HP', value: `+${heal}`, why: healer ? [healer] : [] });
    }
    return out;
  }

  // ── Golpe a golpe ──────────────────────────────────────────────────────

  function formulaText(f: SpecialDamageFormula): string {
    const x = (n: unknown) => (typeof n === 'number' && !f.step ? `${percent(n)} ` : '');
    const its = (stat: CombatStatKey) => t(`of its ${STAT[stat]}`, `de su ${STAT[stat]}`);
    switch (f.from) {
      case 'base-damage':
        return x(f.percent) + t('of the damage', 'del daño');
      case 'unit-stat':
        return x(f.percent) + its(f.stat);
      case 'greatest-unit-stat':
        return x(f.percent) + t(`of its highest: ${f.stats.map((k) => STAT[k]).join('/')}`, `de su mayor: ${f.stats.map((k) => STAT[k]).join('/')}`);
      case 'foe-mitigation':
        return x(f.percent) + t('of the foe’s Def/Res', 'de la Def/Res del rival');
      case 'missing-hp':
        return x(f.percent) + t('of the HP it is missing', 'de los HP que le faltan');
      case 'foe-stat':
        return x(f.against ? null : f.percent) + t(`of the foe’s ${STAT[f.stat]}`, `del ${STAT[f.stat]} del rival`);
      case 'greatest-of-both':
        return x(f.percent) + t(`of the higher ${STAT[f.stat]} of the two`, `del mayor ${STAT[f.stat]} de los dos`);
      case 'flat':
        return t('fixed damage', 'daño fijo');
    }
  }

  /** La cuenta del daño de un golpe, línea a línea. */
  function damageRows(index: number): Row[] {
    const s = combat.strikes[index]!;
    const { parts: p, detail: d } = s;
    const me = s.side;
    const foe = otherSide(me);
    const rows: Row[] = [
      {
        label: p.atkStat
          ? t(`${percent(p.atkStat.percent)} of ${names[me]}’s ${STAT[p.atkStat.stat]}, instead of Atk`, `${percent(p.atkStat.percent)} de ${STAT[p.atkStat.stat]} de ${names[me]}, en lugar de Atk`)
          : t(`${names[me]}’s Atk`, `Atk de ${names[me]}`),
        ...withBy(p.atkStat ? givenBy(me, 'special-attack-stat') : ''),
        value: `${p.atk}`,
        kind: 'stat',
      },
    ];
    const effective = p.effective ? applyEffectiveness(p.atk) : p.atk;
    if (p.effective) {
      const weapon = outcome[me].skills.find((k) => k.slot === 'weapon')?.name ?? t('Weapon', 'Arma');
      rows.push({ label: t('Effective: Atk ×1.5', 'Eficaz: Atk ×1,5'), ...withBy(unique([givenBy(me, 'effective-against') || mark(weapon), givenBy(foe, 'vulnerable')].filter(Boolean)).join(', ')), value: signed(effective - p.atk) });
    }
    if (p.triangle.direction !== 0) {
      const by = unique([givenBy(me, 'triangle'), givenBy(foe, 'triangle')].filter(Boolean)).join(', ');
      const x = percent(p.triangle.percent);
      rows.push({
        label: p.triangle.direction > 0 ? t(`Weapon-triangle advantage: Atk +${x}`, `Ventaja del triángulo: Atk +${x}`) : t(`Weapon-triangle disadvantage: Atk −${x}`, `Desventaja del triángulo: Atk −${x}`),
        ...withBy(by),
        value: signed(p.attack - effective),
      });
    }
    rows.push({
      label: t(`${names[foe]}’s ${STAT[p.defenseStat]}`, `${STAT[p.defenseStat]} de ${names[foe]}`),
      ...withBy(givenBy(me, 'lower-defense', 'use-defense')),
      value: `−${p.defense}`,
      kind: 'stat',
    });
    if (p.terrain) rows.push({ label: t('Defensive terrain: +30%', 'Casilla defensiva: +30 %'), value: signed(-(p.mitigation - p.defense)) });
    const adds: Row[] = [];
    for (const f of p.special) if (f.amount > 0) adds.push({ label: capital(formulaText(f.formula)), by: specialName(me), value: signed(units(f.amount)) });
    if (p.specialWeakened > 0 && p.special.length > 0) adds.push({ label: t('Its Special deals less', 'Su Special hace menos'), ...withBy(givenBy(me, 'weaken-special')), value: `−${p.specialWeakened}` });
    adds.push(...settle(p.special.reduce((n, f) => n + Math.max(0, f.amount), 0) - p.specialWeakened * 100, d.special));
    // El Atk por debajo de la Def cuenta con un Special, pero no puede quitar daño extra.
    const lost = -Math.min(0, d.difference + d.special);
    const extra: Row[] = p.extra.map((e) => ({
      label: { boost: t('Extra damage', 'Daño extra'), returned: t('Damage it had reduced', 'Daño que había reducido'), 'lost-hp': t('For the HP it has lost', 'Por los HP que ha perdido'), 'missing-hp': t('For the HP it is missing', 'Por los HP que le faltan') }[e.kind ?? 'boost'],
      ...withBy(origin(e.from, me)),
      value: signed(units(e.amount)),
    }));
    extra.push(...settle(total(p.extra), d.extra));
    if (adds.length + extra.length > 0 || lost > 0) rows.push({ label: t(`Atk − ${STAT[p.defenseStat]}`, `Atk − ${STAT[p.defenseStat]}`), value: plain(d.difference), kind: 'subtotal' });
    rows.push(...adds);
    if (lost > 0) rows.push({ label: t('Never below 0', 'Nunca menos de 0'), value: signed(lost), kind: 'note' });
    rows.push(...extra);
    if (p.staffReduced > 0) rows.push({ label: t('Staff: half damage', 'Bastón: la mitad de daño'), value: `−${p.staffReduced}` });
    if (d.raised > 0) rows.push({ label: t('Raised to the foe’s HP − 1', 'Sube hasta los HP del rival − 1'), ...withBy(origin(p.raisedBy, me)), value: signed(d.raised) });

    const flatTotal = Math.floor(total(p.flats) / 100);
    const reduces = p.percents.length > 0 || flatTotal > 0 || p.cap !== undefined || s.potent !== undefined;
    if (reduces) rows.push({ label: t('Before reductions', 'Antes de las reducciones'), value: `${d.beforeReductions}`, kind: 'subtotal' });
    for (const r of p.percents) {
      const weakened = r.applied !== r.percent;
      rows.push({
        label: weakened
          ? t(`Reduced by ${percent(r.applied)} instead of ${percent(r.percent)}`, `Reducido un ${percent(r.applied)} en lugar de un ${percent(r.percent)}`)
          : t(`Reduced by ${percent(r.percent)}`, `Reducido un ${percent(r.percent)}`),
        by: r.special ? specialName(foe) : origin(r.from, foe),
        value: p.percents.length === 1 ? signed(-d.percentReduced) : '',
      });
    }
    if (p.percents.length > 1) rows.push({ label: t('All % reductions together', 'Todas las reducciones % juntas'), value: signed(-d.percentReduced), kind: 'note' });
    if (p.weakenedBy.length > 0 && p.percents.some((r) => r.applied !== r.percent)) {
      rows.push({ label: t('What weakens those reductions', 'Lo que debilita esas reducciones'), by: p.weakenedBy.map((w) => `${origin(w.from, me)} (${percent(w.percent)})`).join(', '), value: '' });
    }
    if (p.cancelled.length > 0) {
      const by = origins(p.cancelledBy, me) || givenBy(foe, 'reductions-neutralized');
      rows.push({ label: t('Reductions that do not count', 'Reducciones que no cuentan'), by: `${p.cancelled.map((c) => `${origin(c.from, foe)} (${percent(c.percent)})`).join(', ')}${by ? t(` — cancelled by ${by}`, ` — anuladas por ${by}`) : ''}`, value: '' });
    }
    rows.push(...p.flats.filter((f) => f.amount > 0).map((f) => ({ label: t('Reduced', 'Reducido'), ...withBy(origin(f.from, foe)), value: signed(-units(f.amount)) })));
    const afterPercent = d.beforeReductions - d.percentReduced;
    const flat = Math.min(afterPercent, flatTotal);
    rows.push(...settle(-total(p.flats), -flat));
    if (p.scales.length > 0) {
      rows.push({ label: t(`Calculated at ${p.scales.map((c) => percent(c.percent)).join(' × ')}`, `Calculado al ${p.scales.map((c) => percent(c.percent)).join(' × ')}`), ...withBy(origins(p.scales.map((c) => c.from), me)), value: signed(d.scaled) });
    }
    if (s.potent !== undefined) rows.push({ label: t(`${percent(s.potent)} of the damage`, `${percent(s.potent)} del daño`), by: mark('Potent Follow'), value: signed(d.potent) });
    if (p.cap) rows.push({ label: t(`Reduced to ${p.cap.max} at most`, `Reducido a ${p.cap.max} como máximo`), ...withBy(origin(p.cap.from, foe)), value: signed(flat - d.flatReduced) });
    if (d.floored > 0) rows.push({ label: t('Minimum damage', 'Daño mínimo'), ...withBy(givenBy(me, 'damage-floor')), value: signed(d.floored) });
    if (p.nullified) rows.push({ label: t('No more damage in this combat', 'Ya no hay más daño en este combate'), ...withBy(unique([givenBy(foe, 'survive', 'nullify-damage'), givenBy(me, 'survive', 'nullify-damage')].filter(Boolean)).join(', ')), value: '' });
    rows.push({ label: t('Damage', 'Daño'), value: `${s.damage}`, kind: 'total' });
    return rows;
  }

  /** Qué hizo un golpe con el contador de Special de una unidad, en una frase. */
  function countText(side: Side, c: StrikeCount, striker: Side): string[] {
    const { net, why } = chargeOf(side, side === striker ? 'own' : 'foe');
    return [
      ...c.changes.map((x) => t(`${signed(x.amount)} before the hit: ${origin(x.from, side)}`, `${signed(x.amount)} antes del golpe: ${origin(x.from, side)}`)),
      c.triggered ? t(`${specialName(side)} triggers and resets`, `se activa ${specialName(side)} y vuelve al máximo`) : '',
      !c.triggered && c.charge > 0 ? t(`−${c.charge} from the hit`, `−${c.charge} por el golpe`) + (net !== 0 ? ` (${why.join('; ')})` : '') : '',
      !c.triggered && c.charge === 0 && c.start > 0 && net < 0 ? t(`does not charge (${why.join('; ')})`, `no carga (${why.join('; ')})`) : '',
      ...c.after.map((x) => t(`${signed(x.amount)} after triggering: ${origin(x.from, side)}`, `${signed(x.amount)} después de activarse: ${origin(x.from, side)}`)),
    ].filter(Boolean);
  }

  function hitOf(index: number): Hit {
    const s = combat.strikes[index]!;
    const me = s.side;
    const foe = otherSide(me);
    const previous = combat.strikes[index - 1];
    const hpBefore = (side: Side): number => {
      if (previous) return side === 'attacker' ? previous.attackerHp : previous.defenderHp;
      const area = side === 'defender' && result.aoeDamage !== null ? result.aoeDamage : 0;
      return Math.max(1, result[side].hpStart - area) - combat[side].combatBeginsDamage + combat[side].combatBeginsHeal;
    };
    const hpAfter = { attacker: s.attackerHp, defender: s.defenderHp };
    const heals = s.parts.heals.map((h) => `+${h.amount} ${h.special ? specialName(me) : origin(h.from, me)}`);
    const wounds = s.parts.healPrevented > 0 ? t(`−${s.parts.healPrevented} not healed: ${givenBy(me, 'healing-prevented')}`, `−${s.parts.healPrevented} que no cura: ${givenBy(me, 'healing-prevented')}`) : '';
    const full = total(s.parts.heals) - s.parts.healPrevented > s.heal ? atMaxHp() : '';
    const changes: Fact[] = [
      {
        label: t(`${names[foe]}’s HP`, `HP de ${names[foe]}`),
        value: `${hpBefore(foe)} → ${hpAfter[foe]}`,
        why: [
          s.miracle ? t(`Survives with 1 HP: ${specialName(foe)}`, `Sobrevive con 1 HP: ${specialName(foe)}`) : '',
          s.survived ? t(`Survives with 1 HP: ${givenBy(foe, 'survive')}`, `Sobrevive con 1 HP: ${givenBy(foe, 'survive')}`) : '',
        ].filter(Boolean),
      },
      ...(heals.length > 0 ? [{ label: t(`${names[me]}’s HP`, `HP de ${names[me]}`), value: `${hpBefore(me)} → ${hpAfter[me]}`, why: [...heals, wounds, full].filter(Boolean) }] : []),
      ...[me, foe].flatMap((side) => {
        const c = s.counts[side];
        return c ? [{ label: t(`${names[side]}’s Special`, `Special de ${names[side]}`), value: `${c.start} → ${c.end}`, why: countText(side, c, me) }] : [];
      }),
    ];
    return {
      side: me,
      title: me === 'defender' && !combat.strikes.slice(0, index).some((x) => x.side === me) ? t(`${names[me]} counterattacks`, `${names[me]} contraataca`) : t(`${names[me]} attacks`, `${names[me]} ataca`),
      damage: s.damage,
      tags: [
        s.potent !== undefined ? 'Potent Follow' : s.followUp ? t('Follow-up', 'Ataque doble') : '',
        s.hit === 2 ? t('Second hit', 'Segundo golpe') : '',
        s.offensiveSpecial ? specialName(me) : '',
        s.defensiveSpecial ? specialName(foe) : '',
        s.miracle ? 'Miracle' : '',
      ].filter(Boolean),
      rows: damageRows(index),
      changes,
    };
  }

  // ── Después del combate ────────────────────────────────────────────────

  function afterOf(side: Side): Fact[] {
    const r = result[side];
    const by = (type: string) => r.afterCombat.filter((p) => p.type === type);
    const statText = (stats: Readonly<Partial<Record<CombatStatKey, number>>> | undefined, sign: '+' | '−') =>
      COMBAT_STAT_KEYS.flatMap((k) => (stats?.[k] ? [`${STAT[k]} ${sign}${stats[k]}`] : [])).join(', ');
    const status = (id: string | undefined) => (id === undefined ? '' : (lookups.statusName?.(id) ?? id));
    const hp = [...by('damage').map((p) => `−${p.amount} ${origin(p.from, side)}`), ...by('heal').map((p) => `+${p.amount} ${origin(p.from, side)}`)];
    if (by('damage').length > 0 && r.skills.nullifyOutOfCombatDamage) hp.push(t(`No damage outside combat: ${givenBy(side, 'no-damage-after-combat')}`, `Sin daño fuera del combate: ${givenBy(side, 'no-damage-after-combat')}`));
    if (by('heal').length > 0 && r.skills.healingPrevented.after) hp.push(t(`Cannot heal: ${givenBy(side, 'healing-prevented')}`, `No puede curarse: ${givenBy(side, 'healing-prevented')}`));
    const change = (type: string) => total(by(type).map((p) => ({ amount: p.amount ?? 0 })));
    if (by('heal').length > 0 && !r.skills.healingPrevented.after && r.hpFinal === r.maxHp && r.hpAfterCombat + change('heal') - change('damage') > r.maxHp) hp.push(atMaxHp());
    const counted = combat[side].specialCount;
    const count = [...by('special-count').map((p) => `${signed(p.amount ?? 0)} ${origin(p.from, side)}`)];
    const same = (label: string, list: ReturnType<typeof by>, text: (p: (typeof list)[number]) => string): Fact[] => {
      const groups = new Map<string, string[]>();
      for (const p of list) groups.set(text(p), [...(groups.get(text(p)) ?? []), origin(p.from, side)]);
      return [...groups].map(([value, from]) => ({ label, value, why: [unique(from).join(', ')] }));
    };
    return [
      ...(hp.length > 0 ? [{ label: 'HP', value: `${r.hpAfterCombat} → ${r.hpFinal}`, why: hp }] : []),
      ...(count.length > 0 || (counted !== null && r.specialCountEnd !== counted) ? [{ label: 'Special', value: `${counted} → ${r.specialCountEnd}`, why: count }] : []),
      ...same(t('Bonus', 'Bonus'), by('stat-bonus'), (p) => statText(p.stats, '+')),
      ...same(t('Penalty', 'Penalización'), by('stat-penalty'), (p) => statText(p.stats, '−')),
      ...same(t('Receives', 'Recibe'), by('inflict-status'), (p) => status(p.status)),
      ...same(t('Loses', 'Pierde'), by('remove-status'), (p) => status(p.status)),
    ];
  }

  /** Skills y estados que actuaron en este combate. */
  function activeOf(side: Side): Fact[] {
    const s = result[side].skills;
    const silenced = s.allySkillsDisabled ? givenBy(side, 'ally-skills-disabled') : '';
    return [
      { label: 'Skills', value: '', why: s.activeSkills.map((id) => mark(effectName(id))) },
      { label: t('Status effects', 'Estados'), value: '', why: s.activeStatuses.map((id) => mark(lookups.statusName?.(id) ?? id)) },
      { label: t('From allies', 'De sus aliados'), value: '', why: s.activeAuras.map((id) => mark(effectName(id))) },
      { label: t('Its allies’ skills do not count', 'Las skills de sus aliados no cuentan'), value: '', why: silenced ? [silenced] : [] },
    ].filter((x) => x.why.length > 0);
  }

  return {
    names,
    attackSteps,
    cutShortBy,
    orderRows,
    specialOf,
    statsOf,
    areaRows,
    beginsOf,
    beginsHealer,
    hits: () => combat.strikes.map((_, i) => hitOf(i)),
    afterOf,
    activeOf,
  };
}
