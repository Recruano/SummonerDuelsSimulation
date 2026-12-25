/**
 * Orden de los ataques. Los casos con fuente vienen de la wiki (CC BY-NC-SA),
 * consultada el 2026-12-18: páginas "Combat", "Counterattack", "Follow-up",
 * "Skill interaction" y plantillas "InteractionPriority" y
 * "Follow-up before counter".
 */
import { describe, expect, it } from 'vitest';
import {
  attackOrder,
  canCounterattack,
  makesFollowUp,
  planAttacks,
  type AttackOrderInput,
  type Strike,
} from '../../src/engine/combat/order';

/** Orden compacto: A = atacante, D = defensor; "+" marca un golpe del doble. */
function notation(strikes: readonly Strike[]): string {
  return strikes.map((s) => (s.side === 'attacker' ? 'A' : 'D') + (s.followUp ? '+' : '')).join(' ');
}

function order(input: {
  attacker?: Partial<AttackOrderInput['attacker']>;
  defender?: Partial<AttackOrderInput['defender']>;
}): string {
  return notation(
    attackOrder({
      attacker: { followUp: false, ...input.attacker },
      defender: { counterattacks: true, followUp: false, ...input.defender },
    }),
  );
}

describe('contraataque', () => {
  it('contraataca si su alcance es el de la distancia del combate', () => {
    expect(canCounterattack({ attackerRange: 1, defenderRange: 1 })).toBe(true);
    expect(canCounterattack({ attackerRange: 2, defenderRange: 2 })).toBe(true);
    expect(canCounterattack({ attackerRange: 2, defenderRange: 1 })).toBe(false);
    expect(canCounterattack({ attackerRange: 1, defenderRange: 2 })).toBe(false);
  });

  it('los bastones (alcance 2) contraatacan a distancia como cualquier arma', () => {
    expect(canCounterattack({ attackerRange: 2, defenderRange: 2 })).toBe(true);
  });

  it('Distant Counter / Close Counter permiten contraatacar a cualquier distancia', () => {
    expect(canCounterattack({ attackerRange: 2, defenderRange: 1, counterAnyRange: true })).toBe(true);
    expect(canCounterattack({ attackerRange: 1, defenderRange: 2, counterAnyRange: true })).toBe(true);
  });

  it('un efecto que impide contraatacar gana a todo lo demás', () => {
    expect(canCounterattack({ attackerRange: 1, defenderRange: 1, counterPrevented: true })).toBe(false);
    expect(
      canCounterattack({ attackerRange: 2, defenderRange: 1, counterAnyRange: true, counterPrevented: true }),
    ).toBe(false);
  });

  it('sin arma no se contraataca', () => {
    expect(canCounterattack({ attackerRange: 1, defenderRange: null, counterAnyRange: true })).toBe(false);
  });
});

describe('ataque doble (follow-up)', () => {
  it('regla por defecto: Spd ≥ Spd del rival + 5', () => {
    expect(makesFollowUp({ spd: 35, foeSpd: 30 })).toBe(true);
    expect(makesFollowUp({ spd: 34, foeSpd: 30 })).toBe(false);
    expect(makesFollowUp({ spd: 30, foeSpd: 35 })).toBe(false);
  });

  it('un efecto que garantiza el doble gana a la Spd', () => {
    expect(makesFollowUp({ spd: 20, foeSpd: 40, guaranteed: 1 })).toBe(true);
  });

  it('un efecto que impide el doble gana a la Spd', () => {
    expect(makesFollowUp({ spd: 40, foeSpd: 20, prevented: 1 })).toBe(false);
  });

  it('wiki: Swordbreaker contra Swordbreaker se anulan y decide la Spd', () => {
    // A cada espada: +1 por su Swordbreaker y −1 por el del rival.
    expect(makesFollowUp({ spd: 35, foeSpd: 30, guaranteed: 1, prevented: 1 })).toBe(true);
    expect(makesFollowUp({ spd: 30, foeSpd: 35, guaranteed: 1, prevented: 1 })).toBe(false);
  });

  it('wiki: cada efecto anula solo a uno del signo contrario (1 sí y 2 no → no)', () => {
    expect(makesFollowUp({ spd: 50, foeSpd: 20, guaranteed: 1, prevented: 2 })).toBe(false);
    expect(makesFollowUp({ spd: 20, foeSpd: 50, guaranteed: 2, prevented: 1 })).toBe(true);
  });

  it('las skills pueden cambiar la diferencia de Spd necesaria', () => {
    expect(makesFollowUp({ spd: 33, foeSpd: 30, spdDifference: 3 })).toBe(true);
    expect(makesFollowUp({ spd: 34, foeSpd: 30, spdDifference: 7 })).toBe(false);
  });
});

describe('orden por defecto (página "Combat")', () => {
  it('atacante, contraataque, doble del atacante, doble del defensor', () => {
    expect(order({})).toBe('A D');
    expect(order({ attacker: { followUp: true } })).toBe('A D A+');
    expect(order({ defender: { followUp: true } })).toBe('A D D+');
    expect(order({ attacker: { followUp: true }, defender: { followUp: true } })).toBe('A D A+ D+');
  });

  it('si el defensor no contraataca, no da ningún golpe (tampoco el doble)', () => {
    expect(order({ attacker: { followUp: true }, defender: { counterattacks: false, followUp: true } })).toBe('A A+');
  });
});

describe('"ataca dos veces" (tabla de "Skill interaction")', () => {
  it('inicia sin doble: Unidad → Unidad → Rival', () => {
    const strikes = attackOrder({
      attacker: { followUp: false, attacksTwice: true },
      defender: { counterattacks: true, followUp: false },
    });
    expect(notation(strikes)).toBe('A A D');
    expect(strikes.map((s) => s.hit)).toEqual([1, 2, 1]);
  });

  it('el rival inicia: Rival → Unidad → Unidad', () => {
    expect(order({ defender: { attacksTwice: true } })).toBe('A D D');
  });

  it('inicia con doble garantizado: Unidad → Unidad → Rival → Unidad → Unidad', () => {
    expect(order({ attacker: { followUp: true, attacksTwice: true } })).toBe('A A D A+ A+');
  });

  it('el rival inicia y la unidad dobla: Rival → Unidad ×4', () => {
    expect(order({ defender: { followUp: true, attacksTwice: true } })).toBe('A D D D+ D+');
  });

  it('la unidad inicia pero el rival tiene Vantage: Rival → Unidad ×4', () => {
    expect(order({ attacker: { followUp: true, attacksTwice: true }, defender: { vantage: true } })).toBe(
      'D A A A+ A+',
    );
  });

  it('con Vantage y "ataca dos veces", el defensor da sus dos golpes primero', () => {
    expect(order({ defender: { vantage: true, attacksTwice: true } })).toBe('D D A');
  });
});

describe('Vantage y Desperation (plantilla "InteractionPriority")', () => {
  // En todos los casos de la tabla las dos unidades hacen doble.
  const both = { attacker: { followUp: true }, defender: { followUp: true } } as const;

  it('Desperation: Unidad 1 > Unidad 1 > Unidad 2 > Unidad 2', () => {
    expect(order({ ...both, attacker: { ...both.attacker, followUpImmediately: true } })).toBe('A A+ D D+');
  });

  it('Desperation contra Vantage: Unidad 2 > Unidad 1 > Unidad 1 > Unidad 2', () => {
    expect(
      order({
        attacker: { ...both.attacker, followUpImmediately: true },
        defender: { ...both.defender, vantage: true },
      }),
    ).toBe('D A A+ D+');
  });

  it('Vantage: Unidad 2 > Unidad 1 > Unidad 2 > Unidad 1', () => {
    expect(order({ ...both, defender: { ...both.defender, vantage: true } })).toBe('D A D+ A+');
  });

  it("Desperation contra Holy War's End: Unidad 1 > Unidad 1 > Unidad 2 > Unidad 2", () => {
    expect(
      order({
        attacker: { ...both.attacker, followUpImmediately: true },
        defender: { ...both.defender, followUpImmediately: true },
      }),
    ).toBe('A A+ D D+');
  });

  it("Holy War's End: Unidad 1 > Unidad 2 > Unidad 2 > Unidad 1", () => {
    expect(order({ ...both, defender: { ...both.defender, followUpImmediately: true } })).toBe('A D D+ A+');
  });
});

describe('otros casos de Vantage y Desperation', () => {
  it('plantilla "Follow-up before counter": con Vantage y doble inmediato, el defensor da sus dos ataques antes', () => {
    expect(
      order({ attacker: { followUp: true }, defender: { followUp: true, vantage: true, followUpImmediately: true } }),
    ).toBe('D D+ A A+');
  });

  it('Desperation sin doble no cambia nada', () => {
    expect(order({ attacker: { followUpImmediately: true } })).toBe('A D');
  });

  it('Desperation con doble garantizado también es inmediato ("Skill interaction")', () => {
    expect(order({ attacker: { followUp: true, followUpImmediately: true } })).toBe('A A+ D');
  });

  it('Vantage sin poder contraatacar no hace nada', () => {
    expect(order({ defender: { counterattacks: false, vantage: true } })).toBe('A');
  });

  it('supuesto: Vantage + doble inmediato del defensor contra Desperation (TODO verificar)', () => {
    expect(
      order({
        attacker: { followUp: true, followUpImmediately: true },
        defender: { followUp: true, vantage: true, followUpImmediately: true },
      }),
    ).toBe('D D+ A A+');
  });
});

describe('planAttacks: todo junto', () => {
  it('un tomo ataca a una espada: no hay contraataque', () => {
    const plan = planAttacks({ attacker: { spd: 36, range: 2 }, defender: { spd: 30, range: 1 } });
    expect(plan.defenderCounterattacks).toBe(false);
    expect(plan.attackerFollowUp).toBe(true);
    expect(plan.defenderFollowUp).toBe(false);
    expect(notation(plan.strikes)).toBe('A A+');
  });

  it('el defensor más rápido dobla al contraatacar', () => {
    const plan = planAttacks({ attacker: { spd: 25, range: 1 }, defender: { spd: 30, range: 1 } });
    expect(plan.defenderFollowUp).toBe(true);
    expect(notation(plan.strikes)).toBe('A D D+');
  });

  it('si el defensor no contraataca, tampoco cuenta su doble', () => {
    const plan = planAttacks({ attacker: { spd: 20, range: 1 }, defender: { spd: 40, range: 1, counterPrevented: true } });
    expect(plan.defenderFollowUp).toBe(false);
    expect(notation(plan.strikes)).toBe('A');
  });

  it('Brave + Desperation + doble garantizado, contra Vantage con Distant Counter', () => {
    const plan = planAttacks({
      attacker: { spd: 30, range: 1, attacksTwice: true, desperation: true, followUpModifiers: { guaranteed: 1 } },
      defender: { spd: 30, range: 2, counterAnyRange: true, vantage: true },
    });
    expect(notation(plan.strikes)).toBe('D A A A+ A+');
  });
});
