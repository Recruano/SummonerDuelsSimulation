/**
 * Treinta skills populares de Summoner Duels. Cada caso dice qué cambia la skill en una situación concreta,
 * calculado a mano con el texto de su página en la wiki (consultada ese día).
 * Las que cambian golpes se prueban además en team-battles.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { specialDamage, type SpecialDamageContext } from '../../src/engine/combat/specials';
import { resolveAreaModifiers, resolveSkills, type SkillSide } from '../../src/engine/skills/resolve';
import type { NearbyUnit, SkillData } from '../../src/engine/types';
import { skill } from './fixtures';
import { all, check, data, foe, side, special, st, STATS } from './skill-check';

const IDS = [
  'archrival', 'logic', 'gust', 'shatter-slash', 'nimble-beast', 'sturdy-beast', 'dragons-roar',
  'atk-spd-aria', 'atk-spd-excel', 'swift-specter', 'blue-skies-4', 'blue-sky-gust', 'd-bonus-doubler', 'certain-blow',
  'pair-up-4', 'speedtaker-4', 'a-s-taker-burst', 'slick-fighter-4', 'atk-res-havoc', 'spd-res-shackle', 'full-disarm', 'impetus-guard',
  'a-d-far-save-3', 'a-d-briar-f-save', 'pulse-up-ploy', 'shadow-shift-4', 'a-s-incite-hone', 'odd-spd-wave-4', 'thunder-specter', 'dream-deliverer',
];
const near = (distance: number, n = 1, more: Partial<NearbyUnit> = {}): NearbyUnit[] => Array.from({ length: n }, () => ({ distance, ...more }));

/** Daño extra del Special (en centésimas) con los stats finales de los dos. */
function extra(unit: SkillSide, rival: SkillSide): number {
  const { attacker, defender } = resolveSkills(unit, rival);
  const effect = attacker.special;
  if (effect?.trigger !== 'offensive' || !effect.damage) throw new Error('no es un Special ofensivo');
  const ctx: SpecialDamageContext = { baseDamage: 0, unitStats: attacker.stats, foeStats: defender.stats, foeMitigation: 0, unitMaxHp: 40, unitHp: 40 };
  return specialDamage(effect.damage, ctx);
}

it('están las 30, con efecto en combate salvo Pulse Up: Ploy, que solo actúa en el mapa', () => {
  const found = IDS.map((id) => data.skillsById.get(id)!);
  expect(found.every(Boolean)).toBe(true);
  expect(found.filter((s: SkillData) => s.effects.every((b) => b.when === 'on-map' || b.when === 'always')).map((s) => s.id)).toEqual(['pulse-up-ploy']);
  expect(skill('pulse-up-ploy').effects).toHaveLength(2);
});

describe('Specials populares', () => {
  it('Archrival: el mayor Atk de los dos al 70 %, u 80 % con ventaja de color', () => {
    const base = { 'reduce%': ['first-attack 40'] };
    check(side(['archrival']), foe(), { unit: base, foe: { carga: [-1, -1] } });
    check(side(['archrival'], { weapon: 'green-axe' }), foe(), {
      unit: { ...base, contador: ['unit-first-attack -2'] },
      foe: { carga: [-1, -1], contador: ['foe-first-attack 2'] },
    });
    const strong = { stats: { ...STATS, atk: 57 } };
    expect(extra(side(['archrival']), foe())).toBe(2800);
    expect(extra(side(['archrival']), foe(strong))).toBe(3990);
    expect(extra(side(['archrival'], strong), foe())).toBe(3990);
    // 80 % de 57 = 45,6: el 70 % y el 10 % se suman antes de redondear.
    expect(extra(side(['archrival'], { weapon: 'green-axe' }), foe(strong))).toBe(4560);
  });

  it('Logic: 70 % del Atk, u 80 % si el rival tiene una penalización', () => {
    check(side(['logic']), foe(), { unit: { 'reduce%': ['all 40'] } });
    check(side(['logic']), foe(), {}, { defends: true });
    const weak = foe({ statuses: st('gravity') });
    check(side(['logic']), weak, { unit: { 'reduce%': ['all 40'], contador: ['unit-first-attack -1'] } });
    check(side(['logic']), weak, {}, { defends: true });
    expect(extra(side(['logic']), foe())).toBe(2800);
    expect(extra(side(['logic']), weak)).toBe(3200);
    // Una penalización de stats también cuenta.
    expect(extra(side(['logic']), foe({ penalties: { def: 5 } }))).toBe(3200);
  });

  it('Gust y Dragon’s Roar: una vez, con el stat ≥ el del rival − 4', () => {
    const once = { unit: { 'reduce%': ['either-special-ready 40 x1'] } };
    for (const [id, stat, amount] of [['gust', 'spd', 1500], ['dragons-roar', 'res', 800]] as const) {
      const more = (n: number) => foe({ stats: { ...STATS, [stat]: STATS[stat] + n } });
      check(side([id]), more(4), once);
      check(side([id]), more(5), {});
      expect(extra(side([id]), foe())).toBe(amount);
    }
  });

  it('Nimble Beast y Sturdy Beast: 50 % transformada; si no, 40 %', () => {
    const once = { unit: { 'reduce%': ['either-special-ready 40 x1'] } };
    for (const [id, stat, plain, big] of [['nimble-beast', 'spd', 1200, 1500], ['sturdy-beast', 'def', 800, 1000]] as const) {
      const fast = foe({ stats: { ...STATS, [stat]: STATS[stat] + 5 } });
      check(side([id]), foe(), once);
      check(side([id]), fast, {});
      check(side([id], { flags: ['transformed'] }), fast, once);
      expect(extra(side([id]), foe())).toBe(plain);
      expect(extra(side([id], { flags: ['transformed'] }), foe())).toBe(big);
    }
  });

  it('Shatter Slash: la mayor penalización de cada stat entre el rival y los suyos a 2 casillas', () => {
    const allies = [...near(2, 1, { penalties: { atk: 7 } }), ...near(3, 1, { penalties: { def: 9 } })];
    check(side(['shatter-slash']), foe({ penalties: { atk: 3, def: 5, spd: 6 }, allies }), {
      unit: { 'reduce%': ['first-attack 40'] },
      foe: { stats: [-7, 0, -5, 0] },
    });
    expect(extra(side(['shatter-slash']), foe())).toBe(2400);
    expect(extra(side(['shatter-slash'], { stats: { ...STATS, def: 35 } }), foe())).toBe(2800);
  });
});

describe('skills A populares', () => {
  it('Atk/Spd Aria: con el cooldown máximo', () => {
    const sp = special('offensive', 4);
    const on = { unit: { stats: [11, 11, 0, 0], daño: ['attacker-special 20'] } };
    check(side(['atk-spd-aria'], sp), foe(), on);
    check(side(['atk-spd-aria'], sp), foe(), {}, { defends: true });
    check(side(['atk-spd-aria'], { ...sp, allies: near(3) }), foe(), on, { defends: true });
    const allies = [{ distance: 1, statuses: ['dual-strike'] }];
    check(side(['atk-spd-aria'], { ...sp, allies, statuses: st('dual-strike') }), foe(), {
      unit: { stats: [11, 11, 0, 0], daño: ['attacker-special 12'], dosVeces: true },
    });
  });

  it('Atk/Spd Excel: X = casillas (máximo 4)', () => {
    const unit = side(['atk-spd-excel']);
    check(unit, foe(), {});
    check(unit, foe(), { unit: { stats: [8, 8, 0, 0], reduce: ['attacker-special 6', 'all 6'] } }, { moved: 2 });
    check(unit, foe(), { unit: { stats: [10, 10, 0, 0], reduce: ['attacker-special 12', 'all 12'] } }, { moved: 6 });
    check(unit, foe(), { unit: { stats: [9, 9, 0, 0], reduce: ['attacker-special 9'] } }, { moved: 3, defends: true });
  });

  it('Swift Specter: las dos condiciones suman', () => {
    check(side(['swift-specter']), foe(), { unit: { stats: [9, 9, 0, 0], daño: ['all 7'] } });
    check(side(['swift-specter'], { hp: 9 }), foe(), {});
    check(side(['swift-specter'], { hp: 9, allies: near(3) }), foe(), { unit: { stats: [9, 9, 0, 0], daño: ['all 7'] } });
    check(side(['swift-specter'], { allies: near(3) }), foe(), { unit: { stats: [12, 12, 0, 0], daño: ['all 7'] } });
  });

  it('Blue Skies 4: 2 + 2 por aliado a 3 filas o columnas (máximo 8)', () => {
    const on = (x: number) => ({ unit: { stats: [8, 8, 0, 0], daño: [`all ${x}`], reduce: [`first-attack ${x}`] } });
    check(side(['blue-skies-4']), foe(), on(2));
    check(side(['blue-skies-4'], { allies: near(1, 2) }), foe(), on(6));
    check(side(['blue-skies-4'], { allies: near(1, 4) }), foe(), on(8));
    check(side(['blue-skies-4'], { allies: near(4, 1, { rowsColumns: 1 }) }), foe(), {}, { defends: true });
    check(side(['blue-skies-4'], { allies: near(2) }), foe(), on(4), { defends: true });
  });

  it('Blue-Sky Gust: 4 y 3 por aliado a 3 filas o columnas (máximo 3 aliados)', () => {
    const on = (x: number) => ({ unit: { stats: [10, 10, 0, 0], daño: [`all ${x * 4}`], reduce: [`first-attack ${x * 3}`] } });
    check(side(['blue-sky-gust'], { allies: near(4, 1, { rowsColumns: 1 }) }), foe(), on(1), { defends: true });
    check(side(['blue-sky-gust'], { allies: near(4, 1, { rowsColumns: 5 }) }), foe(), {}, { defends: true });
    check(side(['blue-sky-gust'], { allies: near(1, 4) }), foe(), on(3));
  });

  it('D Bonus Doubler: el mayor bonus de cada stat, a 2 casillas o menos', () => {
    const allies = [...near(2, 1, { bonuses: { atk: 4, spd: 5 } }), ...near(3, 1, { bonuses: { res: 6 } })];
    check(side(['d-bonus-doubler'], { bonuses: { atk: 6, def: 3 }, allies }), foe(), { unit: { stats: [6, 5, 3, 0], contraataque: true } });
  });

  it('Certain Blow: 60 % de la mayor suma de penalizaciones', () => {
    // 60 % de 21 = 12,6 → 12.
    const on = (x: number) => ({ stats: [10, 10, 10, 0], daño: [`all ${x}`], reduce: ['first-attack 7'] });
    const rival = foe({ penalties: { atk: 7, spd: 7 }, allies: near(2, 1, { penalties: { atk: 7, def: 7, res: 7 } }) });
    check(side(['certain-blow']), rival, { unit: on(12) });
    check(side(['certain-blow']), rival, {}, { defends: true });
    check(side(['certain-blow'], { bonuses: { res: 1 } }), rival, { unit: on(12) }, { defends: true });
  });
});

describe('skills B populares', () => {
  it('Pair Up 4: con un aliado cerca; más si el rival ataca dos veces o inicia', () => {
    const pen = { stats: [-4, -4, 0, 0], diferencia: 10 };
    const unit = side(['pair-up-4'], { allies: near(3), penalties: { def: 5 } });
    const on = (...reduce: string[]) => ({ stats: [0, 0, 5, 0], daño: ['all 15'], reduce });
    check(side(['pair-up-4'], { allies: near(4) }), foe(), {});
    check(unit, foe(), { unit: on('all 10'), foe: pen });
    check(unit, foe(), { unit: on('all 10', 'all 2'), foe: pen }, { defends: true });
    check(unit, foe({ weapon: 'blue-tome', range: 2 }), { unit: on('all 10', 'all 4'), foe: pen }, { defends: true });
    const twice = foe({ statuses: st('dual-strike'), allies: near(1, 1, { statuses: ['dual-strike'] }) });
    check(unit, twice, { unit: on('all 10', 'all 7', 'all 2'), foe: { ...pen, dosVeces: true } }, { defends: true });
  });

  it('Speedtaker 4 y A/S Taker Burst: anulan sus penalizaciones y Guard', () => {
    const weak = { penalties: { atk: 5, spd: 5 }, statuses: st('guard') };
    const pen = { stats: [0, -4, -4, 0] };
    // 20 % de 30 + 5 = 7.
    check(side(['speedtaker-4'], weak), foe(), { unit: { stats: [0, 5, 0, 0], daño: ['all 7'] }, foe: pen });
    check(side(['a-s-taker-burst'], weak), foe(), {
      unit: { stats: [5, 5, 0, 0], daño: ['all 7'], reduce: ['all 7'], contador: ['unit-first-attack -1'] },
      foe: pen,
    });
  });

  it('Slick Fighter 4: si inicia el rival o con 25 % de HP o más', () => {
    const on = { unit: { stats: [0, 0, 5, 0], daño: ['all 5'], reduce: ['all 5'], garantizado: 1 }, foe: { stats: [-5, 0, 0, 0] } };
    const unit = (hp: number) => side(['slick-fighter-4'], { hp, penalties: { def: 5 } });
    check(unit(10), foe(), on);
    check(unit(9), foe(), {});
    check(unit(9), foe(), on, { defends: true });
  });

  it('Atk/Res Havoc y Spd/Res Shackle', () => {
    check(side(['atk-res-havoc']), foe(), { unit: { daño: ['all 4'] }, foe: { stats: [-4, 0, 0, -4] } });
    const pen = { stats: [0, -4, 0, -4] };
    check(side(['spd-res-shackle']), foe({ penalties: { atk: 7 } }), { unit: { daño: ['all 7'] }, foe: pen });
    check(side(['spd-res-shackle']), foe({ statuses: st('gravity', 'stall') }), { unit: { daño: ['all 11'] }, foe: pen });
    const five = st('gravity', 'stall', 'isolation', 'undefended', 'false-start');
    check(side(['spd-res-shackle']), foe({ statuses: five }), { unit: { daño: ['all 15'] }, foe: pen });
  });

  it('Full Disarm: 4 + 2 por efecto (Bonus propios y Penalty del rival), máximo 12', () => {
    const pen = (x: number) => ({ foe: { stats: [0, -x, -x, 0] } });
    check(side(['full-disarm'], { bonuses: { atk: 6 } }), foe(), pen(4));
    check(side(['full-disarm'], { statuses: st('canto-1') }), foe({ statuses: st('gravity') }), pen(8));
    check(side(['full-disarm'], { statuses: st('canto-1', 'charge', 'guard') }), foe({ statuses: st('gravity', 'stall', 'isolation') }), pen(12));
  });

  it('Impetus Guard: solo si quien inicia se movió', () => {
    const ready = special('offensive');
    const unit = side(['impetus-guard'], ready);
    const pen = { stats: [0, -4, -4, -4], carga: [-1, -1] };
    check(unit, foe(ready), {});
    check(unit, foe(ready), {
      unit: { daño: ['all 10'], reduce: ['all 10'], contador: ['unit-first-attack -1'] },
      foe: { ...pen, contador: ['unit-first-attack 1'] },
    }, { moved: 2 });
    // 3 casillas: contador −2. Un rival con Special defensivo no recibe el +1.
    check(unit, foe(special('defensive')), {
      unit: { daño: ['all 15'], reduce: ['all 10'], contador: ['unit-first-attack -1', 'unit-first-attack -1'] },
      foe: pen,
    }, { moved: 3 });
    check(unit, foe(ready), { unit: { daño: ['all 20'], reduce: ['all 10'] }, foe: pen }, { moved: 5, defends: true });
    // Con Special de área: el contador baja antes del área, y el daño extra también suma en ella.
    const area = side(['impetus-guard'], special('before-combat'));
    const at = (spacesMoved: number) => resolveAreaModifiers(area, foe(), { spacesMoved });
    expect([at(0).countChange, at(1).countChange, at(3).countChange]).toEqual([0, -1, -2]);
    expect(at(1).boosts).toEqual([500]);
  });
});

describe('skills C populares', () => {
  it('Save: A/D Far Save 3 solo con Savior; A/D Briar F Save contra alcance 2', () => {
    check(side(['a-d-far-save-3']), foe(), {}, { defends: true });
    check(side(['a-d-far-save-3'], { flags: ['savior'] }), foe(), { unit: { stats: [4, 0, 4, 0] } }, { defends: true });
    const mage = foe({ weapon: 'blue-tome', range: 2 });
    check(side(['a-d-briar-f-save']), foe(), {}, { defends: true });
    check(side(['a-d-briar-f-save']), mage, { unit: { stats: [4, 0, 4, 0], reduce: ['first-attack 5'] } }, { defends: true });
    expect(resolveSkills(mage, side(['a-d-briar-f-save'])).defender.damage.damageFromReduction).toEqual([{ from: 'first-attack', percent: 40 }]);
  });

  it('Shadow Shift 4 y Dream Deliverer: con un aliado a 3 casillas o menos', () => {
    check(side(['shadow-shift-4'], { allies: near(3) }), foe(), { unit: { stats: all(3), después: ['heal 7'] } });
    check(side(['shadow-shift-4'], { allies: near(4) }), foe(), {});
    check(side(['dream-deliverer'], { allies: near(3) }), foe(), { unit: { stats: [0, 0, 4, 4] }, foe: { carga: [-1, -1] } });
    check(side(['dream-deliverer']), foe(), {});
  });

  it('A/S Incite Hone: 2 + aliados con Incited, sin contarse (máximo 5)', () => {
    const incited = (n: number) => near(5, n, { statuses: ['incited'] });
    check(side(['a-s-incite-hone'], { statuses: st('incited') }), foe(), { unit: { stats: [2, 2, 0, 0] } });
    check(side(['a-s-incite-hone'], { allies: [...incited(2), ...near(1)] }), foe(), { unit: { stats: [4, 4, 0, 0] } });
    check(side(['a-s-incite-hone'], { allies: incited(4) }), foe(), { unit: { stats: [5, 5, 0, 0] } });
  });

  it('Odd Spd Wave 4: Spd +6 solo en turnos impares', () => {
    for (const turn of [1, 3, 5]) check(side(['odd-spd-wave-4']), foe(), { unit: { stats: [0, 6, 0, 0] } }, { turn });
    for (const turn of [2, 4]) check(side(['odd-spd-wave-4']), foe(), {}, { turn });
  });

  it('Thunder Specter: 2 por casilla (máximo 6), inicie quien inicie', () => {
    const more = { daño: ['all 5'], reduce: ['first-attack 5'] };
    check(side(['thunder-specter']), foe(), { unit: more });
    check(side(['thunder-specter']), foe(), { unit: { ...more, stats: all(4) } }, { moved: 2 });
    check(side(['thunder-specter']), foe(), { unit: { ...more, stats: all(6) } }, { moved: 4, defends: true });
  });
});
