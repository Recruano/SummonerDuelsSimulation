import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { validateStatuses } from '../../src/data/validate';

const { statuses, statusesById } = loadGameData();

describe('data/statuses.json', () => {
  it('tiene los 122 estados de la tabla StatusEffects de la wiki (sin "Bonus" ni "Penalty" de stats)', () => {
    // Consulta del 2026-12-19: 124 filas, de las que 2 son los bonus y
    // penalizaciones de stats (van en BattleUnit.bonuses/penalties).
    const effects = statuses.filter((s) => s.kind !== 'vein');
    expect(effects).toHaveLength(122);
    expect(statuses.filter((s) => s.kind === 'penalty')).toHaveLength(29);
    expect(statusesById.has('bonus')).toBe(false);
    expect(statusesById.has('penalty')).toBe(false);
  });

  it('las Divine Veins van aparte (kind "vein"): no son efectos Bonus ni Penalty', () => {
    const veins = statuses.filter((s) => s.kind === 'vein').map((s) => s.id);
    expect(veins).toEqual(['flame', 'green', 'haze', 'hell', 'ice', 'icicle', 'stone', 'vert', 'water'].map((v) => `divine-vein-${v}`));
  });

  it('los estados conocidos tienen su tipo', () => {
    expect(statusesById.get('panic')?.kind).toBe('penalty');
    expect(statusesById.get('guard')?.kind).toBe('penalty');
    expect(statusesById.get('null-follow-up')?.kind).toBe('bonus');
    expect(statusesById.get('null-panic')?.kind).toBe('bonus');
  });

  it('los implementados tienen efectos y los "pendientes" dicen qué falta', () => {
    for (const s of statuses) {
      if (s.combat === 'implemented') expect(s.effects.length, s.id).toBeGreaterThan(0);
      if (s.combat === 'pending') expect(s.pending, s.id).toBeTruthy();
      if (s.combat === 'none') expect(s.effects.filter((b) => b.when !== 'on-map' && b.when !== 'always'), s.id).toEqual([]);
    }
  });
});

describe('validateStatuses', () => {
  const ok = {
    id: 'example-status',
    name: 'Example',
    wikiPage: 'Example',
    kind: 'bonus',
    combat: 'implemented',
    description: 'Ejemplo.',
    effects: [{ when: 'during-combat', then: [{ type: 'vantage' }] }],
  };

  it('acepta un estado correcto', () => {
    expect(validateStatuses([ok]).errors).toEqual([]);
  });

  it('rechaza un estado implementado sin efectos y uno "none" con efectos', () => {
    expect(validateStatuses([{ ...ok, effects: [] }]).errors.join()).toContain('necesita al menos un bloque');
    expect(validateStatuses([{ ...ok, combat: 'none' }]).errors.join()).toContain('solo lleva bloques de mapa');
  });

  it('exige "pending" solo en los pendientes', () => {
    expect(validateStatuses([{ ...ok, combat: 'pending', effects: [] }]).errors.join()).toContain('pending');
    expect(validateStatuses([{ ...ok, pending: 'algo' }]).errors.join()).toContain('solo va con combat');
  });

  it('rechaza tipos desconocidos e ids repetidos', () => {
    expect(validateStatuses([{ ...ok, kind: 'neutral' }]).ok).toBe(false);
    expect(validateStatuses([ok, { ...ok, name: 'Otro' }]).errors.join()).toContain('id repetido');
  });
});
