/**
 * data/effects/: los efectos de todas las skills del catálogo. Comprueba que no
 * falte ninguna, que sean válidas y que el motor pueda hacer un combate con
 * cada una (con cada refinado, en los dos lados y en dos situaciones).
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { refineImplementedWeapon } from '../../src/data/catalogSkills';
import { loadAllSkills } from '../../src/data/effects';
import { asSacredSeal, resolveSkills, runBattle, skillUsageProblems, weaponTypeInfo, type BattleUnit, type SkillData, type UnitData, type WeaponSkillData } from '../../src/engine';

const byHand = loadGameData();
const catalog = await loadCatalog();
const catalogById = new Map(catalog.skills.map((s) => [s.id, s]));
const game = await loadAllSkills(byHand, catalogById, catalog.descriptions);
const composed = game.skills.filter((s) => !byHand.skillsById.has(s.id));

describe('skills con efectos (data/effects/)', () => {
  it('están todas las del catálogo', () => {
    expect(catalog.skills.filter((c) => !game.skillsById.has(c.id)).map((c) => c.id)).toEqual([]);
  });

  it('las que no hacen nada en combate dicen por qué', () => {
    // Sin efectos, sin parte de mapa y sin stats: solo si la descripción lo dice todo.
    const empty = composed.filter(
      (s) =>
        s.slot !== 'special' && s.effects.length === 0 && !s.mapPart && !s.otherModes && !s.pending && !s.statModifiers && !s.specialCooldownChange &&
        !(s.slot === 'weapon' && s.refineEffects),
    );
    expect(empty.map((s) => s.id)).toEqual([]);
  });

  it('ninguna tiene una parte sin escribir', () => {
    expect(game.skills.filter((s) => s.mapPart !== undefined || s.pending !== undefined).map((s) => s.id)).toEqual([]);
  });

  it('las que describen un Style lo tienen, o dan el estado que lo da', () => {
    const has = (s: SkillData) => /"type":"style"|"range-2-style"/.test(JSON.stringify([s.effects, s.slot === 'weapon' ? s.refineEffects : null]));
    const described = game.skills.filter((s) => /estilo [A-Z]|\bStyle\b/i.test([s.id, `${s.id}#skill1`].map((k) => catalog.descriptions.get(k) ?? '').join(' ')));
    expect(described.length).toBeGreaterThan(50);
    expect(described.filter((s) => !has(s)).map((s) => s.id)).toEqual([]);
  });

  it('ninguna frena a 2 casillas a los de alcance 2 sin frenar a los demás: eso es media explicación del estado Bulwark, no un efecto suyo', () => {
    const stops = (s: SkillData) =>
      [...s.effects, ...(s.slot === 'weapon' ? Object.values(s.refineEffects ?? {}).flat() : [])].flatMap((b) => (b.when === 'always' ? b.then : [])).flatMap((p) => (p.type === 'obstruct' ? [p] : []));
    expect(game.skills.filter((s) => stops(s).some((p) => p.range2 === 2) && !stops(s).some((p) => p.range1)).map((s) => s.id)).toEqual([]);
  });

  it('las asistencias llegan tan lejos como dice el catálogo', () => {
    const reach = (s: SkillData) => s.effects.flatMap((b) => (b.when === 'always' ? b.then : [])).find((p) => p.type === 'assist-range')?.spaces ?? 1;
    expect(game.skills.filter((s) => s.slot === 'assist' && reach(s) !== catalogById.get(s.id)!.range).map((s) => s.id)).toEqual([]);
  });

  it('todos los refinados saben qué efectos tienen', () => {
    const unknown = game.skills.flatMap((s) =>
      s.slot === 'weapon'
        ? (catalogById.get(s.id)?.refines ?? []).filter((r) => !refineImplementedWeapon(s, catalogById.get(s.id)!, r.path, catalog.descriptions)).map((r) => `${s.id}#${r.path}`)
        : [],
    );
    expect(unknown).toEqual([]);
  });

  it('tienen el Atk +2 de las bestias transformadas todas las armas que lo dicen, y solo esas', () => {
    const wrong = catalog.skills
      .filter((c) => c.category === 'weapon')
      .flatMap((c) =>
        [null, ...(c.refines ?? []).map((r) => r.path)].flatMap((path) => {
          const text = (path && catalog.descriptions.get(`${c.id}#${path}`)) ?? catalog.descriptions.get(c.id) ?? '';
          if (!/transformada/i.test(text)) return [];
          const base = game.skillsById.get(c.id)!;
          const weapon = path && base.slot === 'weapon' ? refineImplementedWeapon(base, c, path, catalog.descriptions)! : base;
          const has = JSON.stringify(weapon.effects).includes('"flag":"transformed"},"then":[{"type":"stat-boost","stats":{"atk":2}');
          return has === /transformada[^.]*(\(Rem\. \+\d\)[^.]*)?Atk \+2(?!\d)/i.test(text) ? [] : [`${c.id}#${path}`];
        }),
      );
    expect(wrong).toEqual([]);
  });

  it('las armas que solo son eficaces refinadas tienen esa eficacia (Binding Blade, Geirskögul, Spear of Assal)', () => {
    const effective = (id: string, path: string) => {
      const weapon = refineImplementedWeapon(game.skillsById.get(id) as WeaponSkillData, catalogById.get(id)!, path, catalog.descriptions);
      return weapon?.effectiveAgainst;
    };
    expect(effective('binding-blade', 'atk')).toEqual(['breath']);
    expect(effective('geirskogul', 'skill1')).toEqual(['breath']);
    expect(effective('spear-of-assal', 'spd')).toEqual(['cavalry']);
    expect((game.skillsById.get('binding-blade') as WeaponSkillData).effectiveAgainst ?? []).toEqual([]);
  });
});

describe('Black Yule Lance', () => {
  const lance = game.skillsById.get('black-yule-lance')!;
  const stubborn: SkillData = {
    id: 'test-survive', name: 'Test', wikiPage: '(ficticio)', slot: 'b', exclusive: false,
    effects: [{ when: 'during-combat', then: [{ type: 'survive-lethal' }] }],
  };
  const against = (statuses: string[]) => {
    const side = { weapon: weaponTypeInfo('blue-lance'), range: 1, hp: 40, maxHp: 40, stats: { atk: 40, spd: 30, def: 20, res: 20 }, situation: {} } as const;
    return resolveSkills(
      { ...side, skills: [lance] },
      { ...side, skills: [stubborn], statuses: statuses.map((id) => game.statusesById.get(id)!) },
      { spacesMoved: 1 },
    );
  };

  it('contra un rival en una Divine Vein (Flame) aliada, el contador baja 3 y no sobrevive con 1 HP', () => {
    const plain = against([]);
    expect(plain.attacker.specialCountChanges.map((c) => c.change)).toEqual([-1]);
    expect(plain.defender.survive).toBe(true);
    const flame = against(['divine-vein-flame']);
    expect(flame.attacker.specialCountChanges.map((c) => c.change)).toEqual([-3]);
    expect(flame.defender.survive).toBe(false);
  });
});

/** Una unidad que pueda llevar la skill (con arma y Special para que se activen sus efectos). */
const PARTNERS = {
  weapon: game.skills.filter((s) => s.slot === 'weapon' && s.exclusive === false && s.name.startsWith('Silver')),
  special: game.skillsById.get('moonbow')!,
};
const build = { asset: null, flaw: null, merges: 0, dragonflowers: 0, resplendent: false, summonerSupport: 'none' } as const;

const carriers = new Map<string, UnitData | undefined>();
function carrier(s: SkillData): UnitData | undefined {
  if (!carriers.has(s.id)) carriers.set(s.id, game.units.find((u) => skillUsageProblems(u, [s]).length === 0));
  return carriers.get(s.id);
}

function battleUnit(s: SkillData, busy: boolean): BattleUnit {
  const unit = carrier(s)!;
  const skills: SkillData[] = [s];
  if (s.slot !== 'weapon') {
    const weapon = game.skills.find((w) => w.slot === 'weapon' && w.effects.length === 0 && skillUsageProblems(unit, [w]).length === 0);
    if (weapon) skills.unshift(weapon);
  }
  if (s.slot !== 'special' && skillUsageProblems(unit, [PARTNERS.special]).length === 0) skills.push(PARTNERS.special);
  return {
    unit,
    build: { ...build, unitId: unit.id },
    skills,
    ...(busy
      ? {
          hp: 20,
          specialCount: 0,
          bonuses: { atk: 6, spd: 6 },
          penalties: { def: 5 },
          greatTalent: { atk: 4 },
          statuses: [game.statusesById.get('dodge')!, game.statusesById.get('panic')!],
          situation: {
            isCaptain: true,
            firstCombatThisTurn: true,
            flags: ['transformed', 'terrain-nearby'] as const,
            allies: [{ distance: 1, stats: { atk: 50, spd: 40, def: 30, res: 30 }, partner: true, moveType: 'infantry', weaponType: 'red-tome' }] as const,
            foes: [{ distance: 2 }] as const,
          },
        }
      : {}),
  } as unknown as BattleUnit;
}

describe('el motor hace un combate con cada skill', () => {
  const foe = (): BattleUnit => battleUnit(game.skillsById.get('distant-counter')!, true);
  const variants = (s: SkillData): SkillData[] => [
    s,
    ...('sacredSeal' in s && s.sacredSeal ? [asSacredSeal(s)] : []),
    ...(s.slot === 'weapon' ? (catalogById.get(s.id)?.refines ?? []).flatMap((r) => refineImplementedWeapon(s, catalogById.get(s.id)!, r.path, catalog.descriptions) ?? []) : []),
  ];
  for (const slot of ['weapon', 'assist', 'special', 'a', 'b', 'c', 'seal', 'x'] as const) {
    it(slot, () => {
      const problems: string[] = [];
      for (const s of composed.filter((x) => x.slot === slot)) {
        if (!carrier(s)) {
          problems.push(`${s.id}: ninguna unidad la puede llevar`);
          continue;
        }
        for (const v of variants(s)) {
          for (const busy of [false, true]) {
            const me = battleUnit(v, busy);
            if (!me.skills.some((x) => x.slot === 'weapon')) continue;
            try {
              for (const r of [runBattle(me, foe(), { summonerDuels: true, turn: 2, spacesMoved: 3 }), runBattle(foe(), me, { turn: 3 })]) {
                const numbers = [...Object.values(r.attacker.combatStats), ...Object.values(r.defender.combatStats), r.attacker.hpFinal, r.defender.hpFinal, ...r.combat.strikes.map((x) => x.damage)];
                if (numbers.some((n) => !Number.isInteger(n) || n < 0)) problems.push(`${v.id}: un resultado no es un entero positivo: ${numbers.join(' ')}`);
              }
            } catch (e) {
              problems.push(`${v.id}: ${e instanceof Error ? e.message : String(e)}`);
            }
          }
        }
      }
      expect(problems.slice(0, 30)).toEqual([]);
    });
  }

  it('todos los Specials, menos los que se activan al curar, llegan a activarse en alguno', () => {
    // Antes las que no hacen nada: así no cambian el contador.
    const weapons = game.skills.filter((w) => w.slot === 'weapon' && !w.otherModes).sort((x, y) => x.effects.length - y.effects.length);
    const armed = (s: SkillData): BattleUnit | null => {
      for (const unit of game.units) {
        if (skillUsageProblems(unit, [s]).length > 0) continue;
        const weapon = weapons.find((w) => skillUsageProblems(unit, [w]).length === 0);
        if (weapon) return { unit, build: { ...build, unitId: unit.id, skills: {} }, skills: [weapon, s], specialCount: 0 };
      }
      return null;
    };
    const [near, far] = ['distant-counter', 'moonbow'].map((id) => armed(game.skillsById.get(id)!)!) as [BattleUnit, BattleUnit];
    const bow = game.skillsById.get('silver-bow-plus')!;
    const archer: BattleUnit = { ...far, unit: carrier(bow)!, build: { ...build, unitId: carrier(bow)!.id, skills: {} }, skills: [bow] };
    const fires = (me: BattleUnit): boolean =>
      [me, { ...me, hp: 5 }].some((mine) =>
        [near, archer].some((foe) => {
          const [out, back] = [runBattle(mine, foe, { spacesMoved: 1 }), runBattle(foe, mine)];
          return out.combat.attacker.specialTriggered || out.attacker.specialAfterCombat === true || back.combat.defender.specialTriggered;
        }),
      );
    const specials = game.skills.filter((s) => s.slot === 'special');
    const silent = specials.filter((s) => s.special.trigger !== 'map').filter((s) => !fires(armed(s)!));
    expect(silent.map((s) => s.id)).toEqual([]);
    const staves = specials.filter((s) => s.special.trigger === 'map');
    expect(staves.filter((s) => !s.canUseWeapon?.every((w) => w.endsWith('staff'))).map((s) => s.id)).toEqual([]);
  });
});
