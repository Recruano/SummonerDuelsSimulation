/**
 * Lo del combate que corrigió el segundo repaso contra la wiki (sus plantillas de notas y las notas propias de
 * cada skill) y lo visto en tráileres. Reglas en docs/mecanicas/combate.md §3, §8 a §10 y estados.md §5.
 */
import { describe, expect, it } from 'vitest';
import { areaSpecialDamage, heroStats, runBattle, visibleStats, type SkillData } from '../../src/engine';
import type { BattleUnit } from '../../src/engine/battle';
import { simulateCombat, type CombatInput } from '../../src/engine/combat/simulate';
import { resolveSkills } from '../../src/engine/skills/resolve';
import { ctx } from '../golden/gameData';
import { ALFONSE, fighter, neutralBuild, unit } from './fixtures';
import { combat, passive } from './map-setup';
import { STATS, changes, foe, side, special, st } from './skill-check';

/** Una skill con todos sus efectos, también las que no están escritas a mano. */
const real = (id: string, slot = 'a'): SkillData => {
  const build = { ...neutralBuild(ALFONSE), skills: { [slot]: id } };
  return ctx.lookup.hero(build).skills[0]!;
};
type Extra = Parameters<typeof fighter>[2];

describe('Special de área y Panic', () => {
  const area = (own: string[], target: Extra & { ids?: string[] } = {}, bonuses = {}) => {
    const { ids = [], ...rest } = target;
    const attacker: BattleUnit = fighter(ALFONSE, ['silver-sword-plus', 'blazing-flame'], { specialCount: 0, bonuses, statuses: st(...own) });
    return areaSpecialDamage(attacker, fighter(ALFONSE, ['silver-sword-plus'], { ...rest, statuses: st(...ids) }))!;
  };

  it('Dominance cuenta los bonus del rival que Panic convierte en penalizaciones, salvo con Null Panic', () => {
    const target = (...ids: string[]) => ({ bonuses: { atk: 6, spd: 6 }, ids });
    const extra = (...ids: string[]) => area(['dominance'], target(...ids)) - area([], target(...ids));
    expect([extra(), extra('panic'), extra('panic', 'null-panic')]).toEqual([0, 12, 0]);
  });

  it('Treachery no cuenta los bonus propios que Panic tiene invertidos', () => {
    const extra = (...ids: string[]) => area(['treachery', ...ids], {}, { spd: 6 }) - area(ids, {}, { spd: 6 });
    expect([extra(), extra('panic'), extra('panic', 'null-panic')]).toEqual([6, 0, 6]);
  });

  it('Mystic Boost anula "usa la menor entre Def y Res" también en el área', () => {
    const hit = (...skills: SkillData[]) =>
      areaSpecialDamage(fighter(ALFONSE, ['silver-sword-plus', 'blazing-flame'], { specialCount: 0, statuses: st('hexblade') }), fighter(ALFONSE, ['silver-sword-plus', ...skills]))!;
    const plain = areaSpecialDamage(fighter(ALFONSE, ['silver-sword-plus', 'blazing-flame'], { specialCount: 0 }), fighter(ALFONSE, ['silver-sword-plus']))!;
    expect(hit()).toBeGreaterThan(plain);
    expect(hit(real('mystic-boost-4', 'b'))).toBe(plain);
  });
});

describe('el daño reducido que vuelve', () => {
  const S = { atk: 50, spd: 30, def: 30, res: 30 };
  /** El atacante pega dos veces de 20, reducidas 5, y el defensor contraataca con 10. */
  const back = (defender: Partial<CombatInput['defender']>) =>
    simulateCombat({
      attacker: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: S, attacksTwice: true },
      defender: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: { ...S, atk: 40 }, ...defender },
    }).strikes.map((s) => s.damage);

  it('contra quien ataca dos veces vuelve lo de un golpe, no la suma (Reflex, visto en un tráiler)', () => {
    const flat = (on: 'first-attack' | 'first-strike') => [{ on, amount: 500 }];
    expect(back({ damage: { flatReductions: flat('first-attack'), damageFromReduction: [{ from: 'first-attack' }] } })).toEqual([15, 15, 15]);
    // Si uno reduce más que el otro, el mayor.
    expect(back({ damage: { flatReductions: flat('first-strike'), damageFromReduction: [{ from: 'first-attack' }] } })).toEqual([15, 20, 15]);
  });

  it('entre el ataque y el doble sí se suma en las que cuentan todo el combate (Western Axe)', () => {
    const strikes = simulateCombat({
      attacker: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: { ...S, spd: 40 }, desperation: true },
      defender: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: { ...S, atk: 40 }, damage: { flatReductions: [{ on: 'all', amount: 500 }], damageFromReduction: [{ from: 'all' }] } },
    }).strikes;
    expect(strikes.map((s) => [s.side, s.damage])).toEqual([['attacker', 15], ['attacker', 15], ['defender', 20]]);
  });

  it('las seis Briar Save devuelven lo mismo: el 40 % del primer ataque, no del doble', () => {
    const returned = ['a-d-briar-f-save', 'a-d-briar-n-save', 'a-d-briar-p-save', 'a-r-briar-n-save', 'd-r-briar-f-save', 's-r-briar-m-save'].map((id) =>
      real(id, 'c').effects.flatMap((b) => (b.when === 'during-combat' ? b.then.filter((e) => e.type === 'damage-from-reduction') : [])),
    );
    expect(returned).toEqual(returned.map(() => [{ type: 'damage-from-reduction', from: 'first-attack', percent: 40 }]));
  });
});

describe('Hardy Fighter y Shield Fighter: lo demás del Special también se activa dos veces', () => {
  it('Negating Fang suma dos veces su parte del Atk; Laguz Friend, que no es del Special, una', () => {
    const boosts = (...skills: SkillData[]) => {
      const r = resolveSkills(side(skills, { weapon: 'red-breath', ...special('defensive', 3, true) }), foe()).attacker;
      return (r.damage.boosts ?? []).filter((b) => b.on === 'after-defensive-special').map((b) => [b.amount / 100, b.ofSpecial ?? false]);
    };
    expect(boosts(real('negating-fang-ii', 'special'))).toEqual([[16, true]]);
    expect(boosts(real('laguz-friend-3', 'b'))).toEqual([[3, false]]);
    const S = { atk: 40, spd: 30, def: 30, res: 30 };
    const answer = (twice: boolean) =>
      simulateCombat({
        attacker: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: S },
        defender: {
          weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: S, specialTriggered: false, defensiveSpecialTwice: twice,
          special: { effect: { trigger: 'defensive', reducePercent: 50 }, maxCooldown: 3, count: 0 },
          damage: { boosts: [{ on: 'after-defensive-special', amount: 700, ofSpecial: true }] },
        },
      }).strikes[1]!.damage;
    expect([answer(false), answer(true)]).toEqual([17, 24]);
  });
});

describe('"si la unidad atacó" no pide que sobreviva; "si la unidad inicia el combate", sí', () => {
  /** Ataca con poco Atk a quien pega mucho: con pocos HP cae, y con un Miracle puesto a mano no. */
  const left = (skills: SkillData[], atk: number) =>
    runBattle(fighter(ALFONSE, ['silver-sword-plus', ...skills], { penalties: { atk: 20 } }), fighter(ALFONSE, ['silver-sword-plus'], { bonuses: { atk } }));
  const dagger = passive('daga', [{ when: 'after-combat', if: { type: 'attacked' }, then: [{ type: 'stat-penalty', target: 'foe', stats: { def: 7, res: 7 } }] }]);
  const seal = passive('sello', [{ when: 'after-combat', then: [{ type: 'stat-penalty', target: 'foe', stats: { atk: 5 } }] }]);
  const starts = passive('inicia', [{ when: 'after-combat', if: { type: 'all', of: [{ type: 'attacked' }, { type: 'unit-initiates' }] }, then: [{ type: 'stat-penalty', target: 'foe', stats: { spd: 5 } }] }]);

  it('una daga deja su Def/Res −7 aunque quien ataca caiga; Seal y Poison Strike, no', () => {
    const skills = [dagger, { ...seal, slot: 'b' } as SkillData, { ...starts, slot: 'a' } as SkillData];
    const fallen = left(skills, 90);
    expect([fallen.attacker.hpFinal, fallen.defender.penaltiesAfterCombat]).toEqual([0, { def: 7, res: 7 }]);
    const alive = left(skills, 0);
    expect(alive.attacker.hpFinal).toBeGreaterThan(0);
    expect(alive.defender.penaltiesAfterCombat).toEqual({ atk: 5, spd: 5, def: 7, res: 7 });
  });

  it('con "inicia el combate o tiene un aliado cerca", a quien cae solo le vale el aliado', () => {
    const either = passive('o', [
      { when: 'after-combat', if: { type: 'all', of: [{ type: 'any', of: [{ type: 'unit-initiates' }, { type: 'allies-within', distance: 2, op: '>=', count: 1 }] }, { type: 'attacked' }] }, then: [{ type: 'stat-penalty', target: 'foe', stats: { spd: 6 } }] },
    ]);
    const inflicted = (allies: number, atk: number) =>
      runBattle(
        fighter(ALFONSE, ['silver-sword-plus', either], { penalties: { atk: 20 }, situation: { allies: Array.from({ length: allies }, () => ({ distance: 1 })) } }),
        fighter(ALFONSE, ['silver-sword-plus'], { bonuses: { atk } }),
      ).defender.penaltiesAfterCombat;
    expect([inflicted(0, 0), inflicted(0, 90), inflicted(1, 90)]).toEqual([{ spd: 6 }, {}, { spd: 6 }]);
  });
});

describe('condiciones', () => {
  it('Wyvern Rift no cuenta los stats "fantasma" al sumar Spd y Def', () => {
    const phantom = combat('fantasma', { then: [{ type: 'phantom-stat', stats: { spd: 10 } }] });
    // 30 + 20 = 50 contra 37 + 28 − 10 − 4 (el Def −4 de la propia Wyvern Rift) = 51: falta 1.
    const doubles = (...more: SkillData[]) => resolveSkills(side([real('wyvern-rift', 'b'), ...more]), foe({ stats: { ...STATS, spd: 37, def: 28 } })).attacker.guaranteedFollowUps;
    expect([doubles(), doubles(phantom)]).toEqual([0, 0]);
    expect(resolveSkills(side([real('wyvern-rift', 'b')]), foe({ stats: { ...STATS, spd: 36, def: 28 } })).attacker.guaranteedFollowUps).toBe(1);
  });

  it("Guardian's Bow mira la Spd después de todos los demás cambios de stats", () => {
    const bow = real('guardians-bow', 'weapon');
    const faster = combat('rápida', { then: [{ type: 'stat-boost', stats: { spd: 7 } }] });
    // 30 contra 36 al empezar; con +7, 37 contra 36.
    const rival = { ...STATS, spd: 36 };
    const inflicted = (...skills: SkillData[]) => changes(resolveSkills(side(skills, { weapon: 'colorless-bow', range: 2 }), foe({ stats: rival })).defender, rival).stats;
    expect([inflicted(bow), inflicted(bow, faster)]).toEqual([undefined, [-5, -5, -5, 0]]);
  });

  it('Loptous y Dark Scripture ven que el rival tiene el estado que lo hace eficaz contra dragones', () => {
    const slayer = { statuses: st('effective-against-dragons') };
    const loptous = (o: object) => changes(resolveSkills(side([real('loptous', 'weapon')], { weapon: 'red-tome', range: 2 }), foe(o)).defender, STATS).stats;
    expect([loptous({}), loptous(slayer)]).toEqual([[-6, 0, 0, 0], undefined]);
    const scripture = side([real('dark-scripture', 'weapon')], { weapon: 'red-tome', range: 2 });
    const rival = side([], slayer);
    expect([resolveSkills(scripture, rival).attacker.guaranteedFollowUps, resolveSkills(rival, scripture).defender.guaranteedFollowUps]).toEqual([0, 0]);
  });
});

describe('Queensblade', () => {
  it('desactiva también las skills que piden una pareja de apoyo, solo durante el combate', () => {
    const paired = passive('pareja', [{ when: 'during-combat', if: { type: 'allies-within', distance: 2, partner: true, op: '>=', count: 1 }, then: [{ type: 'stat-boost', stats: { atk: 3 } }] }]);
    const flagged = passive('bandera', [{ when: 'during-combat', if: { type: 'flag', flag: 'partner-in-team' }, then: [{ type: 'stat-boost', stats: { def: 3 } }] }]);
    const atk = (weapon: string) => {
      const defender = fighter(ALFONSE, ['silver-sword-plus', paired, { ...flagged, slot: 'b' } as SkillData], { situation: { allies: [{ distance: 1, partner: true, allySupport: 'S' }], flags: ['partner-in-team'] } });
      const own = weapon === 'queensblade' ? [real('queensblade', 'weapon')] : ['silver-sword-plus'];
      const { atk: a, def: d } = runBattle(fighter(ALFONSE, own), defender).defender.combatChanges;
      return [a, d];
    };
    expect(atk('silver-sword-plus')).toEqual([5, 5]);
    expect(atk('queensblade').every((n) => n <= 0)).toBe(true);
  });

  it('después del combate la pareja vuelve a contar (Constant Dagger)', () => {
    const swap = passive('después', [{ when: 'after-combat', if: { type: 'allies-within', distance: 2, partner: true, op: '>=', count: 1 }, then: [{ type: 'stat-penalty', target: 'foe', stats: { res: 4 } }] }]);
    const defender = fighter(ALFONSE, ['silver-sword-plus', swap], { bonuses: { def: 30, res: 30 }, situation: { allies: [{ distance: 1, partner: true, allySupport: 'S' }], flags: ['partner-in-team'] } });
    expect(runBattle(fighter(ALFONSE, [real('queensblade', 'weapon')]), defender).attacker.penaltiesAfterCombat).toEqual({ res: 4 });
  });
});

describe('Vista Heroes', () => {
  it('traen de serie el +2 a todo de una Vignette, y con otra llegan a +4 (visto en el tráiler de Gullveig: Seer Reborn)', () => {
    const gullveig = unit('gullveig-seer-reborn');
    const { vista: _vista, ...other } = gullveig;
    const gain = (vignettes: number) => {
      const build = { ...neutralBuild(gullveig), vignettes };
      return heroStats(gullveig, build).atk - heroStats(other, { ...build, vignettes: 0 }).atk;
    };
    expect([gain(0), gain(1), gain(2)]).toEqual([2, 2, 4]);
    // 42 de HP, Atk 63 con su arma, Spd 51, Def 35 y Res 23.
    expect(heroStats(gullveig, neutralBuild(gullveig))).toEqual({ hp: 42, atk: 49, spd: 51, def: 35, res: 23 });
  });
});

describe('Aided Heroes', () => {
  it("traen de serie el +1 a todo de un Aide's Essence, y no se suma otro (visto en el tráiler de Alear: And Sommie!)", () => {
    const alear = unit('alear-and-sommie');
    const plain = neutralBuild(alear);
    const { aided: _aided, ...other } = alear;
    expect(heroStats(alear, plain).hp - heroStats(other, plain).hp).toBe(1);
    expect(heroStats(alear, { ...plain, aidesEssence: true })).toEqual(heroStats(alear, plain));
    expect(visibleStats(alear, plain, []).hp).toBe(41);
  });
});
