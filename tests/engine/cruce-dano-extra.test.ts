/**
 * Daño extra y reducciones: combates cruzados a mano con el simulador de
 * fans arcticsilverfox.com/feh_sim, como segunda comprobación, el
 * 2026-12-19. Allí: 5★ nivel 40, +0, neutral, sin flores ni
 * apoyo, modo "Normal" (sin el +7 de rango 1) y empezando en el turno 2 para
 * que no actúen efectos del turno 1. Los 10 dieron los mismos HP finales.
 * Aquí solo se guarda el resultado (los HP); las unidades y skills salen de
 * data/. Los resultados reales del juego (tests/golden) mandan.
 */
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { runBattle } from '../../src/engine/battle';
import type { StatusData, WeaponSkillData } from '../../src/engine/types';
import { fighter, unit } from './fixtures';

const { statusesById } = loadGameData();
const status = (id: string) => statusesById.get(id) as StatusData;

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

const IKE = unit('ike-brave-mercenary');
const ALFONSE = unit('alfonse-prince-of-askr');
const NOWI = unit('nowi-eternal-youth');
const OPHELIA = unit('ophelia-dramatic-heroine');

type Fighter = ReturnType<typeof fighter>;

/** HP finales [unidad que se prueba, rival]; `initiates` = la unidad que se prueba inicia. */
function finalHp(tested: Fighter, foe: Fighter, initiates: boolean): [number, number] {
  const r = initiates ? runBattle(tested, foe, { turn: 2 }) : runBattle(foe, tested, { turn: 2 });
  return initiates ? [r.attacker.hpFinal, r.defender.hpFinal] : [r.defender.hpFinal, r.attacker.hpFinal];
}

const ike = (extra: Partial<Fighter> = {}, skills: string[] = []) => ({ ...fighter(IKE, ['urvan', ...skills]), ...extra });
const braveAlfonse = (extra: Partial<Fighter> = {}) => ({ ...fighter(ALFONSE, ['brave-sword-plus']), ...extra });
const silverAlfonse = fighter(ALFONSE, ['silver-sword-plus']);

describe('cruce con arcticsilverfox: daño extra y reducciones', () => {
  it.each([
    // Brave Sword+: 16 y luego 16 × 0,2 × 0,2 = 0,64 → 1 (Urvan y Deflect se multiplican).
    ['Urvan + Deflect Melee 3 contra dos golpes seguidos', ike({}, ['deflect-melee-3']), braveAlfonse(), false, [26, 23]],
    // Spd del rival 32 − 4 = 28; Ike 28 (+7 al comparar) → 35 − 28 = 7 × 5 = 35 %.
    ['Close Call 4 (activa solo por el +7 de comparación)', ike({}, ['close-call-4']), braveAlfonse({ bonuses: { spd: 12 } }), false, [29, 29]],
    ['Close Call 4', ike({}, ['close-call-4']), braveAlfonse({ bonuses: { spd: 5 } }), false, [33, 15]],
    // Atk 49 + 6 = 55 contra Res 22: + ⌊25 % de 33⌋ = 8 → 44 + 8 = 52.
    [
      "Death Blow 3 + Dragon's Wrath 4 (con el Atk del combate)",
      fighter(NOWI, [FLAMETONGUE, 'death-blow-3', 'dragons-wrath-4']),
      silverAlfonse,
      true,
      [45, 0],
    ],
    // Res 27 contra 23: 16 % → 24 × 0,84 = 20,16 → 21 por golpe.
    ['Dragon Wall 3', fighter(NOWI, [FLAMETONGUE, 'dragon-wall-3']), fighter(OPHELIA, ['missiletainn-tome']), false, [3, 38]],
    ['Exposure', ike({ statuses: [status('exposure')] }), silverAlfonse, false, [8, 33]],
    ['Dodge', ike({ statuses: [status('dodge')] }), silverAlfonse, false, [21, 33]],
    ['Hexblade', ike({ statuses: [status('hexblade')] }), silverAlfonse, true, [18, 23]],
    ['Share Spoils anula Urvan', ike({ statuses: [status('share-spoils')] }), braveAlfonse(), false, [1, 37]],
    [
      'Deep Star en el primer combate',
      ike({ statuses: [status('deep-star')], situation: { firstCombatThisTurn: true } }),
      braveAlfonse(),
      false,
      [38, 23],
    ],
  ] as const)('%s', (_name, tested, foe, initiates, expected) => {
    expect(finalHp(tested, foe, initiates)).toEqual(expected);
  });
});
