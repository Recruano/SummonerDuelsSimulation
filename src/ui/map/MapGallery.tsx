/** Los 21 mapas en pequeño, para elegir uno. */
import { useState } from 'preact/hooks';
import type { MapData } from '../../engine';
import { boardOf } from './model';
import { BOARD_HEIGHT, BOARD_WIDTH } from './size';
import { CornerPlates, TerrainLayer } from './terrain';
import { t } from '../i18n';

export function MapThumbnail({ map }: { readonly map: MapData }) {
  return (
    <svg viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`} aria-hidden="true">
      <TerrainLayer board={boardOf(map)} theme={map.theme} />
      <CornerPlates />
    </svg>
  );
}

interface Props {
  readonly maps: readonly MapData[];
  readonly current: MapData;
  readonly onChoose: (map: MapData) => void;
}

export function MapGallery({ maps, current, onChoose }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details class="map-gallery card" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        {t('Change map (', 'Cambiar de mapa (')}{maps.length}) <span class="muted">{t(`· now, ${current.name}`, `· ahora, ${current.name}`)}</span>
      </summary>
      {open && (
        <div class="gallery">
          {maps.map((m) => (
            <button key={m.id} type="button" aria-pressed={m.id === current.id} onClick={() => onChoose(m)}>
              <MapThumbnail map={m} />
              {m.name}
            </button>
          ))}
        </div>
      )}
    </details>
  );
}
