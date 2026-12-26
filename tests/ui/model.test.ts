import { beforeAll, describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { loadCatalog } from '../../src/data/catalog';
import { loadAllSkills } from '../../src/data/effects';
import { weaponFromCatalog } from '../../src/data/catalogSkills';
import { runBattle } from '../../src/engine';
import {
  changeUnit,
  computeBattle,
  defaultSide,
  emptyCalc,
  isReadyCalc,
  parseState,
  resolveSide,
  skillOptions,
  toBattleUnit,
  type CalcContext,
} from '../../src/ui/calculator/model';
import { exampleCalc } from './examples';

let ctx: CalcContext;

beforeAll(async () => {
  const game = loadGameData();
  const { skills, descriptions } = await loadCatalog();
  ctx = { game, catalog: new Map(skills.map((s) => [s.id, s])), descriptions };
});

const unit = (id: string) => {
  const u = ctx.game.unitsById.get(id);
  if (!u) throw new Error(`No existe ${id}`);
  return u;
};

describe('calculadora: un combate', () => {
  it('el combate inicial usa skills implementadas y da lo mismo que runBattle', () => {
    const state = exampleCalc();
    const out = computeBattle(state, ctx);
    if (!out.ok) throw new Error(out.error);
    expect(out.attacker.warnings).toEqual([]);
    expect(out.defender.warnings).toEqual([]);
    const direct = runBattle(
      toBattleUnit(state.attacker, resolveSide(state.attacker, ctx)),
      toBattleUnit(state.defender, resolveSide(state.defender, ctx)),
      { summonerDuels: true },
    );
    expect(out.result).toEqual(direct);
    // Alfonse (rango 1) contra Ophelia (rango 2): Def/Res +7 de Summoner Duels.
    expect(out.result.defender.combatStats.res - out.result.defender.statsBeforeCombat.res).toBeGreaterThanOrEqual(7);
  });

  it('sin reglas de Summoner Duels no hay bonus de rango 1', () => {
    const withRule = computeBattle(exampleCalc(), ctx);
    const without = computeBattle({ ...exampleCalc(), summonerDuels: false }, ctx);
    if (!withRule.ok || !without.ok) throw new Error('combate no válido');
    expect(withRule.result.defender.combatStats.res - without.result.defender.combatStats.res).toBe(7);
  });

  it('con Panic, el bonus resta aparte de la penalización', () => {
    // Como lo enseña el juego: ficha 47, Buff −6 y Debuff −8 son 33.
    const spd = (statuses: readonly string[]) => {
      const state = exampleCalc();
      const out = computeBattle({ ...state, attacker: { ...state.attacker, bonuses: { spd: 6 }, penalties: { spd: 8 }, statuses } }, ctx);
      if (!out.ok) throw new Error(out.error);
      return out.result.attacker.statsBeforeCombat.spd - out.result.attacker.visibleStats.spd;
    };
    expect(spd([])).toBe(6 - 8);
    expect(spd(['panic'])).toBe(33 - 47);
    expect(spd(['panic', 'null-panic'])).toBe(6 - 8);
  });

  it('un error de datos no lanza: lo devuelve', () => {
    const state = exampleCalc();
    const out = computeBattle({ ...state, attacker: { ...state.attacker, skills: { ...state.attacker.skills, weapon: null } } }, ctx);
    expect(out.ok).toBe(false);
  });
});

describe('calculadora: skills del catálogo sin implementar', () => {
  it('la ficha de Claude con su refinado de efecto cuadra con la real (solo stats)', () => {
    const side = {
      ...defaultSide('claude-the-schemer', { weapon: 'cunning-bow', a: 'hp-def-2', b: 'lull-spd-def-3', c: 'def-smoke-3' }),
      refine: 'skill1',
    };
    const r = resolveSide(side, ctx);
    expect(r.visible).toEqual({ hp: 43, atk: 47, spd: 40, def: 22, res: 21 });
    // Avisa de cada skill cuyo efecto no está implementado.
    expect(r.warnings).toHaveLength(4);
    expect(r.warnings[0]).toContain('Cunning Bow (refinado Efecto)');
  });

  it('un refinado de stats de un arma implementada conserva sus efectos', () => {
    const plain = resolveSide(defaultSide('lonqu-solitary-blade', { weapon: 'wo-dao-plus' }), ctx).skills[0]!;
    const side = { ...defaultSide('lonqu-solitary-blade', { weapon: 'wo-dao-plus' }), refine: 'atk' };
    const r = resolveSide(side, ctx);
    expect(r.warnings).toEqual([]);
    expect(r.skills[0]!.effects).toEqual(plain.effects);
    expect(r.skills[0]!.effects.length).toBeGreaterThan(0);
    expect(r.skills[0]!.statModifiers).toEqual({ hp: 5, atk: 16 });
  });

  it('las eficacias se traducen al motor o se avisan', () => {
    const dragon = weaponFromCatalog(ctx.catalog.get('breath-of-fog')!, null);
    expect(dragon.skill.effectiveAgainst).toContain('breath');
    const magic = weaponFromCatalog(ctx.catalog.get('kitty-paddle')!, null);
    expect(magic).toMatchObject({ ignoredEffectiveness: [], skill: { effectiveAgainst: ['tome'] } });
    const feather = weaponFromCatalog(ctx.catalog.get('feather-sword')!, null);
    expect(feather.skill.effectiveAgainst).toEqual(expect.arrayContaining(['sword', 'lance', 'axe', 'colorless-bow', 'armored']));
  });

  it('un arma sin efecto propio no da aviso', () => {
    const r = resolveSide(defaultSide('alfonse-prince-of-askr', { weapon: 'iron-sword' }), ctx);
    expect(r.warnings).toEqual([]);
  });
});

describe('calculadora: opciones', () => {
  it('las armas son del tipo de la unidad, primero las implementadas', () => {
    const options = skillOptions('weapon', unit('ophelia-dramatic-heroine'), ctx);
    expect(options[0]!.implemented).toBe(true);
    expect(options.some((o) => o.id === 'missiletainn-tome')).toBe(true);
    expect(options.some((o) => o.id === 'silver-sword-plus')).toBe(false);
    const firstCatalog = options.findIndex((o) => !o.implemented);
    expect(options.slice(firstCatalog).every((o) => !o.implemented)).toBe(true);
  });

  it('solo se ofrecen Specials implementados', () => {
    expect(skillOptions('special', unit('alfonse-prince-of-askr'), ctx).every((o) => o.implemented)).toBe(true);
  });

  it('al cambiar de unidad se quitan las skills que no puede llevar', () => {
    const side = { ...defaultSide('alfonse-prince-of-askr', { weapon: 'silver-sword-plus', a: 'death-blow-3' }), refine: 'atk' };
    const changed = changeUnit(side, 'ophelia-dramatic-heroine', ctx);
    expect(changed.skills.weapon).toBeNull();
    expect(changed.refine).toBeNull();
    expect(changed.skills.a).toBe('death-blow-3');
  });
});

describe('calculadora: guardar y cargar', () => {
  it('lo guardado se recupera igual', () => {
    const state = exampleCalc();
    const edited = {
      ...state,
      summonerDuels: false,
      attacker: { ...state.attacker, asset: 'atk' as const, flaw: 'hp' as const, hp: 20, bonuses: { atk: 6 } },
    };
    expect(parseState(JSON.stringify(edited), ctx)).toEqual(edited);
  });

  it('lo que no sirve vuelve al valor por defecto', () => {
    expect(parseState('no es json', ctx)).toEqual(emptyCalc());
    const odd = parseState(
      JSON.stringify({ attacker: { unitId: 'no-existe' }, defender: { unitId: 'alfonse-prince-of-askr', asset: 'atk', merges: 99, skills: { weapon: 'missiletainn-tome' } } }),
      ctx,
    );
    expect(odd.attacker).toBeNull();
    expect(odd.defender?.asset).toBeNull();
    expect(odd.defender?.merges).toBe(10);
    expect(odd.defender?.skills.weapon).toBeNull();
  });

  it('la primera vez no hay ninguna unidad puesta, y se guarda igual', () => {
    const first = parseState(null, ctx);
    expect([first.attacker, first.defender, isReadyCalc(first)]).toEqual([null, null, false]);
    expect(parseState(JSON.stringify(first), ctx)).toEqual(first);
  });

  it('"Lv.40, No Support" quita los merges y el apoyo de los dos lados', () => {
    const base = exampleCalc();
    const merged = { ...base, attacker: { ...base.attacker, merges: 10, summonerSupport: 'S' as const } };
    const atk = (state: typeof base) => {
      const out = computeBattle(state, ctx);
      return out.ok && out.attacker.visible.atk;
    };
    expect(atk(merged)).toBeGreaterThan(atk(base) as number);
    // Neutral: +1 a sus tres stats más altos de nivel 1, tenga merges o no.
    expect(atk({ ...merged, noSupport: true })).toBe(atk({ ...base, noSupport: true }));
    expect(parseState(JSON.stringify({ ...merged, noSupport: true }), ctx).noSupport).toBe(true);
  });
});

describe('calculadora: estados, situación y turno', () => {
  it('pasa estados, aliados, capitán y turno al motor', () => {
    const state = {
      ...exampleCalc(),
      turn: 2,
      attacker: {
        ...exampleCalc().attacker,
        statuses: ['dark-emblem'],
        isCaptain: true,
        allies: [{ distance: 1 as const }],
      },
    };
    const out = computeBattle(state, ctx);
    if (!out.ok) throw new Error(out.error);
    expect(out.result.attacker.skills.activeStatuses).toEqual(['dark-emblem']);
    expect(out.result.attacker.combatStats.atk - out.result.attacker.statsBeforeCombat.atk).toBe(5);
    const unitInput = toBattleUnit(state.attacker, resolveSide(state.attacker, ctx));
    expect(unitInput.situation).toEqual({ allies: [{ distance: 1 }], foes: [], isCaptain: true, firstCombatThisTurn: false });
  });

  it('avisa de los estados cuyo efecto en combate no está implementado', () => {
    // Hoy no queda ninguno en data/statuses.json: se prueba con uno de mentira.
    const side = { ...exampleCalc().defender, statuses: ['fell-spirit', 'guard'] };
    const st = ctx.game.statusesById.get('fell-spirit')!;
    const statusesById = new Map([...ctx.game.statusesById, [st.id, { ...st, combat: 'pending' as const, pending: 'algo' }]]);
    expect(resolveSide(side, { ...ctx, game: { ...ctx.game, statusesById } }).warnings).toEqual([expect.stringContaining('Estado Fell Spirit')]);
  });

  it('guarda y recupera estados, situación y turno; descarta lo que no sirve', () => {
    const state = {
      ...exampleCalc(),
      turn: 4,
      defender: {
        ...exampleCalc().defender,
        statuses: ['panic', 'null-panic'],
        isCaptain: true,
        firstCombatThisTurn: true,
        allies: [{ distance: 2, moveType: 'armored' as const }],
        foes: [{ distance: 3, weaponType: 'red-sword' as const }],
      },
    };
    expect(parseState(JSON.stringify(state), ctx)).toEqual(state);
    const broken = {
      ...state,
      turn: 'x',
      defender: { ...state.defender, statuses: ['inventado', 'guard', 'guard'], allies: [{ distance: 99, moveType: 'nadando' }, 'x'] },
    };
    const parsed = parseState(JSON.stringify(broken), ctx);
    expect(parsed.turn).toBe(1);
    expect(parsed.defender?.statuses).toEqual(['guard']);
    expect(parsed.defender?.allies).toEqual([{ distance: 6 }]);
  });
});

describe('calculadora: anillos, X, Captain Skill y aliados con skills', () => {
  const edelgard = () => ({
    ...defaultSide('edelgard-beyond-bounds', { weapon: 'deep-hauteclere', special: 'armored-flames', emblem: 'emblem-eirika', a: 'rise-above-4', assist: 'swap' }),
    ascended: 'def' as const,
    dragonflowers: 5,
  });

  it('la ficha real de Edelgard sale igual, y el anillo solo suma con merges de su Emblem', () => {
    const plain = resolveSide(edelgard(), ctx);
    expect(plain.warnings).toEqual([]);
    const ring = resolveSide({ ...edelgard(), engageMerges: 10 }, ctx).visible;
    for (const k of ['hp', 'atk', 'spd', 'def', 'res'] as const) expect(ring[k] - plain.visible[k]).toBe(2);
    const noRing = { ...edelgard(), engageMerges: 10 };
    expect(resolveSide({ ...noRing, skills: { ...noRing.skills, emblem: null } }, ctx).visible).toEqual(plain.visible);
  });

  it('ofrece los 15 anillos menos el propio, las X y las Captain Skills', () => {
    const rings = (id: string) => skillOptions('emblem', unit(id), ctx).map((o) => o.id);
    expect(rings('edelgard-beyond-bounds')).toHaveLength(15);
    const own = ctx.game.skills.find((s) => 'emblemUnit' in s && s.id === 'emblem-marth') as { emblemUnit: string };
    expect(rings(own.emblemUnit)).not.toContain('emblem-marth');
    expect(skillOptions('captain', unit('edelgard-beyond-bounds'), ctx).filter((o) => o.implemented)).toHaveLength(28);
    expect(skillOptions('x', unit('leonie-relentless-rays'), ctx).map((o) => o.id)).toContain('favor-echo');
  });

  it('avisa si lleva Captain Skill sin ser capitán', () => {
    const side = defaultSide('edelgard-beyond-bounds', { weapon: 'deep-hauteclere', captain: 'dauntless' });
    expect(resolveSide(side, ctx).warnings).toEqual([expect.stringContaining('capitán')]);
    expect(resolveSide({ ...side, isCaptain: true }, ctx).warnings).toEqual([]);
  });

  it('avisa si falta la distancia de un aliado al rival y su skill la necesita', () => {
    const warnings = (ally: object) => resolveSide({ ...edelgard(), allies: [{ distance: 1, ...ally }] }, ctx).warnings;
    expect(warnings({ skills: ['ethereal-gungnir'] })).toEqual([expect.stringContaining('Ethereal Gungnir')]);
    expect(warnings({ skills: ['ethereal-gungnir'], foeDistance: 2 })).toEqual([]);
    expect(warnings({ skills: ['dual-support-4'] })).toEqual([]);
  });

  it('avisa de que las 3 columnas de Flower of Ease no se saben sin el mapa', async () => {
    const all: CalcContext = { ...ctx, game: await loadAllSkills(ctx.game, ctx.catalog, ctx.descriptions) };
    const flower = expect.stringMatching(/Flower of Ease.*filas y columnas/);
    expect(resolveSide(defaultSide('alfonse-prince-of-askr', { weapon: 'flower-of-ease' }), all).warnings).toEqual([flower]);
    expect(resolveSide(defaultSide('alfonse-prince-of-askr', { weapon: 'silver-sword-plus' }), all).warnings).toEqual([]);
    const near = { distance: 1, foeDistance: 2, skills: ['flower-of-ease'] };
    expect(resolveSide({ ...edelgard(), allies: [near] }, all).warnings).toEqual([flower]);
  });

  it('avisa de una asistencia sin cargar solo si alguna skill pregunta por ella', () => {
    const lance = (c: { canUseWeapon?: readonly string[] | null }) => !c.canUseWeapon || c.canUseWeapon.includes('blue-lance');
    const other = [...ctx.catalog.values()].find((c) => c.category === 'assist' && !ctx.game.skillsById.has(c.id) && !c.exclusive && lance(c))!;
    const azura = (skills: Record<string, string>) => resolveSide(defaultSide('azura-lady-of-reflection', { assist: other.id, ...skills }), ctx).warnings;
    expect(azura({})).toEqual([]);
    expect(azura({ a: 'rhythm-session' })).toEqual([expect.stringContaining(other.name)]);
  });

  it('las casillas y las skills de los aliados llegan al motor', () => {
    const state = {
      ...exampleCalc(),
      spacesMoved: 3,
      attacker: { ...defaultSide('sigurd-legacy-of-justice', { weapon: 'sacred-ambition', special: 'moonbow' }), specialCount: 2 },
      defender: { ...exampleCalc().defender, allies: [{ distance: 2, skills: ['dual-support-4'] }] },
    };
    const out = computeBattle(state, ctx);
    if (!out.ok) throw new Error(out.error);
    expect(out.result.combat.strikes[0]!.offensiveSpecial).toBe(true);
    expect(out.result.defender.skills.activeAuras).toEqual(['dual-support-4']);
    const still = computeBattle({ ...state, spacesMoved: 0 }, ctx);
    expect(still.ok && still.result.combat.strikes[0]!.offensiveSpecial).toBe(false);
  });

  it('los merges del Chosen Hero suben la ficha, también sin anillo; la bendición se va al cambiar a quien no es mítico', () => {
    const plain = resolveSide(edelgard(), ctx).visible;
    const chosen = resolveSide({ ...edelgard(), chosenMerges: 10 }, ctx).visible;
    for (const stat of ['hp', 'atk', 'spd', 'def', 'res'] as const) expect(chosen[stat]).toBe(plain[stat] + 2);
    const mythic = { ...defaultSide('alfador-celestial-king'), blessing: 'fire' as const };
    expect(changeUnit(mythic, 'eir-merciful-death', ctx).blessing).toBe('fire');
    expect(changeUnit(mythic, 'sigurd-legacy-of-justice', ctx).blessing).toBeNull();
  });

  it('guarda y recupera todo lo nuevo; descarta lo que no sirve', () => {
    const state = {
      ...exampleCalc(),
      spacesMoved: 4,
      attacker: {
        ...edelgard(),
        engageMerges: 7,
        chosenMerges: 5,
        vignettes: 2,
        aidesEssence: true,
        greatTalent: { def: 10 },
        flags: ['transformed' as const, 'own-divine-vein' as const],
        allies: [
          {
            distance: 3,
            rowsColumns: 3,
            position: [2, 1] as const,
            hpPercent: 50,
            acted: true,
            statuses: ['empathy'],
            bonuses: { atk: 6 },
            penalties: { def: 5 },
            skills: ['atk-spd-favor'],
            greatTalent: { atk: 8 },
            stats: { res: 40 },
            foeDistance: 2,
            foeRowsColumns: 1,
          },
        ],
        foes: [{ distance: 2, penalties: { atk: 7 } }],
      },
    };
    expect(parseState(JSON.stringify(state), ctx)).toEqual(state);
    const broken = {
      ...state,
      spacesMoved: -3,
      attacker: {
        ...state.attacker,
        vignettes: 9,
        chosenMerges: 12,
        blessing: 'fire',
        ascended: 'suerte',
        flags: ['volando', 'style'],
        allies: [{ distance: 1, rowsColumns: 2, position: [2, 1], hpPercent: 500, skills: ['atk-spd-favor', 'death-blow-3', 'inventada'] }],
        foes: [{ distance: 1, skills: ['atk-spd-favor'] }],
      },
    };
    const parsed = parseState(JSON.stringify(broken), ctx);
    expect(parsed.spacesMoved).toBe(0);
    expect(parsed.attacker).toMatchObject({ vignettes: 2, chosenMerges: 10, blessing: null, ascended: null, flags: ['style'] });
    expect(parsed.attacker?.allies).toEqual([{ distance: 1, hpPercent: 100, skills: ['atk-spd-favor'] }]);
    expect(parsed.attacker?.foes).toEqual([{ distance: 1 }]);
  });
});
