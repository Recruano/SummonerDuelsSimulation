/** Une el escenario con la pantalla: la opción de velocidad, los avisos de que cambió y el tamaño de los canvas. */
import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import type { StatusData } from '../../../engine';
import { BOARD_WIDTH } from '../size';
import { readStorage, writeStorage } from '../../storage';
import { table } from '../../i18n';
import { Director } from './director';
import { Stage } from './stage';

export const ANIMATIONS = ['normal', 'fast', 'off'] as const;
export type Animations = (typeof ANIMATIONS)[number];
export const ANIMATIONS_NAME = table<Animations>({ normal: 'Normal', fast: 'Fast', off: 'Off' }, { normal: 'Normales', fast: 'Rápidas', off: 'Quitadas' });
const SPEED: Readonly<Record<Animations, number>> = { normal: 1, fast: 2, off: 1 };
const KEY = 'feh-pvp-sim:animaciones';

/** Lo que se eligió; de inicio, normales, salvo que el sistema pida menos movimiento. */
export function readAnimations(saved: string | null, calm: boolean): Animations {
  const chosen = ANIMATIONS.find((a) => JSON.stringify(a) === saved);
  return chosen ?? (calm ? 'off' : 'normal');
}

export function useAnimations(): readonly [Animations, (next: Animations) => void] {
  const [chosen, choose] = useState(() => readAnimations(readStorage(KEY), matchMedia('(prefers-reduced-motion: reduce)').matches));
  return [
    chosen,
    (next) => {
      writeStorage(KEY, next);
      choose(next);
    },
  ];
}

/** El escenario de esta partida, y si ahora mismo está enseñando una jugada. */
export function useDirector(status: (id: string) => StatusData | undefined, animations: Animations): readonly [Director, boolean] {
  const director = useMemo(() => new Director(new Stage(), status), []);
  const { stage } = director;
  const [playing, setPlaying] = useState(false);
  stage.speed = SPEED[animations];
  useLayoutEffect(() => {
    const stop = stage.listen(() => setPlaying(stage.view !== null));
    return () => {
      stop();
      stage.begin();
      stage.sleep();
    };
  }, [stage]);
  useLayoutEffect(() => {
    if (animations === 'off') stage.finish();
  }, [animations]);
  return [director, playing];
}

/** Se vuelve a dibujar cada vez que cambia lo que enseña el escenario. */
export function useStage(stage: Stage): void {
  const [, bump] = useState(0);
  useLayoutEffect(() => stage.listen(() => bump((n) => n + 1)), [stage]);
}

/** Los canvas miden lo mismo que lo que cubren, con los puntos de la pantalla. */
export function useCanvasSize(stage: Stage, wrapper: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const all = wrapper.current!;
    const fit = () => {
      const board = stage.board?.getBoundingClientRect();
      if (!board || board.width === 0) return;
      const box = all.getBoundingClientRect();
      const dots = Math.min(2.5, devicePixelRatio || 1);
      stage.top = ((board.top - box.top) * BOARD_WIDTH) / board.width;
      for (const [canvas, height] of [[stage.canvas.under, board.height], [stage.canvas.over, box.height]] as const) {
        if (!canvas) continue;
        canvas.width = Math.round(board.width * dots);
        canvas.height = Math.round(height * dots);
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(all);
    return () => observer.disconnect();
  }, [stage]);
}
