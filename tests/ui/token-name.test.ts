/** El nombre escrito en la ficha del mapa. */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { fitName, tokenNames } from '../../src/ui/map/tokenName';

const token = (key: string, name: string) => ({ key, side: key.split('-')[0]!, unit: { name } });

describe('tamaño del nombre', () => {
  it('los cortos van todos igual de grandes y los largos, más pequeños', () => {
    expect(fitName('Ike', 51)).toEqual(fitName('Marth', 51));
    expect(fitName('Marianne', 51).size).toBeLessThan(fitName('Marth', 51).size);
  });
  it('solo se estrechan los que no caben ni con la letra más pequeña', () => {
    const names = [...new Set([...loadGameData().unitsById.values()].map((u) => u.name))];
    const squeezed = names.filter((name) => fitName(name, 51).squeeze);
    expect(squeezed).toContain('Flame Emperor');
    expect(squeezed).not.toContain('Marianne');
    expect(squeezed.length / names.length).toBeLessThan(0.08);
  });
});

describe('dos versiones del mismo héroe', () => {
  it('llevan un número si van en el mismo equipo, siempre el mismo', () => {
    const team = [token('blue-0', 'Marth'), token('blue-1', 'Ike'), token('blue-3', 'Marth')];
    const names = tokenNames(team);
    expect(['blue-0', 'blue-1', 'blue-3'].map((k) => names.get(k))).toEqual(['Marth 1', 'Ike', 'Marth 2']);
    // El orden en que se dibujan no las cambia de número.
    expect(tokenNames([...team].reverse())).toEqual(new Map([...names].reverse()));
  });
  it('en equipos distintos no hace falta', () => {
    expect([...tokenNames([token('blue-0', 'Marth'), token('red-0', 'Marth')]).values()]).toEqual(['Marth', 'Marth']);
  });
});
