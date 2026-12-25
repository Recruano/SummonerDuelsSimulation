/** Estados con unidades puestas para las pruebas de la interfaz: la página arranca vacía. */
import { defaultSide, newCalc } from '../../src/ui/calculator/model';
import { loadTeams } from '../golden/teams';
import { newMapState, type MapContext, type ReadyState } from '../../src/ui/map/model';

/** Un combate con skills implementadas (el mismo de las pruebas del motor). */
export const exampleCalc = () =>
  newCalc(
    defaultSide('ophelia-dramatic-heroine', { weapon: 'missiletainn-tome', special: 'moonbow' }),
    defaultSide('alfonse-prince-of-askr', { weapon: 'killing-edge-plus', a: 'death-blow-3' }),
  );

/** Los equipos de ejemplo: gullveig, leonie y sigurd. */
export const exampleTeams = (ctx: MapContext) => loadTeams({ unit: (id) => ctx.unitsById.get(id), hasSkill: () => true });

/** Underwater, con los equipos de Sigurd y de Gullveig en sus salidas. */
export function exampleMapState(ctx: MapContext): ReadyState {
  const teams = exampleTeams(ctx);
  const team = (id: string) => teams.find((t) => t.id === id)!;
  return newMapState(ctx.maps.find((m) => m.id === 'underwater')!, team('sigurd'), team('gullveig'));
}
