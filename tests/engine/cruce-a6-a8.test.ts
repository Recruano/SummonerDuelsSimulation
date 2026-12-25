/**
 * Dobles, Special y curación modernos: combates cruzados a mano con el
 * simulador de fans arcticsilverfox.com/feh_sim, como segunda
 * comprobación, el 2026-12-19. Allí: 5★ nivel 40, +0, neutral, sin flores ni
 * apoyo, modo "Normal" (sin el +7 de rango 1) y empezando en el turno 2.
 * Solo skills anteriores a mayo de 2025 que existen allí: Potent 4,
 * Spd/Res Tempo 4, Close Call 4, Assassin's Strike, Fatal Smoke 4, Sol,
 * Hardy Bearing 3, Vantage 3 y Ruptured Sky. Aquí solo se guarda el
 * resultado (los HP); las unidades y skills salen de data/. Los resultados
 * reales del juego (tests/golden) mandan.
 *
 * 18 combates: 17 iguales y 1 distinto (el redondeo del % rebajado, abajo):
 * en ese, el juego da la razón al motor (confirmado jugando).
 */
import { describe, expect, it } from 'vitest';
import { runBattle } from '../../src/engine/battle';
import type { WeaponSkillData } from '../../src/engine/types';
import { fighter, unit } from './fixtures';

/** Flametongue+ (poder 15, sin efectos; catálogo de data/catalog). Aún no está en data/skills. */
const FLAMETONGUE: WeaponSkillData = {
  id: 'flametongue-plus',
  name: 'Flametongue+',
  wikiPage: 'Flametongue+',
  slot: 'weapon',
  exclusive: false,
  canUseWeapon: ['red-breath', 'blue-breath', 'green-breath', 'colorless-breath'],
  might: 15,
  range: 1,
  statModifiers: { atk: 15 },
  effects: [],
};

const ALFONSE = unit('alfonse-prince-of-askr');
const IKE = unit('ike-brave-mercenary');
const NOWI = unit('nowi-eternal-youth');

type Fighter = ReturnType<typeof fighter>;

/** HP finales [atacante, defensor] empezando en el turno 2. */
function finalHp(attacker: Fighter, defender: Fighter): [number, number] {
  const r = runBattle(attacker, defender, { turn: 2 });
  return [r.attacker.hpFinal, r.defender.hpFinal];
}

const alfonse = (skills: string[], extra: Partial<Fighter> = {}) => fighter(ALFONSE, ['silver-sword-plus', ...skills], extra);
const braveAlfonse = (skills: string[], extra: Partial<Fighter> = {}) => fighter(ALFONSE, ['brave-sword-plus', ...skills], extra);
const ikeCloseCall = () => fighter(IKE, ['urvan', 'close-call-4']);

describe('cruce con arcticsilverfox: dobles, Special y curación', () => {
  it.each([
    // 22 + 13 de contraataque + 80 % de 22 = 17 (no dobla: Spd 25 contra 21).
    ['Potent 4 sin doble (80 %)', alfonse(['potent-4']), alfonse([]), [30, 4]],
    // Brave: 15 + 15 + 40 % de 15 = 6.
    ['Potent 4 con Brave (40 %)', braveAlfonse(['potent-4']), alfonse([]), [30, 7]],
    ['Potent 4 del defensor', alfonse([]), alfonse(['potent-4']), [4, 30]],
    ['Potent 4 con doble (40 %)', alfonse(['potent-4'], { bonuses: { spd: 3 } }), alfonse([]), [30, 0]],
    // Close Call 4 al 50 %: Tempo lo deja en 25 %; Urvan (80 %) en 40 %.
    ['Spd/Res Tempo 4 contra Close Call 4 (Spd +5)', braveAlfonse(['spd-res-tempo-4'], { bonuses: { spd: 5 } }), ikeCloseCall(), [29, 23]],
    ['Close Call 4 sin Tempo (Spd +5)', braveAlfonse([], { bonuses: { spd: 5 } }), ikeCloseCall(), [15, 33]],
    ['Spd/Res Tempo 4 contra Close Call 4 (Spd +8)', braveAlfonse(['spd-res-tempo-4'], { bonuses: { spd: 8 } }), ikeCloseCall(), [29, 21]],
    ['Close Call 4 sin Tempo (Spd +8)', braveAlfonse([], { bonuses: { spd: 8 } }), ikeCloseCall(), [29, 33]],
    ['Spd/Res Tempo 4 contra Close Call 4 (Spd +12)', braveAlfonse(['spd-res-tempo-4'], { bonuses: { spd: 12 } }), ikeCloseCall(), [29, 19]],
    ['Close Call 4 sin Tempo (Spd +12)', braveAlfonse([], { bonuses: { spd: 12 } }), ikeCloseCall(), [29, 29]],
    // 7 al empezar el combate y Def −4: Ike 43 − 7 − 35 = 1.
    ["Assassin's Strike", alfonse(['assassins-strike']), fighter(IKE, ['urvan']), [33, 1]],
    // Sol listo: cura 9 (50 % de 18); con Fatal Smoke 4 (Deep Wounds), nada.
    ['Fatal Smoke 4 contra Sol', alfonse(['fatal-smoke-4']), alfonse(['sol'], { specialCount: 0 }), [25, 25]],
    ['Sol sin Fatal Smoke', alfonse([]), alfonse(['sol'], { specialCount: 0 }), [25, 34]],
    // Defensor a 13 HP: con Hardy Bearing no hay Vantage y cae antes de contraatacar.
    ['Hardy Bearing 3 contra Vantage 3', alfonse(['hardy-bearing-3']), alfonse(['vantage-3'], { hp: 13 }), [43, 0]],
    ['Vantage 3 sin Hardy Bearing', alfonse([]), alfonse(['vantage-3'], { hp: 13 }), [25, 0]],
    // 20 % del Atk del rival; 40 % contra dragones y bestias.
    ['Ruptured Sky contra un dragón', alfonse(['ruptured-sky'], { specialCount: 0 }), fighter(NOWI, [FLAMETONGUE]), [7, 16]],
    ['Ruptured Sky contra una espada', alfonse(['ruptured-sky'], { specialCount: 0 }), alfonse([]), [25, 15]],
  ] as const)('%s', (_name, attacker, defender, expected) => {
    expect(finalHp(attacker, defender)).toEqual(expected);
  });

  it('distinto: Close Call 4 al 35 % rebajado a la mitad (el juego redondea hacia arriba)', () => {
    // Daño base 17. El texto oficial de Spd/Res Tempo 4 da el ejemplo
    // "45 % → 23 %" (redondeo hacia arriba): 35 % → 18 % → ⌈17 × 0,82⌉ = 14.
    // arcticsilverfox usa 17,5 % (o 17 %): ⌈17 × 0,825⌉ = 15 → Ike 19 HP.
    // El juego siempre redondea el % hacia arriba, sin decimales
    // (confirmado jugando): el motor está bien.
    const r = finalHp(braveAlfonse(['spd-res-tempo-4'], { bonuses: { spd: 8, atk: 1 } }), ikeCloseCall());
    expect(r).toEqual([29, 20]);
  });
});
