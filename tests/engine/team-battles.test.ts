/**
 * Veinte héroes con sus skills de serie, unos contra otros con runBattle, y las
 * mecánicas de skills recientes golpe a golpe con números hechos a mano.
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { refineImplementedWeapon } from '../../src/data/catalogSkills';
import { loadAllSkills } from '../../src/data/effects';
import { KIT_SLOTS, loadKits } from '../../src/data/kits';
import { asSacredSeal, runBattle, type BattleUnit } from '../../src/engine/battle';
import { visibleStats } from '../../src/engine/stats';
import type { PassiveSkillData, SkillData, Stats, UnitBuild, UnitData, WeaponSkillData } from '../../src/engine/types';
import { ALFONSE, NOWI, neutralBuild, skill, TEST_BREATH } from './fixtures';

const data = loadGameData();
const { skills: catalog, descriptions } = await loadCatalog();
const { skillsById } = await loadAllSkills(data, new Map(catalog.map((s) => [s.id, s])), descriptions);
const kits = await loadKits();

function equip(ref: string): SkillData {
  const [id, path] = ref.replace('@sello', '').split('#') as [string, string | undefined];
  const s = data.skillsById.get(id);
  if (!s) throw new Error(`${id} no está implementada`);
  if (path) {
    const r = refineImplementedWeapon(s as WeaponSkillData, catalog.find((c) => c.id === id)!, path, descriptions);
    if (!r) throw new Error(`${ref}: refinado sin implementar`);
    return r;
  }
  return ref.endsWith('@sello') && s.slot !== 'seal' ? asSacredSeal(s) : s;
}

/** Veinte héroes de todos los movimientos, con builds distintas. Llevan sus skills de serie. */
const HEROES: Record<string, Partial<UnitBuild>> = {
  'sigurd-legacy-of-justice': { asset: 'atk', flaw: 'res', dragonflowers: 3 },
  'elise-sincere-sister': {},
  'baldr-eternal-shimmer': { asset: 'spd', flaw: 'def' },
  'jormungandr-dormant-god': { merges: 10 },
  'corrin-of-fates': { asset: 'hp', flaw: 'spd', ascended: 'def' },
  'gullveig-seer-reborn': { asset: 'atk', flaw: 'def' },
  'elincia-serene-heart': { merges: 3, dragonflowers: 5 },
  'rhea-the-final-child': {},
  'black-knight-mortal-legend': { asset: 'def', flaw: 'res', merges: 1 },
  'ivy-icy-insight': {},
  'leonie-relentless-rays': { asset: 'spd', flaw: 'res', ascended: 'atk', merges: 4, dragonflowers: 20, vignettes: 2, aidesEssence: true, summonerSupport: 'A' },
  'edelgard-sharpest-claws': {},
  'tsubasa-summoned-girl': { asset: 'res', flaw: 'hp' },
  'louis-petal-knight': {},
  'eir-until-death': { dragonflowers: 7 },
  'peony-fruitful-dream': {},
  'veronica-closing-miracle': { summonerSupport: 'S' },
  'gatekeeper-midwinter-toil': {},
  'vali-god-of-vengeance': { asset: 'spd', flaw: 'hp' },
  'skrimir-echoing-howl': { merges: 6 },
};
/** Va sin arma: no puede iniciar. */
const UNARMED = 'peony-fruitful-dream';

function hero(id: string, extra: Partial<BattleUnit> = {}): BattleUnit {
  const unit = data.unitsById.get(id)!;
  const ids = KIT_SLOTS.filter((slot) => slot !== 'weapon' || id !== UNARMED).flatMap((slot) => kits[id]?.[slot] ?? []);
  return { unit, build: { ...neutralBuild(unit), ...HEROES[id] }, skills: ids.map((s) => skillsById.get(s)!), ...extra };
}

/** El resultado sin funciones (las condiciones de después del combate), para comparar dos veces el mismo combate. */
const values = (r: unknown) => JSON.stringify(r, (_, v: unknown) => (v instanceof Set ? [...v] : v));

describe('los 20 héroes, todos contra todos', () => {
  it('todas las builds son válidas y cada combate da el mismo resultado, con HP entre 0 y el máximo', () => {
    const ids = Object.keys(HEROES);
    let fights = 0;
    for (const a of ids.filter((id) => id !== UNARMED)) {
      for (const d of ids) {
        for (const ready of [false, true]) {
          const extra = { ...(ready ? { specialCount: 0 } : {}), situation: { firstCombatThisTurn: true, allies: [{ distance: 2 }] } };
          const run = () => runBattle(hero(a, extra), hero(d, extra), { summonerDuels: true, turn: 3, spacesMoved: 2 });
          const r = run();
          expect(values(run())).toBe(values(r));
          for (const s of r.combat.strikes) {
            expect(Number.isInteger(s.damage) && s.damage >= 0, `${a} → ${d}: ${s.damage}`).toBe(true);
          }
          for (const x of [r.attacker, r.defender]) {
            expect(Number.isInteger(x.hpFinal) && x.hpFinal >= 0 && x.hpFinal <= x.maxHp, `${a} → ${d}`).toBe(true);
          }
          fights++;
        }
      }
    }
    expect(fights).toBe(19 * 20 * 2);
  });
});

// ── Golpe a golpe ────────────────────────────────────────────────────────
// Dos espadas iguales: 60 HP, Atk 50, Spd 30, Def/Res 30. Un golpe normal hace 20.
const BASE: Stats = { hp: 60, atk: 50, spd: 30, def: 30, res: 30 };

/** Solo los efectos de una skill: sin restricciones de arma ni stats fijos. */
function only(ref: string, i: number): SkillData {
  const { canUseWeapon: _w, canUseMove: _m, statModifiers: _s, specialCooldownChange: _c, ...rest } = equip(ref);
  const s = { ...rest, exclusive: false } as SkillData;
  return s.slot === 'special' ? s : ({ ...s, slot: (['x', 'emblem', 'a'] as const)[i % 3], id: ref } as PassiveSkillData);
}
/** Unidad con esos stats exactos (un sello ficticio pone la diferencia). */
function dummy(refs: (string | SkillData)[], stats: Partial<Stats> = {}, extra: Partial<BattleUnit> = {}, unit: UnitData = ALFONSE): BattleUnit {
  const weapon = unit === ALFONSE ? { ...skill('killing-edge-plus'), specialCooldownChange: 0, effects: [] } : TEST_BREATH;
  const build = neutralBuild(unit);
  const now = visibleStats(unit, build, [weapon as SkillData]);
  const want = { ...BASE, ...stats };
  const fix: PassiveSkillData = {
    id: 'ajuste', name: 'Ajuste', wikiPage: '(ficticio)', slot: 'seal', exclusive: false, effects: [],
    statModifiers: Object.fromEntries((Object.keys(want) as (keyof Stats)[]).map((k) => [k, want[k] - now[k]])),
  };
  return { unit, build, skills: [weapon as SkillData, fix, ...refs.map((r, i) => (typeof r === 'string' ? only(r, i) : r))], ...extra };
}
const strikes = (r: ReturnType<typeof runBattle>) => r.combat.strikes.map((s) => `${s.side === 'attacker' ? 'a' : 'd'}${s.damage}`);
const twice: SkillData = { id: 'dos-veces', name: 'Dos veces', wikiPage: '(ficticio)', slot: 'b', exclusive: false, effects: [{ when: 'during-combat', then: [{ type: 'attacks-twice' }] }] };
const doubles: SkillData = { id: 'doble', name: 'Doble', wikiPage: '(ficticio)', slot: 'c', exclusive: false, effects: [{ when: 'during-combat', then: [{ type: 'guarantee-follow-up' }] }] };

describe('mecánicas nuevas, golpe a golpe', () => {
  it('sin nada: 20 y 20', () => {
    expect(strikes(runBattle(dummy([]), dummy([])))).toEqual(['a20', 'd20']);
  });

  it('Resonance 3: pierde HP al empezar y pega más cuantos más HP perdió', () => {
    // 20 % de (40 − 20) = 4 → 4 × 2 = 8 de daño; tras el contraataque, 24 perdidos → 12 (máximo).
    const r = runBattle(dummy(['resonance-3', doubles], { hp: 40 }), dummy([], { hp: 90 }));
    expect(strikes(r)).toEqual(['a28', 'd20', 'a32']);
    expect(r.attacker.hpFinal).toBe(16);
  });

  it('Resonance 3: rebaja las reducciones del rival', () => {
    // 4 HP perdidos → 28 %; 40 % rebajado = 28,8 → 29 %. 28 − 8 = 20.
    const shield: SkillData = { id: 'escudo', name: 'Escudo', wikiPage: '(ficticio)', slot: 'b', exclusive: false, effects: [{ when: 'during-combat', then: [{ type: 'damage-reduction', percent: 40 }] }] };
    expect(strikes(runBattle(dummy(['resonance-3'], { hp: 40 }), dummy([shield])))[0]).toBe('a20');
  });

  it('Shield Fighter con Pavise: el Special reduce dos veces y luego −7', () => {
    // Atk 80 − 4 − 30 = 46 → 23 → 12 → 5.
    const r = runBattle(dummy([], { atk: 80 }), dummy(['shield-fighter', 'pavise'], {}, { specialCount: 1 }));
    expect(strikes(r)[0]).toBe('a5');
    expect(r.combat.strikes[0]!.defensiveSpecial).toBe(true);
  });

  it('Shield Fighter: contra quien ataca dos veces, contador −1 también antes del segundo golpe', () => {
    // Pavise a 3: −1 y el golpe lo deja en 1; −1 antes del segundo golpe → se activa.
    const r = runBattle(dummy([twice], { atk: 80 }), dummy(['shield-fighter', 'pavise'], { hp: 90 }, { specialCount: 3 }));
    expect(strikes(r).slice(0, 2)).toEqual(['a46', 'a5']);
  });

  it('Hirsute Lance: sobrevive con 1 HP y el daño de los dos pasa a 0', () => {
    const lance: SkillData = { id: 'hirsute', name: 'Hirsute', wikiPage: '(ficticio)', slot: 'b', exclusive: false, effects: [{ when: 'during-combat', then: [{ type: 'survive-lethal', nullifyDamage: true }] }] };
    const r = runBattle(dummy([doubles]), dummy([lance], {}, { hp: 10 }));
    expect(strikes(r)).toEqual(['a20', 'd0', 'a0']);
    expect(r.defender.hpFinal).toBe(1);
  });

  it('Black Eagle Reign: el daño del rival se calcula al 50 %', () => {
    // Si inicia: 25 % de Def 30 = 7,5 de daño y de reducción. a: 50 − 25 + 7 = 32 y Potent Follow igual.
    // d: 45 − 30 = 15; menos 7 = 8; la mitad, 4 (el 50 % va después de las reducciones).
    expect(strikes(runBattle(dummy(['black-eagle-reign']), dummy([], { hp: 90 })))).toEqual(['a32', 'd4', 'a32']);
  });

  it('Emblem Marth: con dos golpes, su Special hace 8 menos', () => {
    // Dragon Gaze: 30 % de 50 = 15.
    const special = (refs: (string | SkillData)[]) => strikes(runBattle(dummy(['dragon-gaze', ...refs], {}, { specialCount: 0 }), dummy([], { hp: 90 })));
    expect(special([])).toEqual(['a35', 'd20']);
    expect(special([twice])).toEqual(['a35', 'a20', 'd20']);
    expect(special([twice, 'emblem-marth'])).toEqual(['a27', 'a20', 'd20']);
  });

  it('Sacred Ambition y Emblem Sigurd: casillas antes del Special de área', () => {
    // Contador 3 y 3 casillas → área. 20 × 1,5 = 30; +25 = 55.
    const area = (refs: string[], spacesMoved: number) =>
      runBattle(dummy(['blazing-wind', ...refs], {}, { specialCount: 3 }), dummy([], { hp: 95 }), { spacesMoved }).aoeDamage;
    expect(area(['sacred-ambition'], 3)).toBe(55);
    expect(area(['sacred-ambition'], 2)).toBeNull();
    expect(area(['sacred-ambition', 'emblem-sigurd'], 3)).toBe(61);
  });

  it("Crusader's Heir: área × 1,5 y el primer doble con 80 % de la Def", () => {
    const r = runBattle(dummy(['crusaders-heir', doubles], {}, { specialCount: 0 }), dummy([], { hp: 95 }));
    expect(r.aoeDamage).toBe(30);
    // d: 20 con −40 % = 12. Doble: 20 + 24.
    expect(strikes(r)).toEqual(['a20', 'd12', 'a44']);
  });

  it('Blade of Renais al defender: su doble va antes del siguiente ataque del rival', () => {
    const renais = 'blade-of-renais#def';
    const bonus = { statuses: [data.statusesById.get('coax')!] };
    const order = (d: BattleUnit) => strikes(runBattle(dummy([doubles], { hp: 95 }), d)).map((s) => s[0]).join('');
    expect(order(dummy([renais, doubles], { hp: 95 }))).toBe('adad');
    expect(order(dummy([renais, doubles], { hp: 95 }, bonus))).toBe('adda');
  });

  it('Patience: si inicia, el rival contraataca primero', () => {
    // d: 46 − 30 = 16, −6 (20 % de Def). a: 50 − 26 + 6 = 30; Potent Follow 100 %. Cura 7 por golpe.
    const r = runBattle(dummy(['patience']), dummy([], { hp: 95 }));
    expect(strikes(r)).toEqual(['d10', 'a30', 'a30']);
    expect(r.attacker.hpFinal).toBe(60);
  });

  it('Brash Assault 4 y Briar Save: devuelven parte del daño del rival sin reducir', () => {
    // a: 50 − 26 = 24. d: 20, −30 % = 14. El doble suma el 30 % de 20 = 6.
    expect(strikes(runBattle(dummy(['brash-assault-4']), dummy([], { hp: 95 })))).toEqual(['a24', 'd14', 'a30']);
    // Al defender: a 50 − 34 = 16, −5 = 11. d: 54 − 30 = 24 + 40 % de 16 (6) = 30.
    expect(strikes(runBattle(dummy([]), dummy(['a-d-briar-p-save'])))).toEqual(['a11', 'd30']);
  });

  it('The Human Heart sobre una Divine Vein de su equipo: no recibe daño', () => {
    const r = runBattle(dummy([], { atk: 90 }), dummy(['the-human-heart'], {}, { situation: { flags: ['own-divine-vein'] } }));
    expect(strikes(r)[0]).toBe('a0');
  });

  it('Goddess of Fate: 1 de daño en el primer ataque del rival', () => {
    const r = runBattle(dummy([doubles]), dummy([], { hp: 95 }, { statuses: [data.statusesById.get('goddess-of-fate')!], situation: { firstCombatThisTurn: true } }));
    // Todo +5: pega 25, recibe 15 en el doble y, con Spd 35 contra 30, también dobla.
    expect(strikes(r)).toEqual(['a1', 'd25', 'a15', 'd25']);
  });

  it('efectividad dada por un estado, y anulada', () => {
    // Contra un dragón: Atk × 1,5 = 75.
    const against = (statuses: string[]) =>
      strikes(
        runBattle(
          dummy([], {}, { statuses: [data.statusesById.get('effective-against-dragons')!] }),
          dummy([], { hp: 95 }, { statuses: statuses.map((s) => data.statusesById.get(s)!) }, NOWI),
        ),
      )[0];
    // Espada (rojo) contra aliento azul: desventaja, −20 % de Atk (75 → 60).
    expect(against([])).toBe('a30');
    expect(against(['neutralize-effective-against-dragons'])).toBe('a10');
  });

  it('Lady Knight: 7 de daño al empezar y Potent Follow siempre al 100 %', () => {
    // +8 + 2 casillas = +10 a todo; daño +8. Potent 4: Spd/Def −4 al rival y −30 %.
    // a: 60 − 26 + 8 = 42. d: 50 − 40 = 10 → 7 − 8 = 0.
    const r = runBattle(dummy(['lady-knight', 'potent-4'], { spd: 35 }), dummy([], { hp: 95 }), { spacesMoved: 2 });
    expect(r.combat.plan.attackerPotent).toBe(100);
    expect(strikes(r).slice(0, 2)).toEqual(['a42', 'd0']);
  });
});

describe('skills populares, golpe a golpe', () => {
  const ready = { specialCount: 0 };

  it('Archrival: 70 % del mayor Atk de los dos, y el primer ataque del rival al 60 %', () => {
    // a: 50 − 30 = 20 + 70 % de 60 (42) = 62. d: 60 − 30 = 30, −40 % = 18.
    expect(strikes(runBattle(dummy(['archrival'], {}, ready), dummy([], { hp: 95, atk: 60 })))).toEqual(['a62', 'd18']);
  });

  it('Gust: 50 % de la Spd y −40 % una sola vez', () => {
    // a: 20 + 15 = 35. d: 20, −40 % = 12; en su doble ya no reduce.
    expect(strikes(runBattle(dummy(['gust'], {}, ready), dummy([doubles], { hp: 95 })))).toEqual(['a35', 'd12', 'd20']);
  });

  it('Shatter Slash: 80 % del mayor entre Spd y Def, y repite las penalizaciones', () => {
    // El rival tiene Atk/Def −5 visibles y otros −5 en combate: Atk 40, Def 20.
    // a: 50 − 20 = 30 + 80 % de 40 (32) = 62. d: 40 − 40 = 0.
    const r = runBattle(dummy(['shatter-slash'], { def: 40 }, ready), dummy([], { hp: 95 }, { penalties: { atk: 5, def: 5 } }));
    expect(strikes(r)).toEqual(['a62', 'd0']);
  });

  it('Swift Specter: anula el doble garantizado del rival', () => {
    // a: 59 − 30 + 7 = 36, y dobla con Spd 39 contra 30. d: 20, una vez.
    expect(strikes(runBattle(dummy(['swift-specter']), dummy([doubles], { hp: 95 })))).toEqual(['a36', 'd20', 'a36']);
  });

  it('Odd Spd Wave 4: anula el doble garantizado con Spd ≥ la del rival − 5', () => {
    const fight = (spd: number) => strikes(runBattle(dummy(['odd-spd-wave-4'], { spd }), dummy([doubles], { hp: 95 }), { turn: 2 }));
    expect(fight(26)).toEqual(['a20', 'd20']);
    expect(fight(24)).toEqual(['a20', 'd20', 'd20']);
  });

  it('Pair Up 4: el rival necesita 15 de Spd más para doblar', () => {
    const near = { situation: { allies: [{ distance: 1 }] } };
    // Al rival le quedan Atk 46 y Spd −4. a: 20 + 15 = 35. d: 46 − 30 − 10 = 6.
    const fight = (spd: number) => strikes(runBattle(dummy(['pair-up-4'], {}, near), dummy([], { hp: 95, spd })));
    expect(fight(48)).toEqual(['a35', 'd6']);
    expect(fight(49)).toEqual(['a35', 'd6', 'd6']);
  });

  it('Impetus Guard: el contador de un Special de área baja antes de usarlo', () => {
    // 3 casillas: contador 2 − 2 = 0. Área: (50 − 30) × 1,5 = 30, + 15 = 45.
    const area = (spacesMoved: number) => runBattle(dummy(['impetus-guard', 'blazing-flame'], {}, { specialCount: 2 }), dummy([], { hp: 95 }), { spacesMoved }).aoeDamage;
    expect(area(2)).toBeNull();
    expect(area(3)).toBe(45);
  });
});
