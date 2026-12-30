/**
 * Reglas que se corrigieron comparando con el juego, una por una y con los números del juego donde los
 * hay. Las reglas, en docs/mecanicas/combate.md §3, §7, §8 y §10, estados.md, stats.md §7 y summoner-duels.md §2.
 */
import { describe, expect, it } from 'vitest';
import assists from '../../data/effects/assists.json';
import bSkills from '../../data/effects/b.json';
import specials from '../../data/effects/specials.json';
import { areaSpecialDamage, matchMoves, unitStats, type SkillData, type SkillEffectBlock, type Square, type UnitChange } from '../../src/engine';
import { runBattle } from '../../src/engine/battle';
import { simulateCombat, type CombatInput } from '../../src/engine/combat/simulate';
import { computeHit } from '../../src/engine/damage';
import { resolveSkills } from '../../src/engine/skills/resolve';
import { ALFONSE, fighter, skill } from './fixtures';
import { adjust, at, combat, move, on, over, passive, run, setUp } from './map-setup';
import { STATS, changes, check, foe, side, st } from './skill-check';

describe('daño de un golpe', () => {
  it('cada efecto de daño extra o de reducción se redondea por separado: 19 + 16 = 35, no 36', () => {
    // 20 % de 99 = 19,8 y 20 % de 81 = 16,2. Sumados con decimales serían 36.
    const extra = (id: string, stat: string) => combat(id, { then: [{ type: 'damage-boost', amount: { terms: [{ stat, percent: 20 }] } }, { type: 'flat-damage-reduction', amount: { terms: [{ stat, percent: 20 }] } }] });
    const unit = side([extra('una', 'atk'), extra('otra', 'spd')], { stats: { ...STATS, atk: 99, spd: 81 } });
    check(unit, foe(), { unit: { daño: ['all 19', 'all 16'], reduce: ['all 19', 'all 16'] } });
  });

  it('Potent Follow: el % va después de las reducciones y antes del tope', () => {
    // 110 → −40 % = 66 → −40 = 26 → 50 % = 13. Si el % fuera lo primero, 0.
    const hit = { atk: 110, defense: 0, percentReductions: [40], fixedReduction: [4000], potentPercent: 50 };
    expect(computeHit(hit).damage).toBe(13);
    expect(computeHit({ ...hit, damageCap: 1 }).damage).toBe(1);
  });
});

describe('"primer ataque" y "siguiente ataque" contra quien ataca dos veces', () => {
  const S = { atk: 50, spd: 30, def: 30, res: 30 };
  /** El atacante pega dos veces de 20 y el defensor contraataca con 10. */
  const twice = (defender: Partial<CombatInput['defender']>) =>
    simulateCombat({
      attacker: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: S, attacksTwice: true },
      defender: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: { ...S, atk: 40 }, ...defender },
    }).strikes.map((s) => `${s.side[0]}${s.damage}`);

  it('sin aclaración en el texto, el primer ataque es solo el primer golpe; con ella, los dos', () => {
    expect(twice({ damage: { percentReductions: [{ on: 'first-strike', percent: 50 }] } })).toEqual(['a10', 'a20', 'd10']);
    expect(twice({ damage: { percentReductions: [{ on: 'first-attack', percent: 50 }] } })).toEqual(['a10', 'a10', 'd10']);
  });

  it('Counter Roar 3 solo mira el primer golpe; Slashing Earth, los dos', () => {
    const reduced = (effects: unknown) => changes(resolveSkills(foe(), side([passive('ella', effects as SkillEffectBlock[])])).defender, STATS)['reduce%'];
    expect(reduced(bSkills['counter-roar-3'].effects)).toEqual(['first-strike 30']);
    expect(reduced(specials['slashing-earth'].effects.filter((b) => b.when === 'during-combat'))).toEqual(['first-attack 40']);
  });

  it('A/D Briar F Save: su siguiente ataque suma el 40 % de un solo golpe del primer ataque, no de los dos ni de los del doble', () => {
    const save = { damage: { damageFromReduction: [{ from: 'first-attack' as const, percent: 40 }] } };
    // 40 % de 20 = 8: el daño que vuelve de un golpe y de otro no se suma (visto en el juego con Reflex).
    expect(twice(save)).toEqual(['a20', 'a20', 'd18']);
    // Con Desperation y doble recibe 80 antes de contraatacar: sigue contando solo uno de los dos primeros.
    const all4 = simulateCombat({
      attacker: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: { ...S, spd: 35 }, attacksTwice: true, desperation: true },
      defender: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: { ...S, atk: 40 }, ...save },
    });
    expect(all4.strikes.map((s) => s.damage)).toEqual([20, 20, 20, 20, 18]);
  });
});

describe('stats "fantasma": cuentan al comparar dos unidades, también para el dueño de un aura y en el mapa', () => {
  /** Como Phantom Res 3. */
  const PHANTOM = combat('fantasma', { then: [{ type: 'phantom-stat', stats: { res: 10 } }] });

  it('el aura de una aliada compara con su Res más el Phantom', () => {
    // Detect Aerial: rivales con menos Res que su dueña. 20 = 20, pero 20 + 10 > 20.
    const owner = (...more: SkillData[]) => ({ allies: [{ distance: 9, skills: [skill('a-r-detect-aerial'), ...more], stats: { res: 20 } }] });
    check(side([], owner()), foe(), {});
    check(side([], owner(PHANTOM)), foe(), { unit: { daño: ['all 10'] }, foe: { stats: [-5, 0, 0, -5] } });
  });

  it('contra un número fijo no cuenta', () => {
    const over25 = (value: object) => combat('mira', { if: { type: 'compare', left: { terms: [{ stat: 'res', who: 'unit' }] }, op: '>', right: value }, then: [{ type: 'damage-boost', amount: 5 }] });
    const hits = (value: object) => changes(resolveSkills(side([over25(value), PHANTOM]), foe()).attacker, STATS)['daño'];
    expect(hits({ base: 25, terms: [] })).toBeUndefined();
    expect(hits({ base: 5, terms: [{ stat: 'res', who: 'foe' }] })).toEqual(['all 5']);
  });

  it('en el mapa, "rivales con menos Res" cuenta el Phantom de quien pone el efecto y el del rival', () => {
    const smoke = on('humo', 'start-of-turn', [{ type: 'inflict-status', target: { who: 'foes', within: 20, statIs: { key: 'res', op: '<' } }, status: 'exposure' }]);
    const exposed = (own: SkillData[], theirs: SkillData[]) => at(setUp([{ skills: [smoke, ...own] }], [{ skills: theirs }]), 'red-0').statuses;
    expect(exposed([], [])).toEqual([]);
    expect(exposed([PHANTOM], [])).toEqual(['exposure']);
    expect(exposed([PHANTOM], [PHANTOM])).toEqual([]);
  });
});

describe('estados', () => {
  it('Stall no afecta a Gallop, que da 2 casillas de más', () => {
    const m = setUp([{ at: 'd4' }]);
    const far = (to: Square, ...statuses: string[]) => matchMoves(m, run(m, [adjust({ unit: 'blue-0', statuses })]), 'blue-0').has(to);
    expect(far('d8', 'gallop', 'stall')).toBe(true);
    expect(far('d6', 'mobility-increased', 'stall')).toBe(false);
  });

  it('Exposure también suma +10 al daño del Special de área', () => {
    const area = (statuses: string[]) => {
      const target = fighter(ALFONSE, ['silver-sword-plus'], { statuses: st(...statuses) });
      return areaSpecialDamage(fighter(ALFONSE, ['silver-sword-plus', 'blazing-flame'], { specialCount: 0 }), target);
    };
    expect(area(['exposure'])! - area([])!).toBe(10);
  });

  it('Anathema llega a 3 casillas de verdad, no al alcance del arma', () => {
    const unit = side([], { statuses: st('anathema') });
    const lowered = (spacesApart?: number) => changes(resolveSkills(unit, foe(), { turn: 1, spacesMoved: 0, ...(spacesApart !== undefined && { spacesApart }) }).defender, STATS).stats;
    expect([lowered(), lowered(3), lowered(4)]).toEqual([[0, -4, -4, -4], [0, -4, -4, -4], undefined]);
  });
});

describe('alcance de las asistencias', () => {
  it('Ice Lock+ llega a 2 casillas, no a 1, y Foul Play cambia el sitio con un aliado a 3', () => {
    const helps = (id: 'ice-lock-plus' | 'foul-play', ally: Square) => {
      const assist = { ...skill('swap'), id, effects: assists[id].effects } as unknown as SkillData;
      const m = setUp([{ at: 'a5', skills: [assist] }, { at: ally }]);
      return () => run(m, [{ type: 'assist', unit: 'blue-0', to: 'a5', target: 'blue-1' }]);
    };
    expect(helps('ice-lock-plus', 'c5')).not.toThrow();
    expect(helps('ice-lock-plus', 'b5')).toThrow('no está a 2 casillas');
    expect(helps('foul-play', 'd5')().units['blue-0']!.square).toBe('d5');
    expect(helps('foul-play', 'd5')().units['blue-1']!.square).toBe('a5');
  });
});

describe('"su ataque puede activar su Special"', () => {
  it('cuenta también los Specials de área: Awakening Voice sube el contador de Dark Inferno', () => {
    const effects = [{ when: 'during-combat', if: { type: 'special-trigger', who: 'foe', trigger: 'attack' }, then: [{ type: 'special-count', target: 'foe', change: 1, before: 'foe-first-attack' }] }] as SkillEffectBlock[];
    const count = (trigger: 'before-combat' | 'offensive' | 'defensive' | 'miracle') => resolveSkills(foe({ special: { trigger, maxCooldown: 3, baseCooldown: 3 } }), side([passive('ella', effects)])).attacker.specialCountChanges?.length ?? 0;
    expect([count('before-combat'), count('offensive'), count('defensive'), count('miracle')]).toEqual([1, 1, 0, 0]);
  });
});

describe('Great Talent de quien asiste', () => {
  it('compara con las penalizaciones que aún tiene; luego se le quitan', () => {
    // El aliado tiene 9 de Atk más: con −7 le faltan 16 y no llega al margen de 10; en Spd, sin penalización, sí.
    const m = setUp([{ at: 'a1', skills: ['swap', 'instruct-4'] }, { at: 'b1' }]);
    const start = run(m, [adjust({ unit: 'blue-0', penalties: { atk: 7 }, greatTalent: { atk: 0, spd: 0 } }, { unit: 'blue-1', bonuses: { atk: 9, spd: 9 }, greatTalent: { atk: 0, spd: 0 } })]);
    const after = run(m, [{ type: 'assist', unit: 'blue-0', to: 'a1', target: 'blue-1' }], start);
    expect(at(m, 'blue-1', after).greatTalent).toMatchObject({ atk: 0, spd: 3 });
    expect(at(m, 'blue-0', after).penalties).toEqual({});
  });
});

describe('acabar el turno', () => {
  // red-0 aún no había actuado cuando su equipo acaba el turno.
  const weak: UnitChange = { unit: 'red-0', penalties: { def: 7 }, statuses: ['exposure', 'air-orders'] };

  it('quita en ese momento las penalizaciones de quien aún podía actuar, no sus Bonus', () => {
    const m = setUp([]);
    const before = run(m, [adjust(weak), move('blue-0', 'a2')]);
    expect(at(m, 'red-0', before)).toMatchObject({ penalties: { def: 7 }, statuses: ['exposure', 'air-orders'], acted: false });
    const after = run(m, [over], before);
    expect(at(m, 'red-0', after)).toMatchObject({ penalties: {}, statuses: ['air-orders'], acted: true });
    // Los del otro equipo, igual que estaban.
    expect(at(m, 'blue-1', after).acted).toBe(false);
  });

  it('a quien ya había actuado no se le quitan, y las que llegan después se quedan hasta el turno siguiente', () => {
    const smoke = on('humo', 'after-acting', [{ type: 'inflict-status', target: { who: 'foes', within: 20 }, status: 'discord' }]);
    const m = setUp([{}, { skills: [smoke] }]);
    const s = run(m, [move('blue-0', 'a2'), move('red-1', 'g9'), adjust({ unit: 'red-1', statuses: ['exposure'] }), move('blue-2', 'c2'), over, move('blue-1', 'b2')]);
    expect(at(m, 'red-0', s).statuses).toEqual(['discord']);
    expect([...at(m, 'red-1', s).statuses].sort()).toEqual(['discord', 'exposure']);
  });
});

describe('tope de 99 fuera del combate (la página "Bonuses" de la wiki)', () => {
  const m = setUp([]);
  const own = unitStats(m, m.start, 'blue-0').atk;
  const shown = (greatTalent: number, bonus: number, penalty = 0) =>
    unitStats(m, run(m, [adjust({ unit: 'blue-0', greatTalent: { atk: greatTalent }, bonuses: { atk: bonus }, penalties: { atk: penalty } })]), 'blue-0').atk;

  it('ni el Great Talent ni los bonus pasan de 99', () => {
    expect(shown(90 - own, 6)).toBe(96);
    expect(shown(91 + 5 - own, 7)).toBe(99);
    expect(shown(200, 0)).toBe(99);
  });

  it('lo que suma el combate va encima y ya no tiene tope', () => {
    const plus = combat('sube', { then: [{ type: 'stat-boost', stats: { atk: 38 } }] });
    const r = runBattle({ ...fighter(ALFONSE, ['silver-sword-plus'], { greatTalent: { atk: 200 } }), skills: [skill('silver-sword-plus'), plus] }, fighter(ALFONSE, ['silver-sword-plus']));
    expect(r.attacker.combatStats.atk).toBe(137);
  });
});
