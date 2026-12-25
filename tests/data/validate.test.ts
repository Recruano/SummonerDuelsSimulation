import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { validateSkills, validateUnits } from '../../src/data/validate';

// Stats de Alfonse: Prince of Askr tomados de la base de datos de la wiki
// (tabla UnitStats, CC BY-NC-SA), solo como ejemplo de formato.
const alfonse = {
  id: 'alfonse-prince-of-askr',
  name: 'Alfonse',
  title: 'Prince of Askr',
  wikiPage: 'Alfonse: Prince of Askr',
  weaponType: 'red-sword',
  moveType: 'infantry',
  baseStats: { hp: 19, atk: 9, spd: 6, def: 8, res: 5 },
  growthRates: { hp: 55, atk: 60, spd: 45, def: 55, res: 40 },
  releaseDate: '2017-02-02',
  hasResplendent: false,
  origins: ['heroes'],
};

// Valores ilustrativos de formato; los reales salen de la wiki.
const weapon = {
  id: 'example-sword',
  name: 'Example Sword',
  wikiPage: 'Example Sword',
  slot: 'weapon',
  exclusive: false,
  canUseWeapon: ['red-sword'],
  might: 10,
  range: 1,
  statModifiers: { atk: 10, spd: -5 },
  effectiveAgainst: ['flying'],
  effects: [],
};

const special = {
  id: 'example-special',
  name: 'Example Special',
  wikiPage: 'Example Special',
  slot: 'special',
  exclusive: false,
  cooldown: 3,
  special: { trigger: 'offensive', damage: { from: 'foe-mitigation', percent: 50 } },
  effects: [],
};

describe('validación de unidades', () => {
  it('acepta una unidad correcta', () => {
    const r = validateUnits([alfonse]);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.value).toHaveLength(1);
  });

  it('rechaza algo que no es una lista', () => {
    expect(validateUnits({}).ok).toBe(false);
  });

  it.each([
    ['tipo de arma inexistente', { weaponType: 'red-lance' }, '[0].weaponType'],
    ['movimiento no válido', { moveType: 'swimming' }, '[0].moveType'],
    ['id que no es kebab-case', { id: 'Alfonse Prince' }, '[0].id'],
    ['stat con decimales', { baseStats: { ...alfonse.baseStats, atk: 9.5 } }, '[0].baseStats.atk'],
    ['HP en 0', { baseStats: { ...alfonse.baseStats, hp: 0 } }, '[0].baseStats.hp'],
    ['falta un stat', { growthRates: { hp: 55, atk: 60, spd: 45, def: 55 } }, '[0].growthRates.res'],
    ['fecha de salida con otro formato', { releaseDate: 'February 2, 2017' }, '[0].releaseDate'],
    ['fecha de salida imposible', { releaseDate: '2017-02-30' }, '[0].releaseDate'],
    ['Resplendent que no es booleano', { hasResplendent: 'sí' }, '[0].hasResplendent'],
    ['clase de Duo que no existe', { duo: 'triple' }, '[0].duo'],
    ['falta la lista de juegos', { origins: undefined }, '[0].origins'],
    ['juego mal escrito', { origins: ['Three Houses'] }, '[0].origins'],
    ['elemento de legendario que no existe', { legendary: { element: 'light', boosts: { hp: 3 } } }, '[0].legendary.element'],
    ['legendario sin sus bonus', { legendary: { element: 'fire' } }, '[0].legendary.boosts'],
    ['elemento de mítico que no existe', { mythic: 'fire' }, '[0].mythic'],
    ['campo desconocido (errata)', { titel: 'x' }, '[0].titel'],
  ])('rechaza: %s', (_desc, patch, errorPath) => {
    const r = validateUnits([{ ...alfonse, ...patch }]);
    expect(r.ok).toBe(false);
    expect(r.value).toEqual([]);
    expect(r.errors.some((e) => e.startsWith(errorPath))).toBe(true);
  });

  it('rechaza ids repetidos', () => {
    const r = validateUnits([alfonse, { ...alfonse, wikiPage: 'Otra página' }]);
    expect(r.errors.some((e) => e.includes('id repetido'))).toBe(true);
  });
});

describe('validación de skills', () => {
  it('acepta un arma y un Special correctos', () => {
    const r = validateSkills([weapon, special]);
    expect(r.errors).toEqual([]);
    expect(r.value).toHaveLength(2);
  });

  it.each([
    ['arma sin alcance', [{ ...weapon, range: undefined }], '[0].range'],
    ['alcance 3', [{ ...weapon, range: 3 }], '[0].range'],
    ['arma sin tipos de arma permitidos', [{ ...weapon, canUseWeapon: undefined }], '[0].canUseWeapon'],
    ['arma sin statModifiers', [{ ...weapon, statModifiers: undefined }], '[0].statModifiers'],
    ['statModifiers de arma sin el poder', [{ ...weapon, statModifiers: { spd: -5 } }], '[0].statModifiers.atk'],
    ['efectividad desconocida', [{ ...weapon, effectiveAgainst: ['dragons'] }], '[0].effectiveAgainst[0]'],
    ['Special con poder (campo de arma)', [{ ...special, might: 5 }], '[0].might'],
    ['Special con cooldown 0', [{ ...special, cooldown: 0 }], '[0].cooldown'],
    ['arma marcada como Sacred Seal', [{ ...weapon, sacredSeal: true }], '[0].sacredSeal'],
    ['Special marcado como Sacred Seal', [{ ...special, sacredSeal: true }], '[0].sacredSeal'],
    ['efectos que no son lista', [{ ...special, effects: {} }], '[0].effects'],
    ['ranura desconocida', [{ ...special, slot: 'w' }], '[0].slot'],
    ['Special sin efecto', [{ ...special, special: undefined }], '[0].special'],
    ['Special con activación desconocida', [{ ...special, special: { trigger: 'later' } }], '[0].special.trigger'],
    ['Special ofensivo vacío', [{ ...special, special: { trigger: 'offensive' } }], '[0].special'],
    [
      'fórmula de daño desconocida',
      [{ ...special, special: { trigger: 'offensive', damage: { from: 'luck', percent: 50 } } }],
      '[0].special.damage.from',
    ],
    [
      'stat de fórmula no válido',
      [{ ...special, special: { trigger: 'offensive', damage: { from: 'unit-stat', stat: 'hp', percent: 50 } } }],
      '[0].special.damage.stat',
    ],
    [
      'Special defensivo a distancia 3',
      [{ ...special, special: { trigger: 'defensive', reducePercent: 50, distance: 3 } }],
      '[0].special.distance',
    ],
  ])('rechaza: %s', (_desc, input, errorPath) => {
    const r = validateSkills(input);
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.startsWith(errorPath))).toBe(true);
  });

  it('acepta bloques de efectos bien formados', () => {
    const effects = [
      {
        when: 'during-combat',
        if: {
          type: 'all',
          of: [
            { type: 'unit-initiates' },
            { type: 'unit-hp', op: '>=', percent: 50 },
            { type: 'not', condition: { type: 'foe-weapon', families: ['sword'], damage: 'physical' } },
            { type: 'any', of: [{ type: 'stat-compare', stat: 'atk', op: '>', foeStat: 'def', plus: 5 }] },
          ],
        },
        then: [
          { type: 'stat-boost', stats: { atk: 6, spd: 6 } },
          { type: 'special-charge', target: 'foe', amount: -1, on: 'all-attacks' },
          { type: 'prevent-follow-up', target: 'foe' },
        ],
      },
      { when: 'after-combat', then: [{ type: 'damage', target: 'unit', amount: 6 }] },
    ];
    const r = validateSkills([{ ...special, effects }]);
    expect(r.errors).toEqual([]);
  });

  it.each([
    ['momento desconocido', [{ when: 'start-of-turn', then: [{ type: 'vantage' }] }], '[0].effects[0].when'],
    ['bloque sin efectos', [{ when: 'during-combat', then: [] }], '[0].effects[0].then'],
    [
      'efecto de combate en un bloque de después del combate',
      [{ when: 'after-combat', then: [{ type: 'vantage' }] }],
      '[0].effects[0].then[0].type',
    ],
    [
      'efecto de después del combate en un bloque de combate',
      [{ when: 'during-combat', then: [{ type: 'damage', target: 'foe', amount: 10 }] }],
      '[0].effects[0].then[0].type',
    ],
    [
      'condición desconocida',
      [{ when: 'during-combat', if: { type: 'full-moon' }, then: [{ type: 'vantage' }] }],
      '[0].effects[0].if.type',
    ],
    [
      'porcentaje de HP fuera de rango',
      [{ when: 'during-combat', if: { type: 'unit-hp', op: '>=', percent: 150 }, then: [{ type: 'vantage' }] }],
      '[0].effects[0].if.percent',
    ],
    [
      'carga de Special de +2',
      [{ when: 'during-combat', then: [{ type: 'special-charge', target: 'unit', amount: 2, on: 'unit-attacks' }] }],
      '[0].effects[0].then[0].amount',
    ],
    [
      'bonus de HP en combate',
      [{ when: 'during-combat', then: [{ type: 'stat-boost', stats: { hp: 5 } }] }],
      '[0].effects[0].then[0].stats.hp',
    ],
    [
      'impedir contraataque sin decir a quién',
      [{ when: 'during-combat', then: [{ type: 'prevent-counter' }] }],
      '[0].effects[0].then[0].target',
    ],
    [
      'comparación de HP con un operador desconocido',
      [{ when: 'during-combat', if: { type: 'hp-compare', op: '>>' }, then: [{ type: 'vantage' }] }],
      '[0].effects[0].if.op',
    ],
  ])('rechaza efectos: %s', (_desc, effects, errorPath) => {
    const r = validateSkills([{ ...special, effects }]);
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.startsWith(errorPath))).toBe(true);
  });

  it('acepta cada tipo de Special', () => {
    const effects = [
      { trigger: 'offensive', damage: { from: 'base-damage', percent: 50 } },
      { trigger: 'offensive', damage: { from: 'unit-stat', stat: 'def', percent: 50 } },
      { trigger: 'offensive', damage: { from: 'missing-hp', percent: 50 } },
      { trigger: 'offensive', healPercent: 50 },
      { trigger: 'offensive', damage: { from: 'foe-mitigation', percent: 50 }, healPercent: 50 },
      { trigger: 'defensive', reducePercent: 30, distance: 2 },
      { trigger: 'miracle' },
      { trigger: 'before-combat', multiplierPercent: 150, area: ['.x.', 'xtx', '.x.'] },
    ];
    const r = validateSkills(effects.map((e, i) => ({ ...special, id: `special-${i}`, special: e })));
    expect(r.errors).toEqual([]);
  });

  it('rechaza una skill en el archivo de otra ranura', () => {
    const r = validateSkills([special], ['weapon']);
    expect(r.errors.some((e) => e.startsWith('[0].slot'))).toBe(true);
  });
});

describe('archivos de data/', () => {
  it('todos los JSON son válidos y los ids de skills no se repiten entre archivos', () => {
    expect(() => loadGameData()).not.toThrow();
  });
});
