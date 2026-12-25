/** Un escenario sin pantalla para probar las animaciones del duelo: el reloj lo mueve la prueba. */
import { expect } from 'vitest';
import type { Match, MatchState, StatusData } from '../../src/engine';
import { Director } from '../../src/ui/map/anim/director';
import { Stage, type View } from '../../src/ui/map/anim/stage';
import type { MatchEntry } from '../../src/ui/map/matchModel';

/** Deja que sigan las animaciones que esperaban a que acabara otra. */
export const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

/** Un director sin pantalla: el reloj lo mueve la prueba, y guarda lo último que enseñó. */
export function rig(status: (id: string) => StatusData | undefined) {
  const stage = new Stage();
  const director = new Director(stage, status);
  let shown: View | null = null;
  const finish = stage.finish.bind(stage);
  stage.finish = () => {
    shown = stage.view ?? shown;
    finish();
  };
  /** Enseña un paso entero y dice cuánto duró. */
  const play = async (match: Match, before: MatchState, entry: MatchEntry) => {
    let done = false;
    let ms = 0;
    const work = director.start(match, before, entry).finally(() => (done = true));
    await settle();
    for (; !done && ms < 60_000; ms += 40) {
      stage.tick(40);
      await settle();
    }
    expect(done, 'la animación no termina').toBe(true);
    await work;
    return { view: shown!, ms };
  };
  return { stage, director, play };
}

/** Lo que se ve en una vista y en un estado, para compararlos. */
export const ofView = (view: View) => ({
  units: Object.fromEntries(Object.entries(view.units).map(([id, u]) => [id, [u.square, u.hp, u.acted]])),
  score: { blue: [view.score.blue.ko, view.score.blue.area], red: [view.score.red.ko, view.score.red.area] },
  veins: Object.entries(view.veins).map(([s, v]) => `${s} ${v!.status} ${v!.side}`).sort(),
  turn: view.turn,
});
export const ofState = ({ units, sides, open, turn, veins }: MatchState) => {
  return {
    units: Object.fromEntries(Object.entries(units).filter(([, u]) => u.square !== null).map(([id, u]) => [id, [u.square, u.hp, u.acted && open?.unit !== id]])),
    score: { blue: [sides.blue.ko, sides.blue.capture], red: [sides.red.ko, sides.red.capture] },
    veins: Object.entries(veins).map(([s, v]) => `${s} ${v!.status} ${v!.side}`).sort(),
    turn,
  };
};
