/**
 * Las 28 Captain Skills. Lo que hacen en combate se
 * prueba aquí; lo que solo hacen en el mapa está anotado en `mapPart`.
 * Fuente: la página de cada una en la wiki, consultada el 2026-12-22.
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import type { CombatStats } from '../../src/engine/combat/simulate';
import { resolveSkills, type SkillSide } from '../../src/engine/skills/resolve';
import type { CombatSituation, NearbyUnit, SkillData, WeaponTypeId } from '../../src/engine/types';
import { weaponTypeInfo } from '../../src/engine/weapons';
import { runBattle } from '../../src/engine/battle';
import { ALFONSE, fighter, skill, TEST_FLIER } from './fixtures';

const STATS: CombatStats = { atk: 40, spd: 30, def: 20, res: 20 };

function side(weaponType: WeaponTypeId, o: Partial<SkillSide> = {}): SkillSide {
  return { skills: [], weapon: weaponTypeInfo(weaponType), range: 1, hp: 40, maxHp: 40, stats: STATS, ...o };
}
/** El propio capitán, con esa Captain Skill. */
const captain = (id: string, o: Partial<SkillSide> = {}, situation: CombatSituation = {}) =>
  side('red-sword', { skills: [skill(id)], situation: { isCaptain: true, ...situation }, ...o });
/** Un aliado del capitán, que está a `distance` casillas de él. */
const ally = (id: string, distance: number, more: Partial<NearbyUnit> = {}, o: Partial<SkillSide> = {}) =>
  side('red-sword', { situation: { allies: [{ distance, skills: [skill(id)], ...more }] }, ...o });
const foe = (o: Partial<SkillSide> = {}) => side('blue-lance', o);
const plus = (n: Partial<CombatStats>): CombatStats => ({
  atk: STATS.atk + (n.atk ?? 0),
  spd: STATS.spd + (n.spd ?? 0),
  def: STATS.def + (n.def ?? 0),
  res: STATS.res + (n.res ?? 0),
});

describe('Captain Skills: datos', () => {
  const captains = loadGameData().skills.filter((s) => s.slot === 'captain');

  it('están las 28, cada una con efecto en combate, parte de mapa o las dos', () => {
    expect(captains).toHaveLength(28);
    for (const s of captains) expect(s.effects.length > 0 || s.mapPart !== undefined, s.id).toBe(true);
    // Ninguna tiene efectos de combate que el motor no sepa hacer.
    expect(captains.filter((s) => s.pending)).toEqual([]);
  });

  it('13 solo hacen algo en el mapa', () => {
    expect(captains.filter((s) => s.effects.every((b) => b.when === 'on-map' || b.when === 'always')).map((s) => s.id)).toEqual([
      'betterment', 'dauntless', 'earth-rendering', 'flyting-talent', 'headlong-rush', 'heavy-burden', 'impregnable',
      'piercing-cold', 'quick-draw', 'rallying-cry-captain-skill', 'tenderhearted', 'toxic-remedy', 'turmoil',
    ]);
  });
});

describe('quién recibe la Captain Skill', () => {
  it('el capitán, solo si lo es', () => {
    expect(resolveSkills(captain('tandem-form'), foe()).attacker.stats).toEqual(plus({ atk: 4, spd: 4 }));
    const notCaptain = side('red-sword', { skills: [skill('tandem-form')] });
    expect(resolveSkills(notCaptain, foe()).attacker.stats).toEqual(STATS);
  });

  it('los aliados a 2 casillas o menos; más lejos, no', () => {
    expect(resolveSkills(ally('effulgence', 2), foe()).attacker.stats).toEqual(plus({ atk: 4, spd: 4 }));
    expect(resolveSkills(ally('effulgence', 3), foe()).attacker.stats).toEqual(STATS);
    // Lo que es solo para el capitán no llega a sus aliados.
    expect(resolveSkills(ally('tandem-form', 1), foe()).attacker.stats).toEqual(STATS);
  });

  it('aparece como aura activa, no como skill propia', () => {
    const r = resolveSkills(ally('effulgence', 1), foe()).attacker;
    expect(r.activeAuras).toEqual(['effulgence']);
    expect(r.activeSkills).toEqual([]);
  });

  it('también cuando defienden', () => {
    expect(resolveSkills(foe(), ally('perfect-order', 2)).defender.stats).toEqual(plus({ atk: 5, def: 5 }));
  });
});

describe('Captain Skills en combate', () => {
  it('Adroit Captain: Spd +5 al capitán y Null Follow-Up con más Spd', () => {
    const r = resolveSkills(captain('adroit-captain'), foe({ skills: [skill('quick-riposte-3')] }));
    expect(r.attacker.stats.spd).toBe(35);
    expect(r.attacker.followUpNeutralized.prevent).toBe(true);
    expect(r.defender.followUpNeutralized.guarantee).toBe(true);
    // El aliado no recibe la Spd: empata a 30 y no se activa.
    expect(resolveSkills(ally('adroit-captain', 1), foe()).attacker.followUpNeutralized.prevent).toBe(false);
  });

  it('Decisive: Potent Follow con Spd ≥ la del rival − 25', () => {
    const unit = (id: string) => fighter(ALFONSE, ['killing-edge-plus', id], { situation: { isCaptain: true } });
    const versus = fighter(TEST_FLIER, []);
    const r = runBattle(unit('decisive'), versus);
    expect(r.combat.plan.attackerPotent).toBe(100);
    expect(runBattle(unit('turmoil'), versus).combat.plan.attackerPotent).toBeUndefined();
  });

  it('Effulgence: neutraliza las penalizaciones', () => {
    const r = resolveSkills(captain('effulgence', { penalties: { atk: 7 }, stats: plus({ atk: -7 }) }), foe());
    expect(r.attacker.stats).toEqual(plus({ atk: 4, spd: 4 }));
  });

  it('Eminence: Def/Res −3 a los rivales a 3 casillas o menos del capitán', () => {
    expect(resolveSkills(captain('eminence'), foe()).defender.stats).toEqual(plus({ def: -3, res: -3 }));
    // En el combate de un aliado cuenta la distancia del capitán al rival, no al aliado.
    expect(resolveSkills(ally('eminence', 5, { foeDistance: 3 }), foe()).defender.stats).toEqual(plus({ def: -3, res: -3 }));
    expect(resolveSkills(ally('eminence', 1, { foeDistance: 4 }), foe()).defender.stats).toEqual(STATS);
    expect(resolveSkills(ally('eminence', 1), foe()).defender.stats).toEqual(STATS);
  });

  it('Enterprising: +3 a todo por cada efecto Bonus del rival, si inicia', () => {
    const statuses = ['hexblade', 'en-garde', 'panic'].map((id) => loadGameData().statusesById.get(id)!);
    const target = foe({ statuses });
    expect(resolveSkills(captain('enterprising'), target).attacker.stats).toEqual(plus({ atk: 6, spd: 6, def: 6, res: 6 }));
    expect(resolveSkills(target, captain('enterprising')).defender.stats).toEqual(STATS);
  });

  it('Erosion: el rival que usa Savior pierde Def/Res 4 y no contraataca', () => {
    const savior = foe({ situation: { flags: ['savior'] } });
    for (const mine of [captain('erosion'), ally('erosion', 6)]) {
      const r = resolveSkills(mine, savior);
      expect(r.defender.stats).toEqual(plus({ def: -4, res: -4 }));
      expect(r.defender.counterPrevented).toBe(true);
    }
    expect(resolveSkills(captain('erosion'), foe()).defender.counterPrevented).toBe(false);
  });

  it('Fault: daño = la mayor suma de penalizaciones entre el rival y los suyos a 2 casillas', () => {
    const target = foe({
      penalties: { atk: 5, def: 4 },
      situation: { allies: [{ distance: 2, penalties: { atk: 7, spd: 6 } }, { distance: 3, penalties: { atk: 7, spd: 7, def: 7 } }] },
    });
    expect(resolveSkills(captain('fault'), target).attacker.damage.boosts).toEqual([{ on: 'all', amount: 1300 }]);
    // Aliados del capitán: la mitad (6,5 → 6: cada efecto se redondea por separado).
    expect(resolveSkills(ally('fault', 3), target).attacker.damage.boosts).toEqual([{ on: 'all', amount: 600 }]);
    expect(resolveSkills(ally('fault', 4), target).attacker.damage.boosts).toEqual([]);
  });

  it('Flash of Steel: Desperation para el capitán y Tempo para los cercanos', () => {
    expect(resolveSkills(captain('flash-of-steel'), foe()).attacker.desperation).toBe(true);
    expect(resolveSkills(foe(), captain('flash-of-steel')).defender.desperation).toBe(false);
    const guard = foe({ statuses: [loadGameData().statusesById.get('special-cooldown-charge-plus-1')!] });
    expect(resolveSkills(foe(), guard).defender.specialChargeOnAttack).toBe(1);
    expect(resolveSkills(ally('flash-of-steel', 2), guard).defender.specialChargeOnAttack).toBe(0);
  });

  it('Might of Myriads: +6 y contraataque a distancia, salvo con su Savior', () => {
    const r = resolveSkills(foe({ range: 2 }), captain('might-of-myriads')).defender;
    expect(r.stats).toEqual(plus({ atk: 6, spd: 6, def: 6, res: 6 }));
    expect(r.counterAnyRange).toBe(true);
    const saving = resolveSkills(foe(), captain('might-of-myriads', {}, { flags: ['savior'] })).defender;
    expect(saving.stats).toEqual(STATS);
    expect(saving.counterAnyRange).toBe(false);
  });

  it('Perfect Order: anula los cambios de orden', () => {
    expect(resolveSkills(ally('perfect-order', 1), foe()).attacker.disablePriority).toBe(true);
  });

  it('Reversal: el rival pierde el doble de cada bonus', () => {
    const buffed = foe({ bonuses: { atk: 6, def: 5 }, stats: plus({ atk: 6, def: 5 }) });
    const r = resolveSkills(ally('reversal', 2), buffed);
    expect(r.defender.stats).toEqual(plus({ atk: -6, def: -5 }));
    expect(r.attacker.stats).toEqual(STATS);
    expect(resolveSkills(captain('reversal'), buffed).attacker.stats.atk).toBe(45);
  });

  it('Secret Maneuver: en los combates del capitán no actúan las auras de los otros rivales', () => {
    const helped = ally('effulgence', 1);
    expect(resolveSkills(foe(), helped).defender.stats.atk).toBe(44);
    const r = resolveSkills(captain('secret-maneuver'), helped);
    expect(r.defender.stats).toEqual(STATS);
    expect(r.defender.allySkillsDisabled).toBe(true);
    // Solo en los combates del capitán.
    expect(resolveSkills(ally('secret-maneuver', 1), helped).defender.stats.atk).toBe(44);
  });

  it('Storm of Blows: anula bonus (capitán) y garantiza el doble (también a los aliados)', () => {
    const buffed = foe({ bonuses: { atk: 6 }, stats: plus({ atk: 6 }) });
    const r = resolveSkills(captain('storm-of-blows'), buffed);
    expect(r.defender.stats).toEqual(STATS);
    expect(r.attacker.guaranteedFollowUps).toBe(1);
    const a = resolveSkills(ally('storm-of-blows', 2), buffed);
    expect(a.defender.stats.atk).toBe(46);
    expect(a.attacker.guaranteedFollowUps).toBe(1);
  });

  it('Mass Confusion y Tandem Form: bonus fijos del capitán', () => {
    expect(resolveSkills(captain('mass-confusion'), foe()).attacker.stats).toEqual(plus({ atk: 5 }));
    expect(resolveSkills(captain('tandem-form'), foe()).attacker.stats).toEqual(plus({ atk: 4, spd: 4 }));
  });
});

describe('Feud', () => {
  it('desactiva las skills de los aliados de quien lo tiene', () => {
    const custom: SkillData = {
      id: 'test-feud', name: 'x', wikiPage: 'x', slot: 'a', exclusive: false,
      effects: [{ when: 'during-combat', then: [{ type: 'disable-ally-skills', of: 'unit' }] }],
    };
    const r = resolveSkills({ ...ally('effulgence', 1), skills: [custom] }, foe());
    expect(r.attacker.stats).toEqual(STATS);
  });
});
