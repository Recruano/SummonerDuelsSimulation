/**
 * Skills de veinte héroes modernos, los anillos de Engage y los estados que faltaban. Cada caso
 * dice qué cambia la skill en una situación concreta, calculado a mano con el
 * texto de su página en la wiki (consultada el 2026-12-22).
 */
import { describe, expect, it } from 'vitest';
import { resolveSkills } from '../../src/engine/skills/resolve';
import type { NearbyUnit, WeaponTypeId } from '../../src/engine/types';
import { skill } from './fixtures';
import { all, check, data, foe, refined, side, special, st, STATS, type Ctx, type Expected, type SideOptions } from './skill-check';

describe('armas de los equipos', () => {
  it('Reforged Seer y Alvíg', () => {
    for (const id of ['reforged-seer', 'alvig']) {
      check(side([id]), foe(), { unit: { stats: all(15), daño: ['all 25'], reduce: ['all 15'], potent: ['100/100/10'] } });
    }
  });

  it('Skybound Bow: ataca dos veces salvo con menos Spd y un aliado adyacente con Coax', () => {
    const base = { stats: all(15), daño: ['all 25'], reduce: ['all 15'], carga: [1, 1] };
    check(side(['skybound-bow']), foe(), { unit: { ...base, dosVeces: true } });
    const near = { allies: [{ distance: 1, statuses: ['coax'] }] };
    check(side(['skybound-bow'], near), foe(), { unit: { ...base, dosVeces: true } });
    check(side(['skybound-bow'], near), foe({ stats: { ...STATS, spd: 45 } }), { unit: base });
  });

  it('Skybound Bow: sus aliados con Coax hacen +7 y atacan dos veces, salvo con Savior', () => {
    const allies = [{ distance: 6, skills: [skill('skybound-bow')] }];
    check(side([], { allies, statuses: st('coax') }), foe(), { unit: { daño: ['all 7'], dosVeces: true } });
    check(side([], { allies, statuses: st('coax'), flags: ['savior'] }), foe(), { unit: { daño: ['all 7'] } });
    check(side([], { allies }), foe(), {});
  });

  it('Brash Axe y Deep Hauteclere', () => {
    const base = { stats: [16, 0, 16, 16], daño: ['all 25'], reduce: ['all 15', 'attacker-special 15'] };
    check(side(['brash-axe']), foe(), { unit: { ...base, contador: ['unit-first-attack -1', 'unit-first-follow-up -1'] } });
    check(side(['deep-hauteclere'], { statuses: st('guard') }), foe(), { unit: { ...base, contador: ['foe-first-attack -2', 'foe-first-follow-up -2'] } });
  });

  it('Ethereal Gungnir: X = turno + efectos Bonus', () => {
    const unit = side(['ethereal-gungnir'], { statuses: st('hexblade', 'coax', 'canto-1'), ...special('offensive', 4) });
    // X = 2 + 3 = 5; Res en combate 30 → 20 % = 6.
    check(unit, foe(special('offensive')), {
      unit: { stats: all(10), daño: ['all 6'], reduce: ['all 6'], contador: ['unit-first-attack -1'] },
      foe: { stats: all(-5), impedido: 1, dañoInicial: 5, contador: ['unit-first-attack 1'] },
    }, { turn: 2 });
    // Con menos del 25 % de HP solo queda lo que sufre el rival. X = 9 como mucho.
    check({ ...unit, hp: 9 }, foe(), { foe: { stats: all(-9), impedido: 1, dañoInicial: 9 } }, { turn: 20 });
  });

  it('Ethereal Gungnir alcanza a los rivales de sus aliados, con sus propios Bonus', () => {
    const owner = { distance: 2, skills: [skill('ethereal-gungnir')], bonusEffects: 2 };
    check(side([], { allies: [{ ...owner, foeRowsColumns: 3, foeDistance: 5 }] }), foe(), { foe: { stats: all(-3), impedido: 1, dañoInicial: 3 } });
    check(side([], { allies: [{ ...owner, foeRowsColumns: 5, foeDistance: 5 }] }), foe(), {});
  });

  it('Royal Exalt Bow: anula los bonus de Spd/Def del rival', () => {
    check(side(['royal-exalt-bow']), foe({ bonuses: { atk: 6, spd: 6, def: 6 } }), {
      unit: { stats: all(15), daño: ['all 25'], reduce: ['all 15'], potent: ['100/100/10'] },
      foe: { stats: [0, -6, -6, 0] },
    });
  });

  it('Bitter Winter: la diferencia de Spd crece con la Def', () => {
    const base = { stats: all(10), daño: ['all 25'], reduce: ['all 15'], potent: ['100/100/10'] };
    // Def 30 contra 15: X = 10 + 15 × 2 = 40.
    check(side(['bitter-winter']), foe(), { unit: { ...base, diferencia: -40 }, foe: { stats: all(-5), diferencia: 40 } });
    check(side(['bitter-winter']), foe({ stats: { ...STATS, def: 60 } }), { unit: { ...base, diferencia: -10 }, foe: { stats: all(-5), diferencia: 10 } });
  });

  it('Blue Lion Fang: transformada y al iniciar', () => {
    const base = { stats: all(15), daño: ['all 25'], reduce: ['all 15', 'attacker-special 15'], potent: ['100/100/10'] };
    check(side(['blue-lion-fang']), foe(), { unit: base }, { defends: true });
    check(side(['blue-lion-fang'], { flags: ['transformed'], statuses: st('guard') }), foe(), {
      unit: { ...base, stats: [17, 15, 15, 15], daño: ['all 25', 'attacker-special 7'], después: [
        'spd-shackle', 'def-shackle', 'frozen',
        'spd-shackle (foes a 2)', 'def-shackle (foes a 2)', 'frozen (foes a 2)', 'anula 2 bonus', 'anula 2 bonus (foes a 2)',
      ] },
    });
  });

  it('Silver Spoon: rivales cercanos (contando al del combate) y efectos activos', () => {
    const spoon = (o: SideOptions) => side(['silver-spoon'], o);
    const after = { contador: ['unit-first-attack -1'], después: ['heal 7'] };
    check(spoon({}), foe(), { unit: { stats: all(8), ...after } });
    const three = [1, 2, 3].map(() => ({ distance: 2, rowsColumns: 3 }));
    check(spoon({ foes: three.slice(0, 1), statuses: st('hexblade', 'coax') }), foe({ statuses: st('panic') }), {
      unit: { stats: all(11), daño: ['all 15'], reduce: ['all 9'], ...after },
    });
    check(spoon({ foes: three }), foe(), { unit: { stats: all(14), ...after } });
    check(spoon({}), foe(), {}, { defends: true });
    check(spoon({ allies: [{ distance: 2 }] }), foe(), { unit: { stats: all(8), ...after } }, { defends: true });
  });

  it('Divine Whimsy', () => {
    check(side(['divine-whimsy']), foe(), { unit: { stats: [6, 0, 0, 0] }, foe: { stats: [-6, 0, 0, 0] } });
    check(side(['divine-whimsy'], { hp: 9 }), foe(), {});
  });

  it('Sacred Ambition: contador −casillas (máximo 3) si inicia', () => {
    const base = { stats: all(15), daño: ['all 25'], reduce: ['all 15', 'attacker-special 15'] };
    const unit = side(['sacred-ambition'], special('offensive', 5));
    check(unit, foe(), { unit: { ...base, contador: ['unit-first-attack -2'] } }, { moved: 2 });
    check(unit, foe(), { unit: { ...base, contador: ['unit-first-attack -3'] } }, { moved: 4 });
    check(unit, foe(), { unit: base }, { moved: 2, defends: true });
    check(unit, foe(), { unit: base });
  });

  it("Gladiator's Bow: efectos Bonus y Penalty y 10 % de la Def inicial", () => {
    const unit = side(['gladiators-bow'], { statuses: st('hexblade', 'coax', 'panic') });
    // X = 3 × 2 + 10 % de 20 + 5 = 13. Y = 2 + 1 = 3.
    check(unit, foe({ statuses: st('null-panic'), bonuses: { atk: 6, spd: 6 } }), {
      unit: { stats: all(13), daño: ['all 15'], desperation: true },
      foe: { stats: [-6, 0, 0, 0] },
    });
    check(unit, foe(), {}, { defends: true });
  });

  it('Quieting Branch: 20 % de la Res', () => {
    const unit = side(['quieting-branch']);
    // 20 % de 20 = 4; −(4 + 6).
    const base = { reduce: ['all 4', 'attacker-special 4'], contador: ['foe-first-attack -2'], después: ['heal 7'] };
    check(unit, foe(), { unit: base, foe: { stats: [-10, 0, -10, 0] } });
    check({ ...unit, situation: { flags: ['transformed'] } }, foe(), { unit: { ...base, stats: [2, 0, 0, 0], contraataque: true }, foe: { stats: [-10, 0, -10, 0] } });
  });

  it('World-Tree Tail, con y sin refinar', () => {
    const hurt = (n: number) => Array.from({ length: n }, () => ({ distance: 4, hpPercent: 40 }));
    check(side(['world-tree-tail'], { allies: hurt(1) }), foe(), { unit: { stats: [11, 11, 5, 5], carga: [1, 1], 'reduce%': ['first-attack 40'] } });
    check(side(['world-tree-tail'], { allies: hurt(4) }), foe(), { unit: { stats: all(5), carga: [1, 1], 'reduce%': ['first-attack 40'] } });
    const effect = refined('world-tree-tail', 'skill1');
    const base = { carga: [1, 1], reduce: ['all 15', 'attacker-special 15'] };
    check(side([effect]), foe(), { unit: { ...base, stats: all(15), daño: ['all 35'], 'reduce%': ['all 40'] } });
    check(side([effect], { allies: hurt(3) }), foe(), { unit: { ...base, stats: all(15), daño: ['all 25'], 'reduce%': ['all 40'] } });
    // Transformada y con 3 casillas: el rival −6 y el 30 % del primer ataque.
    check(side([effect], { flags: ['transformed'] }), foe(), {
      unit: { ...base, stats: [17, 15, 15, 15], daño: ['all 35'], 'reduce%': ['all 40', 'first-strike 30'] },
      foe: { stats: [-6, 0, -6, 0] },
    }, { moved: 3 });
  });

  it('Arcane Parasol: a los rivales a 3 filas o columnas, también en combates de aliados', () => {
    check(side(['arcane-parasol']), foe(), {
      unit: { stats: all(10), daño: ['all 10', 'all 25'], reduce: ['all 15'], garantizado: 1 },
      foe: { stats: all(-5), impedido: 1 },
    });
    check(side([], { allies: [{ distance: 1, skills: [skill('arcane-parasol')], foeDistance: 2 }] }), foe(), {
      unit: { daño: ['all 10'], garantizado: 1 },
      foe: { stats: all(-5), impedido: 1 },
    });
  });

  it('Blade of Renais, sin refinar y con cada refinado', () => {
    const bonus = { statuses: st('coax') };
    check(side(['blade-of-renais'], bonus), foe(), { unit: { stats: all(5), daño: ['all 4'], cura: [4] } });
    check(side(['blade-of-renais']), foe(), { unit: { stats: all(5) } });
    check(side(['blade-of-renais'], bonus), foe(), {}, { defends: true });
    // El mayor entre Spd 30 y Def 20: 40 % = 12, 20 % = 6.
    const reduce = ['all 15', 'attacker-special 15'];
    check(side([refined('blade-of-renais', 'any')], bonus), foe(), { unit: { stats: all(5), reduce, daño: ['all 12'], cura: [6], desperation: true } });
    check(side([refined('blade-of-renais', 'skill1')]), foe(), { unit: { stats: all(15), reduce, potent: ['100/100/10'] } });
  });

  it('Hirsute Lance', () => {
    const base = { daño: ['all 25'], reduce: ['all 15', 'attacker-special 15'], sobrevive: 'y anula el daño' };
    check(side(['hirsute-lance']), foe(), { unit: { stats: all(5), ...base } });
    check(side([refined('hirsute-lance', 'skill1')]), foe(), { unit: { stats: all(15), ...base, contador: ['foe-first-attack -2'] } });
  });

  it('Lineage Lantern', () => {
    check(side(['lineage-lantern']), foe(), { unit: { stats: all(15), daño: ['all 25'], reduce: ['all 15', 'attacker-special 15'] } });
  });
});

describe('Specials de los equipos', () => {
  it('Light Eternal: 40 % + 5 % por unidad con Time Dilation si inicia; con su Style', () => {
    const allies = [{ distance: 5, statuses: ['time-dilation'] }, { distance: 6 }];
    check(side(['light-eternal'], { allies }), foe(), { unit: { 'reduce%': ['all 45'] } });
    check(side(['light-eternal'], { allies }), foe(), { unit: { 'reduce%': ['all 40'] } }, { defends: true });
    check(side(['light-eternal'], { flags: ['style'] }), foe(), { unit: { 'reduce%': ['all 40'], daño: ['all 6'], tope: ['first-attack 1'] } });
  });

  it('Waning Shot: la mayor penalización entre el rival y los suyos a 2 casillas', () => {
    const target = foe({ penalties: { atk: 3 }, allies: [{ distance: 2, penalties: { atk: 7, def: 5 } }, { distance: 3, penalties: { def: 9 } }] });
    check(side(['waning-shot']), target, { unit: { 'reduce%': ['first-attack 40'] }, foe: { stats: [-7, 0, -5, 0] } });
  });

  it("Storm's Eye: al defender, y a sus aliados a 3 filas o columnas", () => {
    const base = { stats: all(5), 'reduce%': ['all 40'] };
    check(side(['storms-eye']), foe(), { unit: base });
    check(side(['storms-eye'], { first: true, penalties: { atk: 6 } }), foe(), {
      unit: { ...base, stats: [11, 5, 5, 5], contraataque: true, potent: ['100/100/-'], tope: ['follow-up 1'] },
    }, { defends: true });
    check(side([], { allies: [{ distance: 2, skills: [skill('storms-eye')] }] }), foe(), { unit: { stats: all(5) } });
  });

  it('Ice Wall: una vez, con un Special listo y Res ≥ la del rival − 10', () => {
    check(side(['ice-wall']), foe(), { unit: { 'reduce%': ['either-special-ready 40 x1'] } });
    check(side(['ice-wall']), foe({ stats: { ...STATS, res: 30 } }), { unit: { 'reduce%': ['either-special-ready 40 x1'] } });
    check(side(['ice-wall']), foe({ stats: { ...STATS, res: 31 } }), {});
  });

  it('All for One: 20 % por aliado cercano; sus aliados reducen un 40 %', () => {
    const near = (n: number) => Array.from({ length: n }, () => ({ distance: 2 }));
    check(side(['all-for-one'], { allies: near(4) }), foe(), { unit: { 'reduce%': ['all 60'] } });
    check(side(['all-for-one'], { allies: near(4) }), foe(), { unit: { 'reduce%': ['all 40'] } }, { defends: true });
    check(side(['all-for-one']), foe(), {});
    const r = resolveSkills(side(['all-for-one'], { allies: near(2) }), foe());
    expect(r.attacker.special).toMatchObject({ damage: { stat: 'spd', percent: 80 } });
    const ally = { allies: [{ distance: 2, skills: [skill('all-for-one')] }] };
    check(side([], ally), foe(), { unit: { 'reduce%': ['all 40'] } });
    // Si inicia el rival, una vez por turno y solo su pareja de apoyo, si está en el equipo.
    const protector = (more: object) => ({ allies: [{ distance: 2, skills: [skill('all-for-one')], ...more }] });
    check(side([], ally), foe(), { unit: { 'reduce%': ['all 40'] } }, { defends: true });
    check(side([], protector({ flags: ['turn-effect-used'] })), foe(), {}, { defends: true });
    check(side([], protector({ flags: ['partner-in-team'] })), foe(), {}, { defends: true });
    check(side([], protector({ flags: ['partner-in-team'], partner: true })), foe(), { unit: { 'reduce%': ['all 40'] } }, { defends: true });
    // Cuentan como reducciones de un Special: no se rebajan.
    expect(resolveSkills(side([], ally), foe()).attacker.damage.percentReductions[0]!.fromSpecial).toBe(true);
  });

  it('Wind Edge: +5 con ventaja de color o los dos incoloros', () => {
    const base = { 'reduce%': ['first-attack 40'] };
    check(side(['wind-edge'], { weapon: 'blue-lance' }), foe({ weapon: 'red-sword' }), { unit: { ...base, stats: all(5) } });
    check(side(['wind-edge'], { weapon: 'colorless-bow' }), foe({ weapon: 'colorless-bow' }), { unit: { ...base, stats: all(5) } });
    check(side(['wind-edge'], { weapon: 'colorless-bow' }), foe(), { unit: base });
  });

  it('Armored Flames, Armored Flare, Haze Slice, True Emblem y Comet', () => {
    check(side(['armored-flames'], { penalties: { atk: 5, res: 5 } }), foe(), { unit: { stats: [10, 0, 5, 0], 'reduce%': ['all 40'], después: ['heal 10'] } });
    check(side(['armored-flare']), foe(), { unit: { 'reduce%': ['all 40 x2'] } });
    check(side(['haze-slice']), foe(), { unit: { 'reduce%': ['all 40'], contador: ['unit-first-attack -1'] } });
    check(side(['haze-slice']), foe(), {}, { defends: true });
    check(side(['true-emblem'], { statuses: st('guard') }), foe({ statuses: st('special-cooldown-charge-plus-1') }), { unit: { 'reduce%': ['all 40'] } });
    check(side(['comet']), foe(), { unit: { 'reduce%': ['first-attack 40'] } });
  });

  it("Crusader's Heir: 80 % de la Def en el primer doble si el Special estaba listo", () => {
    check(side(['crusaders-heir'], special('before-combat', 4)), foe(), { unit: { 'reduce%': ['all 40'] } });
    check(side(['crusaders-heir'], special('before-combat', 4, true)), foe(), { unit: { 'reduce%': ['all 40'], daño: ['first-follow-up 16'] } });
    check(side(['crusaders-heir'], { flags: ['cadenza'] }), foe(), { unit: { 'reduce%': ['all 40'], daño: ['first-follow-up 16'] } });
  });
});

describe('skills A de los equipos', () => {
  const sp = special('offensive', 4);
  it('Atk/Spd Verse y Atk/Res Aria: con el cooldown máximo', () => {
    check(side(['atk-spd-verse'], sp), foe(), { unit: { stats: [12, 12, 0, 0], daño: ['all 12', 'attacker-special 8'], reduce: ['first-attack 7'] } });
    check(side(['atk-spd-verse'], sp), foe(), {}, { defends: true });
    check(side(['atk-res-aria'], sp), foe(), { unit: { stats: [11, 0, 0, 11], daño: ['attacker-special 20'] } });
    check(side(['atk-res-aria', 'skybound-bow'], sp), foe(), {
      unit: { stats: [26, 15, 15, 26], daño: ['all 25', 'attacker-special 12'], reduce: ['all 15'], carga: [1, 1], dosVeces: true },
    });
    // También si lo de atacar dos veces viene de un estado, que se lee después de las skills.
    const allies = [{ distance: 1, statuses: ['dual-strike'] }];
    check(side(['atk-res-aria'], { ...sp, allies, statuses: st('dual-strike') }), foe(), { unit: { stats: [11, 0, 0, 11], daño: ['attacker-special 12'], dosVeces: true } });
  });

  it('Atk/Spd Airspace: 12 de daño con terreno especial cerca', () => {
    check(side(['atk-spd-airspace']), foe(), { unit: { stats: [10, 10, 0, 0], daño: ['all 7'], después: ['heal 7'] } });
    check(side(['atk-spd-airspace']), foe({ flags: ['terrain-nearby'] }), { unit: { stats: [10, 10, 0, 0], daño: ['all 7', 'all 5'], después: ['heal 7'] } });
  });

  it('Atk/Spd Prime 3', () => {
    check(side(['atk-spd-prime-3']), foe(), {});
    check(side(['atk-spd-prime-3'], { statuses: st('coax') }), foe(), { unit: { stats: [5, 5, 0, 0] } });
    check(side(['atk-spd-prime-3'], { statuses: st('coax', 'hexblade', 'canto-1') }), foe(), { unit: { stats: [7, 7, 0, 0] } });
  });

  it('Piercing Glare 4, Rise Above 4, Vengeful Desire y Diluvial Boost', () => {
    check(side(['piercing-glare-4']), foe(), { unit: { stats: [11, 0, 11, 11], daño: ['all 7'], reduce: ['all 7'], después: ['heal 7'] } });
    check(side(['rise-above-4']), foe(), { unit: { daño: ['all 7'], reduce: ['first-attack 7'] } });
    check(side(['vengeful-desire']), foe(), { unit: { stats: all(10), daño: ['all 7'], reduce: ['all 7'], después: ['cadenza'] } });
    check(side(['diluvial-boost'], { hp: 19 }), foe(), {});
    check(side(['diluvial-boost'], { hp: 19 }), foe(), { unit: { stats: [9, 0, 9, 9], después: ['heal 7'] } }, { defends: true });
  });

  it('Perfect Atk/Spd: las dos condiciones suman', () => {
    check(side(['perfect-atk-spd'], { hp: 9 }), foe(), {});
    check(side(['perfect-atk-spd']), foe(), { unit: { stats: [7, 7, 0, 0] } });
    check(side(['perfect-atk-spd'], { allies: [{ distance: 3 }] }), foe(), { unit: { stats: [10, 10, 0, 0] } });
    expect(resolveSkills(side(['perfect-atk-spd']), foe()).attacker.followUpNeutralized.prevent).toBe(true);
  });

  it('The Human Heart: sobre una Divine Vein de su equipo no recibe daño', () => {
    const base = { stats: all(10), daño: ['all 7'], reduce: ['all 7'], contraataque: true, después: ['quita su Divine Vein'] };
    check(side(['the-human-heart']), foe(), { unit: base });
    check(side(['the-human-heart'], { flags: ['own-divine-vein'] }), foe(), { unit: { ...base, tope: ['all 0'] } });
  });

  it('Spd/Def Finish 1', () => {
    check(side(['spd-def-finish-1'], { allies: [{ distance: 3 }] }), foe(), { unit: { stats: [0, 2, 2, 0], daño: ['attacker-special-ready 1'] } });
  });

  it('Rhythm Session: solo con Sing o Dance; a sus aliados, si ya actuó', () => {
    check(side(['rhythm-session']), foe(), {});
    check(side(['rhythm-session'], { assist: 'refresh' }), foe(), { unit: { stats: all(10), daño: ['all 7'], reduce: ['first-attack 7'] }, foe: { carga: [-1, -1] } });
    const azura = { distance: 2, skills: [skill('rhythm-session'), skill('yours-to-climb')] };
    check(side([], { allies: [{ ...azura, acted: true }] }), foe(), { unit: { stats: all(4) } });
    check(side([], { allies: [azura] }), foe(), {});
  });

  it('Jam Session: aliados que ya actuaron', () => {
    const base = { daño: ['all 7'], reduce: ['first-attack 7'], carga: [1, 1] };
    check(side(['jam-session'], { allies: [{ distance: 3, acted: true }, { distance: 4 }] }), foe(), { unit: { stats: [12, 12, 0, 0], ...base } });
    check(side([], { allies: [{ distance: 3, acted: true, skills: [skill('jam-session')] }] }), foe(), { unit: { stats: all(4) } });
  });

  it('las que cuentan casillas: Clash, Lady Knight y Rival Break', () => {
    check(side(['atk-spd-clash-4']), foe(), {});
    check(side(['atk-spd-clash-4'], { penalties: { atk: 7 } }), foe(), { unit: { stats: [7, 7, 0, 0] } }, { moved: 1 });
    check(side(['atk-spd-clash-4'], { penalties: { atk: 7 } }), foe(), { unit: { stats: [17, 10, 0, 0] } }, { moved: 5 });
    check(side(['atk-def-clash-3']), foe(), { unit: { stats: [8, 0, 8, 0] } }, { moved: 4, defends: true });
    check(side(['lady-knight']), foe(), { unit: { stats: all(10), daño: ['all 8'], reduce: ['all 8', 'attacker-special 8'], después: ['divine-vein-flame'] } }, { moved: 2 });
    const target = foe({ bonuses: { atk: 4 }, allies: [{ distance: 1, bonuses: { atk: 6, def: 3 } }] });
    check(side(['a-d-rival-break']), target, { unit: { stats: [16, 0, 13, 0], daño: ['all 7'], reduce: ['all 12', 'attacker-special 12'] } }, { moved: 3 });
    check(side(['a-d-rival-break']), target, { unit: { stats: [16, 0, 13, 0], daño: ['all 7'], reduce: ['attacker-special 12'] } }, { moved: 3, defends: true });
  });

  it('Sly Swift Sparrow y Sly Sturdy Blow: +5 con 2 efectos', () => {
    check(side(['sly-swift-sparrow']), foe(), { unit: { stats: [8, 8, 0, 0], garantizado: 1 } });
    check(side(['sly-sturdy-blow'], { statuses: st('coax', 'hexblade') }), foe(), { unit: { stats: [8, 0, 10, 0], garantizado: 1, daño: ['all 5'] } });
    check(side(['sly-sturdy-blow'], { statuses: st('coax') }), foe({ statuses: st('panic', 'guard') }), {
      unit: { stats: [8, 0, 10, 0], garantizado: 1, daño: ['all 5'] },
      foe: { carga: [-1, -1] },
    });
  });

  it('D A/S/D Bond', () => {
    check(side(['d-a-s-d-bond']), foe(), { unit: { contraataque: true } });
    check(side(['d-a-s-d-bond'], { allies: [{ distance: 3 }], penalties: { spd: 4, res: 4 } }), foe(), { unit: { stats: [10, 14, 10, 0], reduce: ['first-attack 7'], contraataque: true } });
  });
});

describe('skills B de los equipos', () => {
  it('Demonic Shackle y Def/Res Shackle', () => {
    check(side(['demonic-shackle'], special('offensive', 5)), foe(), { unit: { daño: ['all 25'], reduce: ['all 15'], contador: ['unit-first-attack -1'] }, foe: { stats: [0, -4, 0, -4] } });
    check(side(['def-res-shackle']), foe({ statuses: st('panic', 'exposure') }), { unit: { daño: ['all 11', 'all 10'] }, foe: { stats: [0, 0, -4, -4] } });
  });

  it('Atk/Spd Favor y Atk/Def Favor: el mayor total de bonus entre los que tienen Empathy', () => {
    const allies = [{ distance: 5, statuses: ['empathy'], bonuses: { atk: 6, spd: 5, def: 2 } }, { distance: 1, bonuses: { atk: 9, spd: 9, def: 9 } }];
    check(side(['atk-spd-favor'], { allies }), foe(), { unit: { daño: ['all 18'] }, foe: { stats: [0, -4, -4, -4] } });
    check(side(['atk-def-favor'], { allies }), foe(), { unit: { daño: ['all 15'] }, foe: { stats: [-4, 0, -4, -4] } });
    // Al aliado con Empathy: +7 de daño y el propio efecto de Empathy (un tipo de efecto activo).
    check(side([], { allies: [{ distance: 4, skills: [skill('atk-spd-favor')] }], statuses: st('empathy') }), foe(), { unit: { stats: all(1), daño: ['all 7'] } });
  });

  it('Counter Savvy', () => {
    const base = { daño: ['all 8'], reduce: ['all 8'] };
    check(side(['counter-savvy']), foe(), { unit: base, foe: { stats: all(-4) } });
    check(side(['counter-savvy'], { hp: 5, ...special('offensive') }), foe(), { unit: { ...base, contador: ['foe-first-attack -2', 'foe-first-follow-up -2'] }, foe: { stats: all(-4) } }, { defends: true });
    check(side(['counter-savvy'], { hp: 5 }), foe(), {});
  });

  it('Brash Assault 4: sin mirar si el rival puede contraatacar', () => {
    const on = { unit: { 'reduce%': ['first-strike 30'], garantizado: 1 }, foe: { stats: [0, 0, -4, -4] } };
    check(side(['brash-assault-4']), foe(), on);
    check(side(['brash-assault-4'], { hp: 39 }), foe({ hp: 39 }), on);
    check(side(['brash-assault-4']), foe({ hp: 39 }), {});
  });

  it('Detect Aerial: a los rivales con menos Res que su dueña', () => {
    const strong = { stats: { ...STATS, res: 25 } };
    check(side(['s-r-detect-aerial'], strong), foe({ bonuses: { spd: 6 } }), { unit: { daño: ['all 10', 'all 8'] }, foe: { stats: [0, -15, 0, -9] } });
    check(side(['a-r-detect-aerial']), foe(), { unit: { daño: ['all 8'] }, foe: { stats: [-4, 0, 0, -4] } });
    // En el combate de un aliado cuenta la Res de la dueña.
    const owner = (res: number) => ({ allies: [{ distance: 9, skills: [skill('a-r-detect-aerial')], stats: { res } }] });
    check(side([], owner(21)), foe(), { unit: { daño: ['all 10'] }, foe: { stats: [-5, 0, 0, -5] } });
    check(side([], owner(20)), foe(), {});
  });

  it('Black Eagle Reign', () => {
    const unit = { daño: ['all 5'], reduce: ['all 5'], contraataque: true };
    check(side(['black-eagle-reign']), foe(), { unit: { ...unit, potent: ['100/100/-'] }, foe: { stats: [-5, 0, -5, 0] } });
    check(side(['black-eagle-reign']), foe(), { unit, foe: { stats: [-5, 0, -5, 0] } }, { defends: true });
    const strong = side(['black-eagle-reign'], { stats: { ...STATS, res: 40 }, first: true, statuses: st('coax') });
    // Efectos activos de los dos equipos: Coax, Panic y Null Panic → 3.
    check(strong, foe({ statuses: st('panic', 'null-panic') }), { unit: { ...unit, potent: ['100/100/-'] }, foe: { stats: [-8, -3, -8, -3] } }, { defends: true });
  });

  it('Azure Impetus', () => {
    const base = { reduce: ['all 10'] };
    const pen = { stats: [0, -4, -4, -4] };
    const unit = side(['azure-impetus'], special('offensive'));
    check(unit, foe(), { unit: { ...base, daño: ['all 10'], contador: ['unit-first-attack -1'] }, foe: pen }, { moved: 2 });
    check(unit, foe(), { unit: { ...base, daño: ['all 20'], contador: ['unit-first-attack -1', 'unit-first-attack -1'] }, foe: pen }, { moved: 6 });
    check(unit, foe(), { unit: { ...base, daño: ['all 10'] }, foe: pen }, { moved: 2, defends: true });
    // Contra un rival azul anula las skills de todos los demás; si no, solo las de los azules.
    const helper = (weaponType: WeaponTypeId): NearbyUnit => ({ distance: 1, weaponType, skills: [skill('dual-support-4')] });
    const helped = (weapon: WeaponTypeId, helperType: WeaponTypeId) =>
      resolveSkills(side(['azure-impetus']), side([], { weapon, allies: [helper(helperType)] })).defender.activeAuras;
    expect(helped('blue-lance', 'red-tome')).toEqual([]);
    expect(helped('green-axe', 'red-tome')).toEqual(['dual-support-4']);
    expect(helped('green-axe', 'blue-tome')).toEqual([]);
  });

  it('Spd/Res Union: 3 de daño por cada unidad con Union', () => {
    const allies = [{ distance: 6, statuses: ['union'] }, { distance: 6, statuses: ['union'] }, { distance: 1 }];
    const pen = { stats: [0, -4, 0, -4] };
    check(side(['spd-res-union'], { allies }), foe(), { unit: { daño: ['all 10'], reduce: ['all 10'] }, foe: pen });
    // Con Union: 3 unidades → 9 de daño y, por el propio estado, +6 a todo y Union a los cercanos después.
    check(side(['spd-res-union'], { allies, statuses: st('union') }), foe(), { unit: { stats: all(6), daño: ['all 10', 'all 9'], reduce: ['all 10'], después: ['union (allies a 3)'] }, foe: pen });
  });

  it('Patience y No Risk...: Spd de la ficha ≥ 30', () => {
    check(side(['patience']), foe(), { unit: { daño: ['all 4'], reduce: ['all 4'], cura: [7], potent: ['50/100/-'] }, foe: { stats: [-4, 0, -4, -4], impedido: 1, vantage: true } });
    const slow = { stats: { ...STATS, spd: 50 }, battleStats: { ...STATS, spd: 29 } };
    check(side(['patience'], slow), foe(), { unit: { daño: ['all 4'], reduce: ['all 4'], cura: [7] }, foe: { stats: [-4, 0, -4, -4], impedido: 1 } }, { defends: true });
    check(side(['no-risk']), foe(), { unit: { daño: ['all 4'], reduce: ['all 4'], potent: ['50/100/-'] }, foe: { stats: [-4, 0, -4, -4] } });
    check(side(['no-risk'], slow), foe(), {});
  });

  it('Potent Assault, Assault Fighter y Speedtaker 3', () => {
    check(side(['potent-assault']), foe(), { unit: { daño: ['all 6'], potent: ['40/80/25'] }, foe: { stats: [0, -4, -4, 0] } });
    check(side(['assault-fighter']), foe(), { unit: { daño: ['all 4'], reduce: ['all 4'], garantizado: 1 }, foe: { stats: [-4, 0, -4, 0] } });
    // 15 % de 30 = 4,5 → 4: cada efecto se redondea por separado.
    check(side(['speedtaker-3']), foe(), { unit: { daño: ['all 4'] } });
  });

  it('Shield Fighter: solo con Special defensivo', () => {
    check(side(['shield-fighter'], special('offensive')), foe(), { foe: { stats: [-4, -4, 0, 0] } });
    const unit = side(['shield-fighter'], special('defensive'));
    check(unit, foe(), { unit: { reduce: ['defender-special 7'], contador: ['foe-first-attack -1', 'foe-second-hit -1', 'foe-first-follow-up -1'] }, foe: { stats: [-4, -4, 0, 0] } });
    expect(resolveSkills(unit, foe()).attacker.defensiveSpecialTwice).toBe(true);
  });

  it('Binding Barrier: bonus de los 3 aliados con más', () => {
    const base = { daño: ['all 6'], reduce: ['all 6'], cura: [7] };
    const pen = { stats: [-5, -5, -5, 0] };
    const allies = (...totals: number[]) => totals.map((n) => ({ distance: 5, bonuses: { atk: n } }));
    check(side(['binding-barrier'], { allies: allies(9, 9, 1, 1) }), foe(), { unit: base, foe: pen });
    check(side(['binding-barrier'], { allies: allies(9, 9, 2, 1) }), foe(), { unit: { ...base, potent: ['100/100/10'] }, foe: pen });
    check(side(['binding-barrier'], { allies: allies(20, 20) }), foe(), { unit: { ...base, potent: ['100/100/10'], vantage: true }, foe: pen }, { defends: true });
    check(side(['binding-barrier'], { allies: allies(20, 20, 20), first: true }), foe(), { unit: { ...base, potent: ['100/100/10'], vantage: true, desperation: true }, foe: pen }, { defends: true });
  });
});

describe('skills C, sellos y X de los equipos', () => {
  const five = { daño: ['all 5'], reduce: ['first-attack 5'] };
  it('Truly Instigated', () => {
    check(side(['truly-instigated']), foe(), { unit: { stats: all(4), ...five, después: [
      'deep-wounds', 'neutralize-survive-1-hp', 'quita imbue',
      'deep-wounds (foes a 2)', 'neutralize-survive-1-hp (foes a 2)', 'quita imbue (foes a 2)',
    ] } });
    expect(resolveSkills(side(['truly-instigated']), foe()).defender.healingPrevented).toEqual({ combat: true, after: true });
  });

  it('las que alcanzan 3 filas o columnas', () => {
    const near = (id: string): SideOptions => ({ allies: [{ distance: 2, skills: [skill(id)] }] });
    check(side(['strat-assault-4']), foe(), { unit: { daño: ['all 5'] }, foe: { stats: [-4, 0, -4, -4] } });
    check(side(['dual-support-4']), foe(), { unit: { stats: [5, 5, 0, 0], ...five } });
    check(side([], near('dual-support-4')), foe(), { unit: { stats: [5, 5, 0, 0], ...five } });
    check(side(['silence-ward-l'], { penalties: { def: 5 }, ...special('offensive') }), foe(), { unit: { stats: [4, 4, 9, 4], ...five, contador: ['unit-first-attack -1'] } });
    check(side([], near('silence-ward-l')), foe(), { unit: { stats: all(4) } });
    check(side(['shadow-shift-x']), foe(), { unit: { stats: all(4), ...five, después: ['heal 7'] } });
    check(side([], near('shadow-rush-x')), foe(), { unit: { stats: all(4), después: ['heal 7'] } });
    check(side([], near('null-uplift-a-s')), foe(), { unit: { stats: [5, 5, 0, 0], daño: ['all 5'] } });
  });

  it('Distant Guard 3 y Close Guard 3: solo a los aliados', () => {
    const guarded = (id: string, weapon: WeaponTypeId) => resolveSkills(side([], { allies: [{ distance: 2, skills: [skill(id)] }] }), foe({ weapon })).attacker.stats.def;
    expect(guarded('distant-guard-3', 'red-tome')).toBe(24);
    expect(guarded('distant-guard-3', 'red-sword')).toBe(20);
    expect(guarded('close-guard-3', 'red-sword')).toBe(24);
    check(side(['close-guard-3']), foe(), {});
  });

  it('Briar Save: según el arma del rival', () => {
    const on = { reduce: ['first-attack 5'] };
    check(side(['a-d-briar-p-save']), foe(), { unit: { stats: [4, 0, 4, 0], ...on } });
    check(side(['a-d-briar-p-save']), foe({ weapon: 'red-tome', range: 2 }), {});
    check(side(['a-r-briar-n-save']), foe(), { unit: { stats: [4, 0, 0, 4], ...on } });
    expect(resolveSkills(side(['a-d-briar-p-save']), foe({ statuses: st('hexblade') })).defender.damage.lowerDefense).toBe(false);
  });

  it('Covetous One, Mending Heart, Dark Beast Agility e Incite Atk/Spd', () => {
    check(side(['covetous-one']), foe(), { unit: { stats: [5, 0, 0, 5], daño: ['all 7'], reduce: ['all 7'] } });
    check(side(['mending-heart']), foe(), { unit: { stats: all(4), después: ['heal 7'] }, foe: { carga: [-1, -1] } });
    check(side([], { allies: [{ distance: 2, skills: [skill('mending-heart')] }] }), foe(), { unit: { después: ['heal 7'] } });
    check(side(['dark-beast-agility']), foe({ allies: [{ distance: 1, skills: [skill('dual-support-4')] }] }), { unit: five, foe: { stats: [-4, -4, -4, 0] } });
    check(side(['incite-atk-spd'], { allies: [{ distance: 1 }] }), foe(), { unit: { stats: [3, 3, 0, 0] } });
    check(side(['incite-atk-spd'], { allies: [{ distance: 1 }, { distance: 1 }] }), foe(), {});
  });

  it('Instruct 4: el mayor Great Talent de los aliados, por stat', () => {
    const allies = [{ distance: 5, greatTalent: { atk: 6, spd: 12 } }, { distance: 1, greatTalent: { atk: 8 } }];
    check(side(['instruct-4'], { allies }), foe(), { unit: { stats: [8, 9, 0, 0], ...five } });
  });

  it('A/S Outcry Dull', () => {
    const allies = [{ distance: 5, statuses: ['neutralize-bonuses'] }];
    check(side(['a-s-outcry-dull'], { allies }), foe(), { unit: { stats: [3, 3, 0, 0], daño: ['all 6'] } }, { moved: 3 });
  });

  it('Favor Echo', () => {
    check(side(['favor-echo']), foe(), {});
    check(side(['favor-echo'], { allies: [{ distance: 7, statuses: ['empathy'] }] }), foe(), { unit: { daño: ['all 10'] } });
    check(side([], { statuses: st('empathy'), allies: [{ distance: 7, skills: [skill('favor-echo')] }] }), foe(), { unit: { stats: all(1), daño: ['all 5'] } });
  });

  it('Resonance 3: 20 % de (HP máximos − 20) si puede atacar', () => {
    const r = resolveSkills(side(['resonance-3']), foe()).attacker;
    expect(r.combatBeginsDamageIfAttacks).toEqual([{ attacks: 'self', amount: 4 }]);
  });
});

describe('anillos de Engage', () => {
  const sp = special('offensive', 4);
  it('están los 15, cada uno con su Emblem Hero', () => {
    const rings = data.skills.filter((s) => s.slot === 'emblem');
    expect(rings).toHaveLength(15);
    for (const r of rings) expect(data.unitsById.has((r as { emblemUnit?: string }).emblemUnit ?? ''), r.id).toBe(true);
  });

  it('12 suman 4 de daño por punto de cooldown al activar el Special', () => {
    const plus = data.skills.filter((s) => s.slot === 'emblem' && resolveSkills(side([s], sp), foe()).attacker.damage.boosts.some((b) => b.on === 'attacker-special' && b.amount === 1600));
    expect(plus).toHaveLength(12);
    expect(plus.map((s) => s.id)).not.toContain('emblem-ike');
  });

  const four = { daño: ['attacker-special 16'] };
  it('Eirika: primer combate, alcance 1 y sin Special de área', () => {
    check(side(['emblem-eirika'], { ...sp, first: true }), foe(), { unit: { ...four, stats: [-4, 0, 0, 0], dosVeces: true } });
    check(side(['emblem-eirika'], sp), foe(), { unit: four });
    check(side(['emblem-eirika'], { ...special('before-combat', 4), first: true }), foe(), { unit: four });
  });

  it('Hector y Leif: si inicia el rival', () => {
    const capped = { unit: { ...four, potent: ['50/100/-'], tope: ['follow-up 1'] } };
    check(side(['emblem-hector'], sp), foe(), capped, { defends: true });
    check(side(['emblem-hector'], sp), foe(), { unit: four });
    const leif = { triangleAdvantage: true, affinityNeutralized: true };
    expect(resolveSkills(foe(), side(['emblem-leif'])).defender).toMatchObject(leif);
    // A 3 casillas o menos, una vez por turno.
    const used = { flags: ['turn-effect-used' as const] };
    check(side(['emblem-hector'], { ...sp, ...used }), foe(), { unit: { ...four, potent: ['50/100/-'] } }, { defends: true });
    expect(resolveSkills(foe(), side(['emblem-leif'], used)).defender).not.toMatchObject(leif);
  });

  it('Ike, Lucina, Roy y Sigurd', () => {
    check(side(['emblem-ike'], sp), foe({ weapon: 'red-tome', range: 2 }), { unit: { 'reduce%': ['either-special-ready 40 x1'] } });
    check(side(['emblem-ike'], sp), foe(), {});
    check(side([], { allies: [{ distance: 3, skills: [skill('emblem-lucina')], flags: ['turn-effect-used'] }] }), foe(), {}, { defends: true });
    check(side(['emblem-roy'], { ...sp, flags: ['turn-effect-used'] }), foe(), { unit: four }, { defends: true });
    check(side([], { allies: [{ distance: 3, skills: [skill('emblem-lucina')] }] }), foe(), { unit: { 'reduce%': ['first-attack 40'] } }, { defends: true });
    check(side(['emblem-roy'], sp), foe(), { unit: { ...four, sobrevive: true } }, { defends: true });
    check(side(['emblem-sigurd'], sp), foe(), { unit: { daño: ['attacker-special 6'] } }, { moved: 3 });
    check(side(['emblem-sigurd'], sp), foe(), { unit: { daño: ['attacker-special 8'] } }, { moved: 6 });
  });
});

describe('estados que faltaban', () => {
  const status = (id: string, expected: Expected, o: SideOptions = {}, foeOptions: SideOptions = {}, ctx: Ctx = {}) =>
    check(side([], { statuses: st(id), ...o }), foe(foeOptions), expected, ctx);

  it('por penalizaciones y bonus', () => {
    status('draconic-hex', { foe: { stats: [-7, -10, -10, -5] } }, {}, { penalties: { atk: 3, res: 7 } });
    status('foe-penalty-doubler', { foe: { stats: [-3, 0, 0, -7] } }, {}, { penalties: { atk: 3, res: 7 } });
    status('grand-strategy', { unit: { stats: [14, 0, 0, 0] } }, { penalties: { atk: 7 } });
    status('fringe-bonus', { unit: { stats: [6, 4, 0, 0] } }, { bonuses: { atk: 3, spd: 4 }, allies: [{ distance: 2, bonuses: { atk: 6 } }, { distance: 3, bonuses: { def: 9 } }] });
    status('sabotage', { unit: { stats: [-6, 0, 0, 0] } }, { allies: [{ distance: 1, penalties: { atk: 6 } }] });
    status('relax', { unit: { stats: [10, 4, 4, 4], reduce: ['all 7'] } }, { allies: [{ distance: 2, penalties: { atk: 6 } }] });
    // Las penalizaciones propias no cuentan para el bonus, pero se anulan.
    status('relax', { unit: { stats: [9, 4, 4, 4], reduce: ['all 7'] } }, { penalties: { atk: 5 } });
  });

  it('por casillas', () => {
    status('incited', { unit: { stats: all(3) } }, {}, {}, { moved: 4 });
    status('incited', {}, {}, {}, { moved: 4, defends: true });
    status('truly-incited', { unit: { stats: all(6) } }, {}, {}, { moved: 3, defends: true });
  });

  it('por aliados con el mismo estado', () => {
    const allies = (id: string, n: number, distance = 1) => ({ allies: Array.from({ length: n }, () => ({ distance, statuses: [id] })) });
    status('triangle-attack', { unit: { dosVeces: true } }, allies('triangle-attack', 2, 2));
    status('triangle-attack', {}, allies('triangle-attack', 1));
    status('dual-strike', { unit: { dosVeces: true } }, allies('dual-strike', 1));
    status('dual-strike', {}, allies('dual-strike', 1, 2));
    status('union', { unit: { stats: all(8), después: ['union (allies a 3)'] } }, allies('union', 4, 9));
    status('laws-of-sacae', { unit: { stats: all(4), daño: ['all 6'], reduce: ['all 6'], después: ['share-spoils-plus', 'share-spoils-plus (foes a 2)'] } }, allies('laws-of-sacae', 1, 9));
    status('divinely-inspiring', { unit: { stats: all(6), contador: ['foe-first-attack -2'], cura: [8] } }, allies('divinely-inspiring', 3, 3));
  });

  it('Empathy: tipos de efectos en los dos equipos, sin repetir', () => {
    status('empathy', { unit: { stats: all(3) } }, { allies: [{ distance: 8, statuses: ['empathy', 'coax'] }] }, { statuses: st('coax', 'null-panic') });
  });

  it('Goddess of Fate, Fire Emblem y Prof’s Guidance', () => {
    status('goddess-of-fate', { unit: { stats: all(5), tope: ['first-attack 1'] } }, { first: true });
    status('fire-emblem', { unit: { stats: [6, 0, 0, 0], reduce: ['first-attack 10'] } }, { allies: [{ distance: 1, bonuses: { atk: 6 } }] });
    status('profs-guidance', { unit: { stats: all(5), después: ['contador -1'] } });
  });

  it('Fell Spirit: −6 si alguien lleva anillo', () => {
    status('fell-spirit', { foe: { stats: all(-4) } });
    check(side([], { statuses: st('fell-spirit') }), side(['emblem-byleth'], { weapon: 'blue-lance' }), { foe: { stats: all(-6) } });
  });

  it('las reducciones "una vez" del Special pasan a dos; las del anillo, no', () => {
    const times = (statusId: string, ...ids: string[]) =>
      resolveSkills(side(ids, { statuses: st(statusId) }), foe({ range: 2, weapon: 'red-tome' })).attacker.damage.percentReductions.map((p) => p.times);
    expect(times('fell-spirit', 'ice-wall')).toEqual([2]);
    expect(times('profs-guidance', 'ice-wall', 'emblem-ike')).toEqual([2, 1]);
    expect(times('magic-twin-save', 'ice-wall')).toEqual([2]);
    expect(times('physical-twin-save', 'ice-wall')).toEqual([1]);
  });

  it('Ploy y Schism anulan otros estados; Feud, las skills de los aliados', () => {
    check(side([], { statuses: st('bonus-doubler', 'ploy'), bonuses: { atk: 6 } }), foe(), {});
    check(side([], { statuses: st('dual-strike', 'schism'), allies: [{ distance: 1, statuses: ['dual-strike'] }] }), foe(), {});
    check(side([], { statuses: st('feud'), allies: [{ distance: 1, skills: [skill('dual-support-4')] }] }), foe(), {});
  });

  it('efectividad dada o anulada', () => {
    const r = resolveSkills(side([], { statuses: st('effective-against-dragons') }), foe({ statuses: st('neutralize-effective-against-dragons', 'fire-emblem') }));
    expect(r.attacker.effectiveAgainst).toEqual(['breath']);
    expect(r.defender.effectivenessNeutralized).toEqual(['infantry', 'armored', 'cavalry', 'flying', 'breath']);
  });
});
