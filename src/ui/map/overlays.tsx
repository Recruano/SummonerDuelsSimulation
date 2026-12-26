/** Lo que se puede enseñar encima del tablero, con partida o sin ella. */
import { useState } from 'preact/hooks';
import { pick, t, table, type Text } from '../i18n';

const OVERLAYS = ['capture', 'blueDanger', 'redDanger', 'starts', 'coordinates'] as const;
export type Overlay = (typeof OVERLAYS)[number];
const OVERLAY_NAME = table<Overlay>(
  { capture: 'Capture area', blueDanger: 'Blue team’s danger area', redDanger: 'Red team’s danger area', starts: 'Starting spaces', coordinates: 'Coordinates' },
  { capture: 'Zona de captura', blueDanger: 'Zona de peligro del equipo azul', redDanger: 'Zona de peligro del equipo rojo', starts: 'Casillas de salida', coordinates: 'Coordenadas' },
);

const LEGEND: readonly (readonly [name: Text, text: Text])[] = [
  [{ en: 'Plain and bridge', es: 'Llano y puente' }, { en: '1 movement for everyone', es: '1 de movimiento para todos' }],
  [{ en: 'Forest', es: 'Bosque' }, { en: 'infantry 2, the others 1; cavalry cannot enter', es: 'infantería 2, los demás 1; los jinetes no pueden entrar' }],
  [{ en: 'Trench (steps)', es: 'Trinchera (escalones)' }, { en: 'cavalry 3, the others 1', es: 'jinetes 3, los demás 1' }],
  [{ en: 'Water and mountain', es: 'Agua y montaña' }, { en: 'flying units only', es: 'solo voladores' }],
  [{ en: 'Wall', es: 'Muro' }, { en: 'no one; cracked (2) or half-ruined (1), it breaks after that many hits', es: 'nadie; agrietado (2) o medio derruido (1), se rompe con esos golpes' }],
];

export function useOverlays(): readonly [ReadonlySet<Overlay>, (overlay: Overlay) => void] {
  const [shown, setShown] = useState<ReadonlySet<Overlay>>(new Set<Overlay>(['capture']));
  const toggle = (overlay: Overlay) =>
    setShown((before) => {
      const next = new Set(before);
      if (!next.delete(overlay)) next.add(overlay);
      return next;
    });
  return [shown, toggle];
}

/** Las casillas de lo que se enseña, sin tarjeta. */
export function OverlayChecks({ shown, toggle }: { readonly shown: ReadonlySet<Overlay>; readonly toggle: (overlay: Overlay) => void }) {
  return (
    <div class="map-checks">
      {OVERLAYS.map((id) => (
        <label key={id} class="check">
          <input type="checkbox" checked={shown.has(id)} onChange={() => toggle(id)} />
          {OVERLAY_NAME[id]}
        </label>
      ))}
    </div>
  );
}

export function OverlayCard({ shown, toggle }: { readonly shown: ReadonlySet<Overlay>; readonly toggle: (overlay: Overlay) => void }) {
  return (
    <section class="card" aria-labelledby="map-show">
      <h2 id="map-show">{t('Show on the board', 'Mostrar en el tablero')}</h2>
      <OverlayChecks shown={shown} toggle={toggle} />
    </section>
  );
}

/** Qué cuesta cada terreno: va debajo del tablero. */
export function Terrains() {
  return (
    <details class="more">
      <summary>{t('Terrains', 'Terrenos')}</summary>
      <ul class="small">
        {LEGEND.map(([name, text]) => (
          <li key={name.es}>
            <strong>{pick(name)}</strong>: {pick(text)}.
          </li>
        ))}
      </ul>
    </details>
  );
}
