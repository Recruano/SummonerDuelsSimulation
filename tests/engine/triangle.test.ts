/**
 * Triángulo de armas. Las tablas de Cancel Affinity vienen de la plantilla
 * "InteractionWeaponTriangle" de la wiki (CC BY-NC-SA), consultada el 2026-12-18:
 * una unidad azul (Mathilda) contra una verde (Azura, desventaja) y contra una
 * roja (Roy, ventaja), con Triangle Adept 1/2/3 en el rival.
 */
import { describe, expect, it } from 'vitest';
import { colorAdvantage, triangleEffect, type TriangleSkills } from '../../src/engine/triangle';
import { isEffectiveAgainst, mitigatingStat } from '../../src/engine/weapons';

const ta = (level: 0 | 1 | 2 | 3): TriangleSkills => ({
  affinity: [0, 10, 15, 20][level]!,
  cancelAffinity: 0,
});
const ca = (level: 0 | 1 | 2 | 3): TriangleSkills => ({ affinity: 0, cancelAffinity: level });

/** Modificador con signo que recibe la unidad azul al atacar, en %. */
function blueModifier(rivalColor: 'green' | 'red', blueCa: 0 | 1 | 2 | 3, rivalTa: 0 | 1 | 2 | 3): number {
  const t = triangleEffect('blue', rivalColor, ca(blueCa), ta(rivalTa));
  return t.direction * t.percent + 0; // + 0 convierte −0 en 0

}

describe('ventaja por colores', () => {
  it('rojo > verde > azul > rojo', () => {
    expect(colorAdvantage('red', 'green')).toBe(1);
    expect(colorAdvantage('green', 'blue')).toBe(1);
    expect(colorAdvantage('blue', 'red')).toBe(1);
    expect(colorAdvantage('green', 'red')).toBe(-1);
  });

  it('incoloro y mismo color: nada', () => {
    expect(colorAdvantage('colorless', 'red')).toBe(0);
    expect(colorAdvantage('red', 'colorless')).toBe(0);
    expect(colorAdvantage('blue', 'blue')).toBe(0);
    expect(triangleEffect('colorless', 'red', ta(3), ta(3))).toEqual({ direction: 0, percent: 0 });
  });

  it('sin skills: ±20 %', () => {
    expect(triangleEffect('red', 'green')).toEqual({ direction: 1, percent: 20 });
    expect(triangleEffect('green', 'red')).toEqual({ direction: -1, percent: 20 });
  });
});

describe('afinidad (Triangle Adept)', () => {
  it('Triangle Adept 3 lleva el triángulo a ±40 %', () => {
    expect(triangleEffect('red', 'green', ta(3))).toEqual({ direction: 1, percent: 40 });
  });

  it('no se acumula: con Triangle Adept 3 en los dos, sigue siendo ±40 %', () => {
    expect(triangleEffect('red', 'green', ta(3), ta(3))).toEqual({ direction: 1, percent: 40 });
  });

  it('cuenta la mayor afinidad aunque esté en el rival', () => {
    expect(triangleEffect('red', 'green', ta(1), ta(3))).toEqual({ direction: 1, percent: 40 });
  });
});

describe('Cancel Affinity: tablas de la wiki', () => {
  // Filas: Cancel Affinity de la unidad azul. Columnas: Triangle Adept 0/1/2/3 del rival.
  it.each([
    [0, [-20, -30, -35, -40]],
    [1, [-20, -20, -20, -20]],
    [2, [-20, -20, -20, -20]],
    [3, [-20, -10, -5, 0]],
  ] as const)('azul con CA %i contra verde (desventaja)', (blueCa, expected) => {
    expect([0, 1, 2, 3].map((t) => blueModifier('green', blueCa, t as 0 | 1 | 2 | 3))).toEqual(expected);
  });

  it.each([
    [0, [20, 30, 35, 40]],
    [1, [20, 20, 20, 20]],
    [2, [20, 30, 35, 40]],
    [3, [20, 30, 35, 40]],
  ] as const)('azul con CA %i contra rojo (ventaja)', (blueCa, expected) => {
    expect([0, 1, 2, 3].map((t) => blueModifier('red', blueCa, t as 0 | 1 | 2 | 3))).toEqual(expected);
  });

  it('Cancel Affinity anula también la afinidad propia', () => {
    const both: TriangleSkills = { affinity: 20, cancelAffinity: 1 };
    expect(triangleEffect('red', 'green', both)).toEqual({ direction: 1, percent: 20 });
  });

  it('supuesto: el modificador es el mismo visto desde el rival (TODO verificar)', () => {
    // Azura (verde, TA 3) atacando a la unidad azul con CA 3: 0 % según el modelo.
    expect(triangleEffect('green', 'blue', ta(3), ca(3))).toEqual({ direction: 1, percent: 0 });
  });
});

describe('efectividad y stat de defensa', () => {
  it('efectiva por tipo de movimiento o por familia de arma', () => {
    expect(isEffectiveAgainst(['flying'], 'flying', 'blue-lance')).toBe(true);
    expect(isEffectiveAgainst(['breath'], 'infantry', 'red-breath')).toBe(true);
    expect(isEffectiveAgainst(['flying'], 'cavalry', 'blue-lance')).toBe(false);
    expect(isEffectiveAgainst(undefined, 'flying', 'blue-lance')).toBe(false);
  });

  it('físico → Def; mágico → Res', () => {
    expect(mitigatingStat('red-sword')).toBe('def');
    expect(mitigatingStat('colorless-bow')).toBe('def');
    expect(mitigatingStat('blue-tome')).toBe('res');
    expect(mitigatingStat('green-breath')).toBe('res');
    expect(mitigatingStat('colorless-staff')).toBe('res');
  });
});
