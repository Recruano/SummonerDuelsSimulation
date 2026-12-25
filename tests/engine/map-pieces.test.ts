/**
 * Más piezas del mapa (docs/mecanicas/mapa.md §7–§11) con skills inventadas:
 * lo que hacen los demás cuando un aliado combate o asiste, otra acción para un
 * aliado cercano, formas nuevas de Divine Vein, filtros de grupo y movimiento.
 */
import { describe, expect, it } from 'vitest';
import { applyStep, cantoLeft, cantoMoves, matchUnit, unitStats, type AssistKind, type MapBlock, type MapEffect, type MatchStep, type SkillData, type Square } from '../../src/engine';
import { ARCHER, SWORD, adjust, afterCombat, at, attack, bonus, can, move, nextTurn, on, over, passive, reaches, run, setUp, veinOn } from './map-setup';
import { skill } from './fixtures';

const again = (target: object | 'unit' | 'ally' = 'unit', more: object = {}) => ({ type: 'another-action', target, ...more }) as MapEffect;
const near = (within: number, more: object = {}) => ({ who: 'allies', within, ...more }) as const;
/** Las casillas con una Divine Vein, en orden. */
const veins = (s: { readonly veins: object }) => Object.keys(s.veins).sort();
const BOW = 'gladiators-bow';
const FOE = { at: 'c6', skills: [SWORD] } as const;

describe('cuando otro aliado combate o asiste', () => {
  const onrush = on('onrush', 'ally-combat', [again()], { by: [near(2)] });

  it('da otra acción a la unidad que ya actuó si el aliado inicia el combate cerca; una vez por turno', () => {
    const m = setUp([{ at: 'c4', skills: [onrush] }, { at: 'c3', skills: [SWORD] }, { at: 'd3', skills: [SWORD] }], [FOE]);
    const first = run(m, [move('blue-0', 'b4'), over]);
    expect(at(m, 'blue-0', first).acted).toBe(true);
    const fought = run(m, [attack('blue-1', 'c5', 'red-0')], first);
    expect(at(m, 'blue-0', fought).acted).toBe(false);
    const twice = run(m, [move('blue-0', 'b4'), attack('blue-2', 'd6', 'red-0', { free: true })], fought);
    expect(at(m, 'blue-0', twice).acted).toBe(true);
  });

  it('no actúa si el aliado combate lejos ni si es ella quien combate', () => {
    const m = setUp([{ at: 'e2', skills: [onrush, SWORD] }, { at: 'c3', skills: [SWORD] }], [FOE]);
    const far = run(m, [move('blue-0', 'e2'), over, attack('blue-1', 'c5', 'red-0')]);
    expect(at(m, 'blue-0', far).acted).toBe(true);
    const own = run(m, [attack('blue-0', 'c5', 'red-0', { free: true })]);
    expect(at(m, 'blue-0', own).acted).toBe(true);
  });

  it('con una asistencia, puede dar otra acción a quien asistió si tiene el estado', () => {
    const nectar = on('nectar', 'ally-assist', [again('ally')], { by: [{ who: 'allies', status: 'divine-nectar' }], assist: { kinds: ['movement'] } });
    const m = setUp([{ at: 'a1', skills: [nectar] }, { at: 'c3', skills: [skill('reposition')] }, { at: 'c4' }]);
    const help = { type: 'assist', unit: 'blue-1', to: 'c3', target: 'blue-2' } as const;
    expect(at(m, 'blue-1', run(m, [help])).acted).toBe(true);
    const blessed = run(m, [adjust({ unit: 'blue-1', statuses: ['divine-nectar'] }), help]);
    expect(at(m, 'blue-1', blessed).acted).toBe(false);
  });
});

describe('otra acción para un aliado cercano', () => {
  const requiem = on('requiem', 'after-combat', [again({ who: 'allies', within: 2, spent: true, mostHp: true })], { limit: { times: 1, per: 'turn', ifReached: true } });
  const team = (hp: number) => {
    const m = setUp([{ at: 'c4', skills: [requiem, SWORD] }, { at: 'b5' }, { at: 'd5' }], [FOE]);
    return { m, s: run(m, [adjust({ unit: 'blue-1', acted: true, hp }, { unit: 'blue-2', acted: true, hp: 20 }), attack('blue-0', 'c5', 'red-0')]) };
  };

  it('va al que más HP tiene de los que ya actuaron; si empatan, a nadie', () => {
    const { m, s } = team(25);
    expect([at(m, 'blue-1', s).acted, at(m, 'blue-2', s).acted, at(m, 'blue-0', s).acted]).toEqual([false, true, true]);
    const tie = team(20);
    expect([at(tie.m, 'blue-1', tie.s).acted, at(tie.m, 'blue-2', tie.s).acted]).toEqual([true, true]);
  });
});

describe('formas de las Divine Veins', () => {
  it('dos filas de 5: la del objetivo y la de detrás', () => {
    const flame = afterCombat('flame', [{ type: 'divine-vein', vein: 'divine-vein-flame', area: { line: 5, rows: 2 }, turns: 1 }]);
    const m = setUp([{ at: 'c4', skills: [flame, SWORD] }], [FOE]);
    const s = run(m, [attack('blue-0', 'c5', 'red-0')]);
    expect(veins(s)).toEqual(['a6', 'a7', 'b6', 'b7', 'c6', 'c7', 'd6', 'd7', 'e6', 'e7']);
  });

  it('en diagonal, las filas también van en diagonal (dibujos de "Flared Mirror" y "Blazing Lion" en la wiki)', () => {
    const flame = (rows?: 2) => afterCombat('flame', [{ type: 'divine-vein', vein: 'divine-vein-flame', area: { line: 5, ...(rows && { rows }) }, turns: 1 }]);
    const from = (square: Square, rows?: 2) => {
      const m = setUp([{ at: square, id: ARCHER, skills: [flame(rows), BOW] }], [{ at: 'd6' }]);
      return veins(run(m, [attack('blue-0', square, 'red-0')]));
    };
    // Hacia abajo a la izquierda, como en el dibujo: de arriba a la izquierda hasta abajo a la derecha.
    expect(from('e7')).toEqual(['b8', 'c7', 'd6', 'e5', 'f4']);
    expect(from('c7')).toEqual(['b4', 'c5', 'd6', 'e7', 'f8']);
    expect(from('e7', 2)).toEqual(['a7', 'b6', 'b8', 'c5', 'c7', 'd4', 'd6', 'e3', 'e5', 'f4']);
    expect(from('d4')).toEqual(['b6', 'c6', 'd6', 'e6', 'f6']);
    expect(from('f6')).toEqual(['d4', 'd5', 'd6', 'd7', 'd8']);
  });

  it('si el ataque no es recto, van en esquina aunque no sea una diagonal exacta', () => {
    const flame = (rows?: 2) => afterCombat('flame', [{ type: 'divine-vein', vein: 'divine-vein-flame', area: { line: 5, ...(rows && { rows }) }, turns: 1 }]);
    const style = can('style', [{ type: 'style', name: 'Prueba', from: 3, to: 3, rest: 0 }]);
    const from = (square: Square, rows?: 2) => {
      const m = setUp([{ at: square, skills: [flame(rows), style, SWORD] }], [{ at: 'd6' }]);
      return veins(run(m, [attack('blue-0', square, 'red-0', { style: true })]));
    };
    // A 2 columnas y 1 fila, o a 1 y 2: lo mismo que desde e7, la diagonal exacta de ese lado.
    const corner = ['b8', 'c7', 'd6', 'e5', 'f4'];
    expect(from('f7')).toEqual(corner);
    expect(from('e8')).toEqual(corner);
    expect(from('f7', 2)).toEqual(['a7', 'b6', 'b8', 'c5', 'c7', 'd4', 'd6', 'e3', 'e5', 'f4']);
    expect(from('b7')).toEqual(['b4', 'c5', 'd6', 'e7', 'f8']);
    // Recto, la fila de siempre.
    expect(from('d3')).toEqual(['b6', 'c6', 'd6', 'e6', 'f6']);
  });

  it('ninguna se pone fuera del tablero', () => {
    const m = setUp([{ at: 'b7', skills: [veinOn('stone', 'start-of-turn', { within: 2 })] }]);
    expect(veins(m.start)).not.toContain('b9');
    expect(veins(m.start)).toContain('b8');
  });

  it('un cuadro de 5 × 5 y el hielo a 2 casillas del aliado de la asistencia', () => {
    const m = setUp([{ at: 'd5', skills: [veinOn('stone', 'start-of-turn', { square: 5 })] }]);
    expect(veins(m.start)).toHaveLength(25);
    const ice = veinOn('ice', 'assist', { from: 2, within: 2, around: 'ally' });
    const n = setUp([{ at: 'd4', skills: [ice, skill('reposition')] }, { at: 'd5' }]);
    const s = run(n, [{ type: 'assist', unit: 'blue-0', to: 'd4', target: 'blue-1' }]);
    // Reposition lo deja en d3: el hielo rodea esa casilla.
    expect([at(n, 'blue-1', s).square, veins(s)]).toEqual(['d3', ['b3', 'c2', 'c4', 'd1', 'd5', 'e2', 'e4', 'f3']]);
  });

  it('el hielo alrededor de los rivales más cercanos con menos Res, si no hay ya hielo del equipo', () => {
    const cold = on('ice', 'start-of-turn', [{ type: 'divine-vein', vein: 'divine-vein-ice', area: { closestFoes: 2, from: 2, lowest: ['res'] }, turns: 2 } as MapEffect], {
      if: { type: 'not', condition: { type: 'flag', flag: 'team-ice' } },
    });
    // Los dos a 3 casillas; Ophelia tiene más Res que Alfonse.
    const m = setUp([{ at: 'd4', skills: [cold] }], [{ at: 'd7' }, { at: 'g4', id: 'ophelia-dramatic-heroine' }]);
    expect(veins(m.start)).toEqual(['b7', 'c6', 'c8', 'd5', 'd9', 'e6', 'e8', 'f7']);
    // En el turno 2 sigue la del turno 1 (dura 2), así que no pone otra.
    const next = nextTurn(m, run(m, [adjust({ unit: 'red-0', square: 'h7' })]));
    expect(veins(next)).toEqual(veins(m.start));
  });
});

describe('a quién llega', () => {
  const start = (group: object, hero: object = {}) => {
    const m = setUp([{ at: 'd5', skills: [on('mark', 'after-acting', [bonus(group as never, { atk: 6 })])], ...hero }, { at: 'c4' }, { at: 'e5' }], [{ at: 'g5' }, { at: 'g6' }, { at: 'b8' }]);
    return { m, marked: (...steps: Parameters<typeof run>[1]) => Object.entries(run(m, [...steps, move('blue-0', 'd5')]).units).flatMap(([id, u]) => (u.bonuses.atk === 6 ? [id] : [])) };
  };

  it('los que más daño han recibido (nadie si no hay heridos) y los de menos HP', () => {
    const { m, marked } = start({ who: 'allies', within: 3, mostDamaged: true });
    const max = m.heroes.get('blue-1')!.maxHp;
    expect(marked()).toEqual([]);
    expect(marked(adjust({ unit: 'blue-1', hp: max - 9 }, { unit: 'blue-2', hp: max - 5 }))).toEqual(['blue-1']);
    expect(start({ who: 'allies', within: 3, leastHp: true }).marked(adjust({ unit: 'blue-2', hp: 4 }))).toEqual(['blue-2']);
  });

  it('rivales sin otro al lado, y con menos HP máximos que la unidad', () => {
    expect(start({ who: 'foes', apartOwn: 1 }).marked()).toContain('red-2');
    expect(start({ who: 'foes', apartOwn: 1 }).marked()).not.toContain('red-0');
    expect(start({ who: 'foes', maxHpIs: { op: '<' } }).marked()).toEqual([]);
    expect(start({ who: 'foes', maxHpIs: { op: '<=' }, within: 3 }).marked()).toEqual(['red-0']);
  });

  it('el stat "al empezar la batalla" no cuenta los bonus del momento', () => {
    const steps = [adjust({ unit: 'blue-1', bonuses: { spd: 7 } })];
    expect(start({ who: 'allies', within: 3, highest: ['spd'] }).marked(...steps)).toEqual(['blue-1']);
    expect(start({ who: 'allies', within: 3, highest: ['spd'], atStart: true }).marked(...steps)).toEqual(['blue-1', 'blue-2']);
  });
});

describe('movimiento', () => {
  it('impide el teletransporte solo a los rivales de ese alcance', () => {
    const warp = can('warp', [{ type: 'warp', near: { who: 'allies', within: 9 }, within: 1 }]);
    const block = can('block', [{ type: 'block-warps', within: 3, range: 1 }]);
    const team = (id?: string) => setUp([{ at: 'e2', skills: [warp], ...(id ? { id } : {}) }, { at: 'd5' }], [{ at: 'd7', skills: [block] }]);
    expect(reaches(team(), 'blue-0', 'd6')).toBe(false);
    expect(reaches(team('norne-the-volunteer'), 'blue-0', 'd6')).toBe(true);
  });

  it('va cerca de las casillas con un aliado o una Divine Vein', () => {
    const kill = can('kill', [{ type: 'warp-terrain', has: ['ally', 'divine-vein'], reach: 2, within: 2 }]);
    const m = setUp([{ at: 'd3', skills: [kill] }, { at: 'd5' }]);
    expect([reaches(m, 'blue-0', 'd7'), reaches(m, 'blue-0', 'd8')]).toEqual([true, false]);
  });

  it('Distant Swap al activarse Canto llega a 2 casillas; Reposition, a 1', () => {
    const canto = (move_: 'swap' | 'reposition', spaces?: number) =>
      setUp([{ at: 'c4', skills: [can('canto', [{ type: 'canto', spaces: 1 }, { type: 'canto-assist', move: move_, ...(spaces ? { spaces } : {}) }]), SWORD] }, { at: 'c3' }], [FOE]);
    const steps = [attack('blue-0', 'c5', 'red-0'), { type: 'canto', unit: 'blue-0', to: 'c5', assist: 'blue-1' } as const];
    const far = canto('swap', 2);
    const s = run(far, steps);
    expect([at(far, 'blue-0', s).square, at(far, 'blue-1', s).square]).toEqual(['c3', 'c5']);
    expect(() => run(canto('reposition'), steps)).toThrow(/no puede mover así/);
  });
});

describe('después del combate', () => {
  it('acaba la acción del rival que aún no había actuado', () => {
    const sleep = afterCombat('sleep', [{ type: 'end-action', target: 'foe' }]);
    const m = setUp([{ at: 'c4', skills: [sleep, SWORD] }], [FOE]);
    const s = run(m, [attack('blue-0', 'c5', 'red-0')]);
    expect([at(m, 'red-0', s).acted, at(m, 'red-0', s).hasActed]).toEqual([true, false]);
  });

  it('Cadenza contra los rivales del cuadro de 3 × 3 del objetivo', () => {
    const world = afterCombat('world', [{ type: 'cadenza', square: 3 }]);
    const m = setUp([{ at: 'c4', skills: [world, SWORD] }], [FOE, { at: 'd7' }, { at: 'c8' }]);
    const s = applyStep(m, m.start, attack('blue-0', 'c5', 'red-0')).state;
    expect(s.open?.cadenza).toEqual(['red-0', 'red-1']);
  });

  it('un Style de "una vez por turno" (rest 0) vuelve en el turno siguiente', () => {
    const style = can('style', [{ type: 'style', name: 'Prueba', from: 2, to: 2, rest: 0 }]);
    const m = setUp([{ at: 'c4', skills: [style, SWORD] }], [FOE]);
    const s = run(m, [attack('blue-0', 'c4', 'red-0', { style: true })]);
    expect(matchUnit(s, 'blue-0').styleFrom).toBe(2);
  });
});

/** Un bloque con los dos momentos de otro aliado compila como tipo. */
export const TYPES: MapBlock = passive('t', [{ when: 'on-map', at: ['ally-combat', 'ally-assist'], then: [again('ally')] }]).effects[0] as MapBlock;

describe('Canto que teletransporta', () => {
  /** La unidad anda de c3 a c4, ataca a red-0 (c6) y se le abre Canto; e4 tiene un aliado. */
  const canto = (to: object | 'origin', more: Parameters<typeof setUp>[1] = []) => {
    const m = setUp([{ at: 'c3', id: ARCHER, skills: [can('canto', [{ type: 'canto', to } as never]), BOW] }, { at: 'e4' }], [FOE, ...more]);
    const s = run(m, [attack('blue-0', 'c4', 'red-0')]);
    return { m, s, squares: [...cantoMoves(m, s)].sort() };
  };

  it('junto a un aliado a 2 casillas (Ally 2) o a 2 de él (Ally 2, 2)', () => {
    expect(canto({ ally: 2 }).squares).toEqual(['c4', 'd4', 'e3', 'e5', 'f4']);
    expect(canto({ ally: 2, within: 2 }).squares).toEqual(['c4', 'd3', 'd4', 'd5', 'e2', 'e3', 'e5', 'e6', 'f3', 'f4', 'f5', 'g4']);
    // Con el aliado a 2 casillas y Canto (Ally 1) no hay a dónde ir: la acción acaba ahí.
    const { s, squares } = canto({ ally: 1 });
    expect([squares, s.open, s.phase]).toEqual([[], null, 'red']);
  });

  it('a la casilla de la que salió (Recall) y al cuadro de 3 × 3', () => {
    const { m, s, squares } = canto('origin');
    expect(squares).toEqual(['c3', 'c4']);
    expect(at(m, 'blue-0', run(m, [{ type: 'canto', to: 'c3' }], s)).square).toBe('c3');
    expect(canto({ square: 3 }).squares).toEqual(['b3', 'b4', 'b5', 'c3', 'c4', 'c5', 'd3', 'd4', 'd5']);
  });

  it('cuenta como teletransporte: lo impide un rival que lo impida', () => {
    expect(canto('origin', [{ at: 'd6', skills: [can('block', [{ type: 'block-warps', within: 4 }])] }]).squares).toEqual([]);
  });

  it('con Canto Control, la acción de uno de alcance 2 termina ahí', () => {
    const m = setUp([{ at: 'c3', id: ARCHER, skills: [can('canto', [{ type: 'canto', to: 'origin' }]), BOW] }], [FOE]);
    const s = run(m, [adjust({ unit: 'blue-0', statuses: ['canto-control'] }), attack('blue-0', 'c4', 'red-0')]);
    expect([[...cantoMoves(m, s)], s.open, at(m, 'blue-0', s).square]).toEqual([[], null, 'c4']);
  });
});

describe('más filtros de grupo', () => {
  const marked = (group: object, blue: Parameters<typeof setUp>[0], red: Parameters<typeof setUp>[1], ...steps: Parameters<typeof run>[1]) => {
    const [own, ...rest] = blue;
    const m = setUp([{ ...own, skills: [on('mark', 'after-acting', [bonus(group as never, { atk: 6 })]), ...(own!.skills ?? [])] }, ...rest], red);
    return Object.entries(run(m, [...steps, move('blue-0', own!.at!)]).units).flatMap(([id, u]) => (u.bonuses.atk === 6 ? [id] : []));
  };
  const FAR: Parameters<typeof setUp>[1] = [{ at: 'h10' }, { at: 'g10' }, { at: 'f10' }, { at: 'h9' }, { at: 'g9' }];

  it('«Atk ≤ el de la unidad + 9 − 3 × distancia» cambia con la distancia', () => {
    const group = { who: 'foes', within: 4, statIs: { key: 'atk', op: '<=', plus: 9, perSpace: -3 } };
    // Los tres llevan la misma unidad: con la misma Atk llega a 3 casillas y no a 4.
    expect(marked(group, [{ at: 'd5' }], [{ at: 'd8' }, { at: 'e8' }])).toEqual(['red-0']);
  });

  it('sin un estado, con N efectos Bonus o más, y los que más tienen', () => {
    const foes: Parameters<typeof setUp>[1] = [{ at: 'd7' }, { at: 'e7' }, { at: 'c7' }];
    const give = adjust({ unit: 'red-0', statuses: ['dominance', 'charge'] }, { unit: 'red-1', statuses: ['dominance', 'gravity'] });
    expect(marked({ who: 'foes', within: 4, lacks: 'dominance' }, [{ at: 'd5' }], foes, give)).toEqual(['red-2']);
    expect(marked({ who: 'foes', bonusesAtLeast: 2 }, [{ at: 'd5' }], foes, give)).toEqual(['red-0']);
    expect(marked({ who: 'foes', mostBonuses: true }, [{ at: 'd5' }], foes, give)).toEqual(['red-0']);
    expect(marked({ who: 'foes', mostBonuses: true }, [{ at: 'd5' }], foes)).toEqual([]);
  });

  it('con el contador a N del máximo', () => {
    const team: Parameters<typeof setUp>[0] = [{ at: 'd5' }, { at: 'd4', skills: ['moonbow'] }, { at: 'e5', skills: ['moonbow'] }];
    expect(marked({ who: 'allies', within: 2, charged: 1 }, team, FAR, adjust({ unit: 'blue-1', specialCount: 1 }))).toEqual(['blue-1']);
  });

  it('con menos HP que los HP máximos de la unidad', () => {
    const group = { who: 'foes', within: 3, hpIs: { op: '<', ofMax: true } };
    expect(marked(group, [{ at: 'd5' }], [{ at: 'd7' }, { at: 'e7' }], adjust({ unit: 'red-1', hp: 30 }, { unit: 'blue-0', hp: 5 }))).toEqual(['red-1']);
  });

  it('de otro juego', () => {
    const group = { who: 'allies', within: 3, otherTitle: true };
    expect(marked(group, [{ at: 'd5' }, { at: 'd4', id: ARCHER }, { at: 'e5' }], FAR)).toEqual(['blue-1']);
  });

  it('los aliados más cercanos a un rival y «si solo hay uno»', () => {
    const team: Parameters<typeof setUp>[0] = [{ at: 'c3' }, { at: 'c5' }, { at: 'e5' }, { at: 'f3' }, { at: 'g3' }];
    const near = { who: 'allies', nearestToFoes: true };
    expect(marked(near, team, [{ at: 'd7' }, { at: 'h10' }, { at: 'g10' }, { at: 'h9' }, { at: 'g9' }])).toEqual(['blue-1', 'blue-2']);
    expect(marked({ ...near, onlyOne: true }, team, [{ at: 'd7' }, { at: 'h10' }, { at: 'g10' }, { at: 'h9' }, { at: 'g9' }])).toEqual([]);
    expect(marked({ ...near, onlyOne: true }, team, [{ at: 'c7' }, { at: 'h10' }, { at: 'g10' }, { at: 'h9' }, { at: 'g9' }])).toEqual(['blue-1']);
  });

  it('con una skill de Savior', () => {
    expect(marked({ who: 'foes', within: 4, savior: true }, [{ at: 'd5' }], [{ at: 'd7', id: 'amelia-rose-of-the-war', skills: ['a-d-far-save-3'] }, { at: 'e7' }])).toEqual(['red-0']);
  });

  it('sin el otro de la asistencia, o solo él', () => {
    const help = (group: object) => {
      const m = setUp([{ at: 'd4', skills: [on('mark', 'assist', [bonus({ who: 'allies', within: 3, ...group } as never, { atk: 6 })]), skill('reposition')] }, { at: 'd5' }, { at: 'e4' }]);
      const s = run(m, [{ type: 'assist', unit: 'blue-0', to: 'd4', target: 'blue-1' }]);
      return Object.entries(s.units).flatMap(([id, u]) => (u.bonuses.atk === 6 ? [id] : []));
    };
    expect(help({ isAlly: true })).toEqual(['blue-1']);
    expect(help({ notAlly: true })).toContain('blue-2');
    expect(help({ notAlly: true })).not.toContain('blue-1');
  });
});

describe('efectos nuevos', () => {
  const start = (then: readonly MapEffect[], foes: Parameters<typeof setUp>[1], more: Partial<MapBlock> = {}) => ({ blue: [{ at: 'd5' as const, skills: [on('act', 'after-acting', then, more)] }], foes });

  it('baja el stat más alto del objetivo, con el Atk 15 menos', () => {
    const { blue, foes } = start([{ type: 'penalize-highest', target: { who: 'foes', within: 3 }, amount: 5 }], [{ at: 'd7' }]);
    const m = setUp(blue, foes);
    const { atk, spd, def, res } = unitStats(m, m.start, 'red-0');
    const worth = { atk: atk - 15, spd, def, res };
    const top = Object.entries(worth).sort((a, b) => b[1] - a[1])[0]![0];
    expect(at(m, 'red-0', run(m, [move('blue-0', 'd5')])).penalties).toEqual({ [top]: 5 });
    const two = setUp([{ at: 'd5', skills: [on('act', 'after-acting', [{ type: 'penalize-highest', target: { who: 'foes', within: 3 }, amount: 6, count: 2 }])] }], foes);
    expect(Object.keys(at(two, 'red-0', run(two, [move('blue-0', 'd5')])).penalties)).toHaveLength(2);
  });

  it('los bonus que ya tenía pasan a penalizaciones', () => {
    const { blue, foes } = start([{ type: 'bonuses-to-penalties', target: { who: 'foes', within: 3 } }], [{ at: 'd7' }]);
    const m = setUp(blue, foes);
    const u = at(m, 'red-0', run(m, [adjust({ unit: 'red-0', bonuses: { atk: 6 }, penalties: { atk: 4, spd: 3 } }), move('blue-0', 'd5')]));
    expect([u.bonuses, u.penalties]).toEqual([{}, { atk: 6, spd: 3 }]);
  });

  it('copia las penalizaciones a los rivales, o los Bonus menos uno', () => {
    const m = setUp([{ at: 'd5', skills: [on('act', 'after-acting', [{ type: 'share-bonuses', from: { who: 'allies', within: 1 }, to: { who: 'foes', within: 3 }, kind: 'penalty', stats: true }])] }, { at: 'd4' }], [{ at: 'd7' }]);
    const hand = adjust({ unit: 'blue-1', statuses: ['guard', 'dominance'], penalties: { def: 7 } });
    const s = run(m, [hand, move('blue-0', 'd5')]);
    expect([at(m, 'red-0', s).statuses, at(m, 'red-0', s).penalties]).toEqual([['guard'], { def: 7 }]);
    const n = setUp([{ at: 'd5', skills: [on('act', 'after-acting', [{ type: 'share-bonuses', from: 'unit', to: { who: 'allies', within: 1 }, except: ['charge'] }])] }, { at: 'd4' }]);
    const t = run(n, [adjust({ unit: 'blue-0', statuses: ['charge', 'dominance'] }), move('blue-0', 'd5')]);
    expect(at(n, 'blue-1', t).statuses).toEqual(['dominance']);
  });

  it('quita el hielo del rival en sus 3 filas o columnas, no el propio ni otras', () => {
    const { blue, foes } = start([{ type: 'break-ice', rowsColumns: 3 }], [{ at: 'h8' }]);
    const m = setUp(blue, foes);
    const veinsOn = { a4: { status: 'divine-vein-ice', side: 'red' }, e8: { status: 'divine-vein-ice', side: 'red' }, a8: { status: 'divine-vein-ice', side: 'red' }, d4: { status: 'divine-vein-ice', side: 'blue' }, b5: { status: 'divine-vein-stone', side: 'red' } } as const;
    expect(veins(run(m, [{ type: 'adjust', changes: [], veins: veinsOn }, move('blue-0', 'd5')]))).toEqual(['a8', 'b5', 'd4']);
  });

  it('un Special que se activa deja la marca del turno', () => {
    const cond = { type: 'flag', flag: 'used-special' } as const;
    const m = setUp([{ at: 'c4', skills: [on('act', 'after-acting', [bonus('unit', { atk: 6 })], { if: cond }), SWORD, 'moonbow'] }], [FOE]);
    expect(at(m, 'blue-0', run(m, [attack('blue-0', 'c5', 'red-0')])).bonuses).toEqual({});
    expect(at(m, 'blue-0', run(m, [adjust({ unit: 'blue-0', specialCount: 0 }), attack('blue-0', 'c5', 'red-0')])).bonuses).toEqual({ atk: 6 });
  });

  it('Cadenza hasta dos veces por turno, si la anterior no fue contra alguien más lejos', () => {
    const scroll = afterCombat('scroll', [{ type: 'cadenza', within: 3, times: 2, again: true }]);
    const once = afterCombat('once', [{ type: 'cadenza', within: 3 }]);
    const reds: Parameters<typeof setUp>[1] = [FOE, { at: 'd6' }, { at: 'b6' }];
    const steps = [attack('blue-0', 'c5', 'red-0'), { type: 'cadenza', target: 'red-1' } as const];
    const m = setUp([{ at: 'c4', skills: [scroll, SWORD] }], reds);
    const s = run(m, steps);
    expect(s.open?.cadenza).toEqual(['red-0', 'red-1', 'red-2']);
    expect(run(m, [{ type: 'cadenza', target: 'red-2' }], s).open).toBeNull();
    const n = setUp([{ at: 'c4', skills: [once, SWORD] }], reds);
    expect(run(n, steps).open).toBeNull();
  });

  it('transformarse solo cuando lo dice la skill', () => {
    const beast = 'nailah-unflinching-eye';
    const FANG = { ...skill(SWORD), id: 'test-fang', canUseWeapon: ['blue-beast'] } as SkillData;
    const stone = passive('stone', [{ when: 'always', then: [{ type: 'own-transform' }] }, { when: 'always', if: { type: 'turn', op: '>=', value: 2 }, then: [{ type: 'transforms' }] }] as never);
    const m = setUp([{ at: 'd5', id: beast, skills: [stone, FANG] }, { at: 'a4', id: beast, skills: [FANG] }], []);
    const transformed = (id: string, state = m.start) => at(m, id, state).flags.includes('transformed');
    expect([transformed('blue-0'), transformed('blue-1')]).toEqual([false, true]);
    expect(transformed('blue-0', nextTurn(m, m.start))).toBe(true);
  });

  it('un efecto de combate de una vez por partida no vuelve en el turno siguiente', () => {
    const once = passive('once', [{ when: 'after-combat', limit: 'map', then: [{ type: 'stat-bonus', target: 'unit', stats: { atk: 6 } }] }] as never);
    const m = setUp([{ at: 'c4', skills: [once, SWORD] }], [FOE]);
    const first = run(m, [attack('blue-0', 'c5', 'red-0')]);
    expect(at(m, 'blue-0', first).bonuses).toEqual({ atk: 6 });
    const later = run(m, [...(nextTurn(m, first).phase === 'red' ? [over] : []), attack('blue-0', 'c5', 'red-0', { free: true })], nextTurn(m, first));
    expect(at(m, 'blue-0', later).bonuses).toEqual({});
  });
});

describe('piezas para textos sueltos', () => {
  it('Canto Control a los rivales que activan Canto cerca', () => {
    const canto = can('canto', [{ type: 'canto', spaces: 2 }]);
    const team = (within: number) => setUp([{ at: 'c4', skills: [canto, SWORD] }], [FOE, { at: 'c8', skills: [can('curb', [{ type: 'curb-canto', within }])] }]);
    const near = team(3);
    const s = run(near, [attack('blue-0', 'c5', 'red-0')]);
    expect([cantoLeft(near, s), at(near, 'blue-0', s).statuses]).toEqual([1, ['canto-control']]);
    const far = team(2);
    expect(cantoLeft(far, run(far, [attack('blue-0', 'c5', 'red-0')]))).toBe(2);
  });

  it('después del combate, al aliado más cercano o al rival con más Spd', () => {
    const hurt = afterCombat('hurt', [{ type: 'damage', target: { who: 'allies', around: 'unit', nearest: true }, amount: 20 }]);
    const m = setUp([{ at: 'c4', skills: [hurt, SWORD] }, { at: 'c3' }, { at: 'a3' }], [FOE]);
    const s = run(m, [attack('blue-0', 'c5', 'red-0')]);
    const lost = (id: string) => m.heroes.get(id)!.maxHp - at(m, id, s).hp;
    expect([lost('blue-1'), lost('blue-2')]).toEqual([20, 0]);
    const slow = afterCombat('slow', [{ type: 'inflict-status', target: { who: 'foes', around: 'foe', within: 3, highest: ['spd'] }, status: 'gravity' }]);
    const n = setUp([{ at: 'c4', skills: [slow, SWORD] }], [FOE, { at: 'c8' }, { at: 'd7' }, { at: 'h9' }]);
    const t = run(n, [adjust({ unit: 'red-1', bonuses: { spd: 3 } }, { unit: 'red-3', bonuses: { spd: 6 } }), attack('blue-0', 'c5', 'red-0')]);
    expect(Object.entries(t.units).flatMap(([id, u]) => (u.statuses.includes('gravity') ? [id] : []))).toEqual(['red-1']);
  });

  it('acaba la acción de quien no actuó y deja el estado a quien ya actuó', () => {
    const doom = afterCombat('doom', [{ type: 'end-action', target: { who: 'foes', around: 'foe', within: 2 }, orStatus: 'action-ends-after-start-of-turn' }]);
    const m = setUp([{ at: 'c4', skills: [doom, SWORD] }], [FOE, { at: 'c7' }, { at: 'd6' }]);
    const s = run(m, [adjust({ unit: 'red-1', acted: true }), attack('blue-0', 'c5', 'red-0')]);
    expect([at(m, 'red-1', s).statuses, at(m, 'red-2', s).acted, at(m, 'red-2', s).statuses]).toEqual([['action-ends-after-start-of-turn'], true, []]);
  });

  it('lo de después del combate en el mapa puede pedir que se activara su Special', () => {
    const m = setUp([{ at: 'c4', skills: [on('act', 'after-combat', [bonus('unit', { atk: 6 })], { if: { type: 'special-triggered' } }), SWORD, 'moonbow'] }], [FOE]);
    expect(at(m, 'blue-0', run(m, [attack('blue-0', 'c5', 'red-0')])).bonuses).toEqual({});
    expect(at(m, 'blue-0', run(m, [adjust({ unit: 'blue-0', specialCount: 0 }), attack('blue-0', 'c5', 'red-0')])).bonuses).toEqual({ atk: 6 });
  });

  it('sabe si recibió una asistencia y si combatió en esa acción', () => {
    const flag = (name: string) => ({ type: 'not', condition: { type: 'flag', flag: name } }) as never;
    const act = on('act', 'after-acting', [again()], { if: { type: 'all', of: [flag('just-fought'), flag('used-assist'), flag('got-assist')] } as never });
    const m = setUp([{ at: 'c4', skills: [act, SWORD] }, { at: 'c3', skills: [skill('reposition')] }], [FOE]);
    expect(at(m, 'blue-0', run(m, [move('blue-0', 'c4')])).acted).toBe(false);
    expect(at(m, 'blue-0', run(m, [attack('blue-0', 'c5', 'red-0')])).acted).toBe(true);
    const helped = run(m, [{ type: 'assist', unit: 'blue-1', to: 'c3', target: 'blue-0' }]);
    expect(at(m, 'blue-0', run(m, [over, move('blue-0', at(m, 'blue-0', helped).square!)], helped)).acted).toBe(true);
  });
});

describe('asistencias: HP, contador y Canto con Sing', () => {
  const assist = (kind: AssistKind, then: readonly object[]) =>
    ({ id: `test-${kind}`, name: kind, wikiPage: '(ficticio)', slot: 'assist', exclusive: false, assistKind: [kind], effects: [{ when: 'on-map', at: ['assist'], assist: { as: 'used' }, then }] }) as unknown as SkillData;
  const heal = (amount: number, more: object = {}) => ({ type: 'heal', target: 'ally', amount, ...more });
  const help = { type: 'assist', unit: 'blue-0', to: 'c4', target: 'blue-1' } as const;
  const hp = (m: Parameters<typeof at>[0], s: Parameters<typeof run>[2]) => [at(m, 'blue-0', s).hp, at(m, 'blue-1', s).hp];

  it('la unidad recupera o pierde parte de lo que cura, contando solo lo que de verdad curó', () => {
    const team = (percent: number, own = 10) => {
      const m = setUp([{ at: 'c4', skills: [assist('staff', [heal(12), { type: 'heal-share', target: 'unit', percent }])] }, { at: 'c5' }]);
      return hp(m, run(m, [adjust({ unit: 'blue-0', hp: own }, { unit: 'blue-1', hp: 20 }), help]));
    };
    expect(team(50)).toEqual([16, 32]);
    expect(team(-100, 30)).toEqual([18, 32]);
  });

  it('cura más cuanto menos HP tiene (Rehabilitate) y se cambian los HP (Reciprocal Aid)', () => {
    const m = setUp([{ at: 'c4', skills: [assist('staff', [heal(7, { belowHalf: true })])] }, { at: 'c5' }]);
    const max = m.heroes.get('blue-1')!.maxHp;
    const after = (left: number) => hp(m, run(m, [adjust({ unit: 'blue-1', hp: left }), help]))[1]! - left;
    expect([after(max - 10), after(15)]).toEqual([7, Math.min(max - 15, 7 + max - 30)]);
    const swap = setUp([{ at: 'c4', skills: [assist('staff', [{ type: 'swap-hp' }])] }, { at: 'c5' }]);
    expect(hp(swap, run(swap, [adjust({ unit: 'blue-0', hp: 30 }, { unit: 'blue-1', hp: 4 }), help]))).toEqual([4, 30]);
  });

  it('con Canto puede dar otra acción a un aliado que ya actuó, una vez por turno', () => {
    const sing = can('sing', [{ type: 'canto', spaces: 2 }, { type: 'canto-assist', move: 'sing' }]);
    const more = on('more', 'after-acting', [again(), { type: 'renew-canto', target: 'unit' } as MapEffect], { limit: { times: 1, per: 'turn' } });
    const m = setUp([{ at: 'c4', skills: [sing, more, SWORD] }, { at: 'b3' }, { at: 'd3' }], [FOE]);
    const fought = run(m, [adjust({ unit: 'blue-1', acted: true }), attack('blue-0', 'c5', 'red-0')]);
    const canto = (to: Square, assisted: string): MatchStep => ({ type: 'canto', to, assist: assisted });
    expect(() => run(m, [canto('c3', 'blue-2')], fought)).toThrow('todavía puede actuar');
    expect(() => run(m, [canto('c4', 'blue-1')], fought)).toThrow('no está al lado');
    const sung = run(m, [canto('c3', 'blue-1')], fought);
    expect([at(m, 'blue-1', sung).acted, at(m, 'blue-0', sung).acted]).toEqual([false, false]);
    const second = run(m, [over, adjust({ unit: 'blue-1', acted: true }), attack('blue-0', 'c5', 'red-0')], sung);
    expect(() => run(m, [canto('c4', 'blue-1')], second)).toThrow();
    expect(() => run(m, [canto('c3', 'blue-1')], second)).toThrow('ya usó');
  });
});

describe('filtros y efectos de la última tanda', () => {
  const marks = (group: object, blue: Parameters<typeof setUp>[0], red: Parameters<typeof setUp>[1], steps: readonly MatchStep[] = []) => {
    const m = setUp(blue.map((h, i) => (i === 0 ? { ...h, skills: [on('mark', 'after-acting', [bonus(group as never, { atk: 6 })]), ...(h.skills ?? [])] } : h)), red);
    const s = run(m, [...steps, move('blue-0', at(m, 'blue-0').square!)]);
    return Object.entries(s.units).flatMap(([id, u]) => (u.bonuses.atk === 6 ? [id] : [])).sort();
  };
  const AWAY = [{ at: 'h10' }, { at: 'g10' }, { at: 'h9' }, { at: 'g9' }] as const;

  it('por contador, por tipo de Special y por lo que ya hicieron', () => {
    const red = [{ at: 'd7', skills: [SWORD, 'moonbow'] }, { at: 'e7', skills: [SWORD, 'miracle'] }, ...AWAY.slice(0, 3)] as const;
    const base = { who: 'foes', within: 6 };
    const ready = adjust({ unit: 'red-0', specialCount: 0 }, { unit: 'red-1', specialCount: 0 });
    expect(marks({ ...base, countAtMost: 0 }, [{ at: 'd5' }], red, [ready])).toEqual(['red-0', 'red-1']);
    expect(marks({ ...base, countAtMost: 0, attackSpecial: true }, [{ at: 'd5' }], red, [ready])).toEqual(['red-0']);
    expect(marks({ who: 'allies', canAct: true }, [{ at: 'd5' }, { at: 'd4' }, { at: 'e4' }, { at: 'a4' }, { at: 'a5' }], AWAY, [adjust(...['blue-2', 'blue-3', 'blue-4'].map((unit) => ({ unit, acted: true })))])).toEqual(['blue-1']);
  });

  it('deja fuera a los jinetes de alcance 2', () => {
    const team = [{ at: 'd5' }, { at: 'd4', id: 'bruno-masked-knight' }, { at: 'e4', id: 'abel-the-panther' }, { at: 'c4', id: 'athos-omniscient-one' }] as const;
    expect(marks({ who: 'allies', within: 2, notRangedCavalry: true }, team, AWAY)).toEqual(['blue-2', 'blue-3']);
  });

  it('sube los bonus que ya se tienen, hasta un máximo', () => {
    const raise = on('raise', 'after-start-of-turn', [{ type: 'raise-bonuses', target: 'unit', amount: 3, max: 10 } as MapEffect]);
    const give = on('give', 'start-of-turn', [bonus('unit', { atk: 6, spd: 9 })]);
    const m = setUp([{ at: 'd5', skills: [raise, give] }]);
    expect(at(m, 'blue-0').bonuses).toEqual({ atk: 9, spd: 10 });
  });

  it('no deja que lleguen penalizaciones en ese momento', () => {
    const sap = on('sap', 'start-of-phase', [{ type: 'stat-penalty', target: { who: 'foes' }, stats: { atk: 7 } }, { type: 'inflict-status', target: { who: 'foes' }, status: 'gravity' }] as never);
    const guard = on('guard', 'start-of-phase', [{ type: 'resist', target: { who: 'allies', withUnit: true, within: 2 }, penalties: true } as never]);
    const m = setUp([{ at: 'c4', skills: [guard] }, { at: 'c5' }, { at: 'g4' }], [{ at: 'h9', skills: [sap] }]);
    expect(['blue-0', 'blue-1', 'blue-2'].map((id) => [at(m, id).penalties.atk ?? 0, at(m, id).statuses.length])).toEqual([[0, 0], [0, 0], [7, 1]]);
  });

  it('un aliado cercano no deja que le acaben la acción', () => {
    const doom = afterCombat('doom', [{ type: 'end-action', target: { who: 'foes', around: 'foe', within: 3 } }]);
    const m = setUp([{ at: 'c4', skills: [doom, SWORD] }], [FOE, { at: 'c8', skills: [can('firm', [{ type: 'keeps-action', within: 1 }])] }, { at: 'd8' }, { at: 'b7' }]);
    const s = run(m, [attack('blue-0', 'c5', 'red-0')]);
    expect(['red-1', 'red-2', 'red-3'].map((id) => at(m, id, s).acted)).toEqual([false, false, true]);
  });

  it('el aliado al que atacan cuenta en «cuando un aliado combate»', () => {
    const watch = on('watch', 'ally-combat', [bonus('unit', { atk: 6 })], { by: [near(3)], defends: true });
    const m = setUp([{ at: 'c4', skills: [watch] }, { at: 'c5' }], [{ at: 'c7', skills: [SWORD] }]);
    const s = run(m, [over, attack('red-0', 'c6', 'blue-1', { free: true })]);
    expect(at(m, 'blue-0', s).bonuses).toEqual({ atk: 6 });
  });
});

describe('formas nuevas de Divine Veins', () => {
  it('la casilla del rival y sus diagonales; a 2 casillas de la unidad y de su aliado', () => {
    const hell = afterCombat('hell', [{ type: 'divine-vein', vein: 'divine-vein-hell', area: { diagonals: true }, turns: 1 }]);
    const m = setUp([{ at: 'c4', skills: [hell, SWORD] }], [FOE]);
    expect(veins(run(m, [attack('blue-0', 'c5', 'red-0')]))).toEqual(['b5', 'b7', 'c6', 'd5', 'd7']);
    const ring = setUp([{ at: 'a5', skills: [veinOn('stone', 'start-of-turn', { ring: 1, allies: { who: 'allies', within: 1 } })] }, { at: 'b5' }]);
    expect(veins(ring.start)).toEqual(['a4', 'a6', 'b4', 'b6', 'c5']);
  });

  it('quita la suya de debajo al acabar el combate', () => {
    const clear = afterCombat('clear', [{ type: 'clear-vein' }]);
    const stone = veinOn('stone', 'start-of-turn', { within: 1 });
    const m = setUp([{ at: 'c5', skills: [clear, stone, SWORD] }], [FOE]);
    expect(veins(m.start)).toEqual(['b5', 'c4', 'c5', 'c6', 'd5']);
    expect(veins(run(m, [attack('blue-0', 'c5', 'red-0')]))).toEqual(['b5', 'c4', 'c6', 'd5']);
  });
});
