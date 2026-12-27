/**
 * Lo que corrigió el repaso de las reglas contra la wiki del 2026-12-24, regla por regla. Fuentes: páginas
 * "Skill interaction", "Treachery", "Cancel Affinity (status effect)", "Grand Strategy", "Goddess of Fate" y
 * "Share Spoils", y las plantillas LowerDefRes, Twin Special DR, CombatDamage, DamageBoostFromDamageReduction
 * y Galeforce notes. Las reglas, en docs/mecanicas/combate.md §5, §8, §9 y §10, estados.md y mapa.md §8.
 */
import { describe, expect, it } from 'vitest';
import cSkills from '../../data/effects/c.json';
import weapons from '../../data/effects/weapons.json';
import { areaSpecialDamage, runBattle, type SkillData, type SkillEffectBlock } from '../../src/engine';
import type { BattleUnit } from '../../src/engine/battle';
import { simulateCombat, type CombatInput } from '../../src/engine/combat/simulate';
import { resolveSkills } from '../../src/engine/skills/resolve';
import { triangleEffect } from '../../src/engine/triangle';
import { ALFONSE, fighter, skill } from './fixtures';
import { SWORD, adjust, afterCombat, at, attack, combat, move, nextTurn, on, over, passive, run, setUp } from './map-setup';
import { STATS, changes, foe, side, special, st } from './skill-check';

const real = (id: string, effects: unknown) => passive(id, effects as SkillEffectBlock[]);
type Extra = Parameters<typeof fighter>[2];

describe('Special de área', () => {
  const area = (own: { skills?: SkillData[]; extra?: Extra } = {}, target: Extra = {}) => {
    const attacker: BattleUnit = fighter(ALFONSE, ['silver-sword-plus', 'blazing-flame', ...(own.skills ?? [])], { specialCount: 0, ...own.extra });
    return areaSpecialDamage(attacker, fighter(ALFONSE, ['silver-sword-plus'], target))!;
  };

  it('"usa la menor entre Def y Res" también vale en el área, salvo si el texto lo limita al combate', () => {
    // Alfonse: Def 32 y Res 22. Con la menor, como si tuviera 10 menos de Def.
    const lower = area({}, { penalties: { def: 10 } });
    expect(lower).toBeGreaterThan(area());
    expect(area({ skills: [real('mermaid-bow', weapons['mermaid-bow'].effects)] })).toBe(lower);
    // Azure Twin Edge: "during combat (excluding area-of-effect Specials)".
    expect(area({ skills: [real('azure-twin-edge', weapons['azure-twin-edge'].effects)] })).toBe(area());
  });

  it('Ally Support es un bonus de durante el combate: no baja el daño de área', () => {
    const partner = (allySupport: 'S') => ({ situation: { allies: [{ distance: 1, allySupport }] } });
    expect(area({}, partner('S'))).toBe(area());
  });

  it('Ploy solo anula Treachery durante el combate', () => {
    const bonuses = { atk: 6, spd: 6 };
    const withStatuses = (...ids: string[]) => ({ extra: { bonuses, statuses: st(...ids) } });
    expect(area(withStatuses('treachery')) - area(withStatuses())).toBe(12);
    expect(area(withStatuses('treachery', 'ploy'))).toBe(area(withStatuses('treachery')));
    const inCombat = (...ids: string[]) => changes(resolveSkills(side([], { bonuses, statuses: st(...ids) }), foe()).attacker, STATS)['daño'];
    expect([inCombat('treachery'), inCombat('treachery', 'ploy')]).toEqual([['all 12'], undefined]);
  });
});

describe('Twin Save: solo repite las reducciones "una vez por combate" del Special', () => {
  const twin = real('a-d-twin-f-save', cSkills['a-d-twin-f-save'].effects);
  const once = { ...combat('muro', { then: [{ type: 'damage-reduction', percent: 40, on: 'either-special-ready', once: true }] }), slot: 'special', cooldown: 3, special: { trigger: 'offensive' } } as unknown as SkillData;
  const archer = { weapon: 'colorless-bow', range: 2 } as const;
  const resolved = (...skills: SkillData[]) => resolveSkills(side([], archer), side(skills, special('defensive'))).defender;

  it('la de Flame Wall actúa dos veces', () => {
    const cuts = (...skills: SkillData[]) => resolved(...skills).damage.percentReductions.reduce((sum, r) => sum + (r.times ?? 0), 0);
    expect([cuts(once), cuts(once, twin)]).toEqual([1, 2]);
  });

  it('un Special que reduce cada vez que se activa no se duplica; con Shield Fighter, sí', () => {
    expect(resolved(twin).defensiveSpecialTwice).toBe(false);
    expect(resolved(skill('shield-fighter')).defensiveSpecialTwice).toBe(true);
  });
});

describe('el estado Cancel Affinity', () => {
  it('solo invierte la afinidad del rival: la propia sigue contando', () => {
    const none = { affinity: 0, cancelAffinity: 0 } as const;
    const status = { affinity: 0, cancelAffinity: 3, keepsAffinity: true } as const;
    // En desventaja contra Triangle Adept 3: 20 − 20 = 0 %.
    expect(triangleEffect('blue', 'green', status, { ...none, affinity: 20 }).percent).toBe(0);
    // Con Triangle Adept 3 propio: 40 %. Con la skill Cancel Affinity 3 se anulaba: 20 %.
    expect(triangleEffect('blue', 'red', { ...status, affinity: 20 }, none).percent).toBe(40);
    expect(triangleEffect('blue', 'red', { affinity: 20, cancelAffinity: 3 }, none).percent).toBe(20);
  });

  it('el estado la conserva y la skill no', () => {
    const keeps = (skills: string[], ...ids: string[]) => resolveSkills(side(skills, { statuses: st(...ids) }), foe()).attacker.keepsAffinity;
    expect([keeps([], 'cancel-affinity'), keeps(['cancel-affinity-3']), keeps(['cancel-affinity-3'], 'cancel-affinity')]).toEqual([true, false, false]);
  });
});

describe('golpe a golpe', () => {
  const S = { atk: 40, spd: 30, def: 30, res: 30 };
  const fight = (atk: number, defender: Partial<CombatInput['defender']>) =>
    simulateCombat({
      attacker: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: { ...S, atk } },
      defender: { weaponType: 'red-sword', range: 1, maxHp: 99, hp: 99, stats: S, ...defender },
    });

  it('el daño reducido que vuelve cuenta lo que evita sobrevivir con 1 HP: 45 de daño contra 10 HP → +36', () => {
    const reflect = { damage: { damageFromReduction: [{ from: 'first-attack' as const }] } };
    const counter = (more: object) => fight(75, { hp: 10, ...reflect, ...more }).strikes.at(-1)!;
    expect(counter({ survive: true })).toMatchObject({ side: 'defender', damage: 10 + 36 });
    // Sin caer, no reduce nada.
    expect(counter({ hp: 99 }).damage).toBe(10);
  });

  it('Dosing Fang no suma su daño inicial al de los demás: cuenta el mayor', () => {
    const start = (sum: number) => fight(40, { combatBeginsDamage: sum, combatBeginsDamageAlone: [{ amount: 8 }] }).defender.combatBeginsDamage;
    expect([start(0), start(7), start(14)]).toEqual([8, 8, 14]);
    const fang = real('dosing-fang', weapons['dosing-fang'].effects);
    const mirror = combat('espejo', { then: [{ type: 'combat-begins-damage', target: 'foe', amount: 7 }] });
    const target = resolveSkills(side([fang, mirror]), foe()).defender;
    expect([target.combatBeginsDamage, target.combatBeginsDamageAlone]).toEqual([7, [{ amount: 8 }]]);
  });

  it('Savage Breath compara su Atk con la Res del rival al empezar el combate, sin lo que sube en él', () => {
    const breath = real('savage-breath', weapons['savage-breath'].refineEffects.skill1);
    const hits = (atk: number) => changes(resolveSkills(side([breath], { stats: { ...STATS, atk } }), foe()).attacker, STATS)['daño'];
    expect(hits(21)).toBeDefined();
    // 20 = 20 al empezar, aunque el refinado dé Atk +4.
    expect(hits(20)).toBeUndefined();
  });
});

describe('Grand Strategy: las penalizaciones no se van al actuar', () => {
  const weak = (...more: string[]) => adjust({ unit: 'blue-0', penalties: { atk: 7, def: 5 }, statuses: ['exposure', ...more] });
  const smoke = on('humo', 'after-acting', [
    { type: 'inflict-status', target: { who: 'foes', within: 20 }, status: 'discord' },
    { type: 'stat-penalty', target: { who: 'foes', within: 20 }, stats: { atk: 7, def: 3 } },
  ]);
  const m = setUp([{}], [{ skills: [smoke] }]);

  it('siguen después de actuar; sin el estado, se quitan', () => {
    const acted = (...more: string[]) => at(m, 'blue-0', run(m, [weak(...more), move('blue-0', 'a2')]));
    expect(acted()).toMatchObject({ penalties: {}, statuses: [] });
    expect(acted('grand-strategy')).toMatchObject({ penalties: { atk: 7, def: 5 }, statuses: ['exposure', 'grand-strategy'] });
  });

  it('al empezar el turno siguiente se va el estado con ellas, y quedan las que llegaron después de actuar', () => {
    const s = nextTurn(m, run(m, [weak('grand-strategy'), move('blue-0', 'a2'), move('red-0', 'h9')]));
    // El −7 de Atk volvió a llegarle; de Def solo le queda el −3 nuevo.
    expect(at(m, 'blue-0', s)).toMatchObject({ penalties: { atk: 7, def: 3 }, statuses: ['discord'], sinceActing: null });
  });

  it('si algo le quita el estado, se van en ese momento', () => {
    const cleanse = on('limpia', 'after-acting', [{ type: 'neutralize-effects', target: { who: 'foes', within: 20 }, kind: 'bonus' }]);
    const other = setUp([{}], [{ skills: [cleanse] }]);
    const s = run(other, [weak('grand-strategy'), move('blue-0', 'a2'), move('red-0', 'h9')]);
    expect(at(other, 'blue-0', s)).toMatchObject({ penalties: {}, statuses: [] });
  });
});

describe('False Start al empezar el turno', () => {
  const own = on('propia', 'start-of-turn', [
    { type: 'heal', target: 'unit', amount: 10 },
    { type: 'stat-bonus', target: 'unit', stats: { atk: 6 } },
    { type: 'damage', target: { who: 'foes', within: 20 }, amount: 5 },
    { type: 'divine-vein', vein: 'divine-vein-flame', area: { within: 0 }, turns: 1 },
  ]);
  const start = (red: Parameters<typeof setUp>[1], ally: SkillData[], ...statuses: string[]) => {
    const m = setUp([{ skills: [own] }, { skills: ally }], red);
    // Tras actuar en el turno 1, llega herida al 2.
    const s = nextTurn(m, run(m, [move('blue-0', 'a2'), adjust({ unit: 'blue-0', hp: 10, statuses }, { unit: 'red-4', hp: 20 })]));
    return { hp: at(m, 'blue-0', s).hp, atk: at(m, 'blue-0', s).bonuses.atk, rival: at(m, 'red-4', s).hp, veins: Object.keys(s.veins).length };
  };

  it('ya puesto, frena todo; si le llega en ese momento, solo el daño, la curación y las Divine Veins', () => {
    const inflict = on('saint', 'start-of-turn', [{ type: 'inflict-status', target: { who: 'foes', within: 20 }, status: 'false-start' }]);
    expect(start([], [])).toEqual({ hp: 20, atk: 6, rival: 15, veins: 1 });
    expect(start([], [], 'false-start')).toEqual({ hp: 10, atk: undefined, rival: 20, veins: 0 });
    // En el turno 1 también le llega: actúa y lo pierde antes del 2.
    expect(start([{ skills: [inflict] }], [])).toEqual({ hp: 10, atk: 6, rival: 20, veins: 0 });
  });

  it('si se lo quitan en ese momento, después actúan su daño y su curación, y nada más', () => {
    const recovery = on('recovery', 'start-of-turn', [{ type: 'neutralize-effects', target: { who: 'allies', within: 20 }, kind: 'penalty' }]);
    expect(start([], [recovery], 'false-start')).toEqual({ hp: 20, atk: undefined, rival: 15, veins: 0 });
  });
});

describe('Bunny Fang mira sus HP después de la curación y del daño de después del combate', () => {
  const fang = real('bunny-fang', weapons['bunny-fang'].effects);
  const change = (type: 'heal' | 'damage', amount: number) => ({ ...afterCombat(type, [{ type, target: 'unit', amount }]), slot: 'b' }) as SkillData;
  const count = (hp: number, ...more: SkillData[]) => runBattle(fighter(ALFONSE, ['silver-sword-plus', 'blazing-flame', fang, ...more], { hp }), fighter(ALFONSE, [])).attacker.specialCountEnd;

  it('una curación que la sube del 75 % lo impide, y un daño que la baja lo activa', () => {
    // Alfonse: 43 HP; el 75 % son 32,25. Ataca una vez (contador 4 → 3) a un rival sin arma.
    const idle = count(43);
    expect(count(32)).toBe(idle! - 2);
    expect(count(32, change('heal', 6))).toBe(idle);
    expect(count(36, change('damage', 6))).toBe(idle! - 2);
  });
});

describe('HP fuera del combate', () => {
  const lose = (more: object = {}) => [{ type: 'damage', target: { who: 'foes', within: 20, ...more }, amount: 7 }] as never;
  const hpOf = (red: Parameters<typeof setUp>[1], ally: SkillData[], steps: Parameters<typeof run>[1], ...statuses: string[]) => {
    const m = setUp([{ at: 'c4', skills: [SWORD] }, { skills: ally }], red);
    return at(m, 'blue-1', run(m, [adjust({ unit: 'blue-1', hp: 20, statuses }), ...steps])).hp;
  };

  it('En Garde también anula el daño de las skills del mapa y el de después del combate de otros', () => {
    const acting = on('humo', 'after-acting', lose());
    const poison = afterCombat('veneno', lose({ around: 'foe' }));
    const after = [{ at: 'c6', skills: [poison] }] as const;
    expect([hpOf([{ skills: [acting] }], [], [over, move('red-0', 'h9')]), hpOf([{ skills: [acting] }], [], [over, move('red-0', 'h9')], 'en-garde')]).toEqual([13, 20]);
    expect([hpOf(after, [], [attack('blue-0', 'c5', 'red-0')]), hpOf(after, [], [attack('blue-0', 'c5', 'red-0')], 'en-garde')]).toEqual([13, 20]);
  });

  it('al empezar el turno, quien pierde Deep Wounds en ese momento sí se cura (Odd Recovery); con una asistencia, no (Restore+)', () => {
    const cure = (target: object | string) => [{ type: 'neutralize-effects', target, kind: 'penalty' }, { type: 'heal', target, amount: 5 }] as never;
    const allies = { who: 'allies', within: 20 };
    const m = setUp([{ skills: [on('recovery', 'start-of-turn', cure(allies))] }, {}]);
    // Actúa antes de recibirlo, así que llega con él al turno 2.
    const wounded = (unit: string) => adjust({ unit, hp: 20, statuses: ['deep-wounds'] });
    expect(at(m, 'blue-1', nextTurn(m, run(m, [move('blue-1', 'b2'), wounded('blue-1')]))).hp).toBe(25);
    const other = setUp([{ skills: [on('restore', 'after-acting', cure(allies))] }, {}]);
    expect(at(other, 'blue-1', run(other, [wounded('blue-1'), move('blue-0', 'a2')]))).toMatchObject({ hp: 20, statuses: [] });
  });
});

describe('Goddess of Fate: el tope de 1 es uno por turno para todo el equipo', () => {
  const guarded = adjust({ unit: 'red-0', statuses: ['goddess-of-fate'] }, { unit: 'red-1', statuses: ['goddess-of-fate'] });
  const m = setUp([{ at: 'c4', skills: [SWORD] }, { at: 'e4', skills: [SWORD] }], [{ at: 'c6' }, { at: 'e6' }]);
  const lost = (id: string, s: ReturnType<typeof nextTurn>) => at(m, id).hp - at(m, id, s).hp;

  it('protege al primero al que atacan y no al segundo; al turno siguiente vuelve', () => {
    const s = run(m, [guarded, attack('blue-0', 'c5', 'red-0'), over, attack('blue-1', 'e5', 'red-1')]);
    expect(lost('red-0', s)).toBe(1);
    expect(lost('red-1', s)).toBeGreaterThan(1);
    expect(Object.keys(s.sides.red.used)).toEqual(['goddess-of-fate#combat']);
    expect(nextTurn(m, s).sides.red.used).toEqual({});
  });

  it('no se gasta en un combate en que el rival no llega a atacar', () => {
    // Las unidades rojas van sin arma: quien ataca es azul, con el estado, y no recibe golpes.
    const s = run(m, [adjust({ unit: 'blue-0', statuses: ['goddess-of-fate'] }), attack('blue-0', 'c5', 'red-0')]);
    expect(s.sides.blue.used).toEqual({});
    const spent = run(m, [guarded, attack('blue-0', 'c5', 'red-0')]);
    expect(spent.sides.red.used).toEqual({ 'goddess-of-fate#combat': 1 });
  });
});

describe('Share Spoils', () => {
  const mark = (status: string, ...ids: string[]) => adjust(...ids.map((unit) => ({ unit, hp: 1, statuses: [status] })));

  it('da otra acción por cada rival con el estado; Share Spoils+, una por turno en el equipo', () => {
    const m = setUp([{ at: 'c4', skills: [SWORD] }, { at: 'e4', skills: [SWORD] }], [{ at: 'c6' }, { at: 'e6' }]);
    const again = (status: string) => {
      const s = run(m, [mark(status, 'red-0'), attack('blue-0', 'c5', 'red-0'), over, mark(status, 'red-1'), attack('blue-1', 'e5', 'red-1')]);
      return ['blue-0', 'blue-1'].map((id) => !at(m, id, s).acted);
    };
    expect(again('share-spoils')).toEqual([true, true]);
    expect(again('share-spoils-plus')).toEqual([true, false]);
  });

  it('va antes que una skill con prioridad, que queda sin gastar', () => {
    const light = afterCombat('prioridad', [{ type: 'another-action', target: 'unit', priority: true }]);
    const m = setUp([{ at: 'c4', skills: [SWORD, light] }], [{ at: 'c6' }]);
    const used = (status: string) => Object.keys(at(m, 'blue-0', run(m, [mark(status, 'red-0'), attack('blue-0', 'c5', 'red-0')])).used);
    expect(used('share-spoils')).toEqual(['share-spoils#again']);
    expect(used('exposure')).toEqual(['prioridad#again']);
  });
});
