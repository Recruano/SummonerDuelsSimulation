/**
 * Leer un equipo o un héroe que viene de fuera del programa (de lo guardado en el navegador,
 * de un enlace o de una copia de seguridad), sin DOM: se comprueba entero y pierde
 * solo lo que ya no vale, diciendo qué. Se prueba en tests/ui/teams.test.ts.
 */
import { TEAM_SIZE, buildProblems, type AllySupportPair, type UnitBuild, type UnitData } from '../../engine';
import { PICK_SLOTS, SLOT_NAME, buildFromSide, parseSide, refineLabel, sideFromBuild, type CalcContext } from '../calculator/model';
import { supportProblems, type Slot, type TeamChoice } from '../map/model';
import { t } from '../i18n';

/** Lo que es del equipo: sus 5 puestos en orden (el primero es el capitán) y sus parejas de apoyo. */
export interface TeamContent extends TeamChoice {
  readonly supports: readonly AllySupportPair[];
}

/** Un héroe suelto: su build, sin puesto ni equipo. */
export interface HeroContent {
  readonly build: UnitBuild;
}

/** Lo leído y, en palabras, lo que se quitó por el camino. */
export type Read<T> = T & { readonly lost: readonly string[] };

type Obj = Readonly<Record<string, unknown>>;
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Un texto escrito por otra persona: en una línea, con un largo máximo y sin los signos que dan la vuelta a la escritura. */
export const plainText = (text: string, length: number): string => [...text.replace(/[\s\p{Cc}\p{Bidi_Control}]+/gu, ' ').trim()].slice(0, length).join('').trim();

/** Un id desconocido se enseña tal cual, pero no entero si es larguísimo. */
const shown = (id: string): string => t(`“${plainText(id, 60)}”`, `«${plainText(id, 60)}»`);

/** Un dato con una forma rara puede hacer fallar hasta el texto del problema. */
function isValid(unit: UnitData, build: UnitBuild): boolean {
  try {
    return buildProblems(unit, build).length === 0;
  } catch {
    return false;
  }
}

/** Un puesto del equipo. Lo que es del duelo (temporada y "No Support") no se lee. */
export function readBuild(raw: unknown, ctx: CalcContext): Read<{ readonly build: Slot }> {
  if (raw === null) return { build: null, lost: [] };
  if (!isObj(raw) || typeof raw.unitId !== 'string') return { build: null, lost: [t('one slot could not be understood and is left empty', 'un puesto no se entiende y queda vacío')] };
  const unit = ctx.game.unitsById.get(raw.unitId);
  if (!unit) return { build: null, lost: [t(`the Hero ${shown(raw.unitId)} no longer exists and its slot is left empty`, `el héroe ${shown(raw.unitId)} ya no existe y su puesto queda vacío`)] };

  const saved = isObj(raw.skills) ? raw.skills : {};
  const skills = Object.fromEntries(PICK_SLOTS.flatMap((slot) => (typeof saved[slot] === 'string' ? [[slot, saved[slot]]] : [])));
  const { blessingBonus: _season, noSupport: _rules, ...rest } = raw;
  const wanted = sideFromBuild({ ...rest, skills } as unknown as UnitBuild);
  const side = parseSide(wanted, ctx)!; // Solo es null si la unidad no existe.

  const lost: string[] = [];
  for (const slot of PICK_SLOTS) {
    const id = wanted.skills[slot];
    if (!id || side.skills[slot]) continue;
    const name = ctx.game.skillsById.get(id)?.name ?? ctx.catalog.get(id)?.name;
    lost.push(name ? t(`${unit.name} can no longer equip ${name} (${SLOT_NAME[slot]})`, `${unit.name} ya no puede llevar ${name} (${SLOT_NAME[slot]})`) : t(`${unit.name}’s skill ${shown(id)} (${SLOT_NAME[slot]}) no longer exists`, `la skill ${shown(id)} de ${unit.name} (${SLOT_NAME[slot]}) ya no existe`));
  }
  if (wanted.refine && side.skills.weapon && !side.refine) lost.push(t(`the refine ${shown(refineLabel(wanted.refine))} of ${unit.name}’s weapon no longer exists`, `el refinado ${shown(refineLabel(wanted.refine))} del arma de ${unit.name} ya no existe`));
  if (!isValid(unit, rest as unknown as UnitBuild)) lost.push(t(`${unit.name} had merges, Dragonflowers or stats that are not valid, and they were corrected`, `${unit.name} tenía merges, flores o stats que no valen, y se corrigieron`));
  return { build: buildFromSide(side), lost };
}

/** Un héroe suelto; null si no se entiende o ya no existe. */
export function readHero(raw: unknown, ctx: CalcContext): Read<HeroContent> | null {
  const { build, lost } = readBuild(isObj(raw) ? raw.build : null, ctx);
  return build && { build, lost };
}

/** Un equipo entero; null si no se entiende. Leer dos veces da lo mismo que leer una. */
export function readTeam(raw: unknown, ctx: CalcContext): Read<TeamContent> | null {
  if (!isObj(raw) || !Array.isArray(raw.units) || raw.units.length !== TEAM_SIZE) return null;
  const read = raw.units.map((unit) => readBuild(unit, ctx));
  const units = read.map((r) => r.build);
  const pairs = raw.supports ?? [];
  const understood = supportProblems(pairs).length === 0;
  const supports = (understood ? (pairs as readonly AllySupportPair[]) : [])
    // Sin uno de los dos no hay pareja.
    .filter((p) => p.heroes.every((hero) => units[hero]))
    .map(({ heroes: [a, b], rank, bouquet }): AllySupportPair => ({ heroes: [Math.min(a, b), Math.max(a, b)], rank, ...(bouquet && { bouquet }) }))
    .sort((p, q) => p.heroes[0] - q.heroes[0]);
  return { units, supports, lost: [...read.flatMap((r) => r.lost), ...(understood ? [] : [t('the support pairs could not be understood', 'las parejas de apoyo no se entienden')])] };
}

export const hasHeroes = (team: TeamChoice): boolean => team.units.some((build) => build !== null);

/** ¿Son el mismo equipo? Da igual en qué orden se eligieron las parejas de apoyo. */
export function sameTeam(a: TeamChoice, b: TeamChoice, ctx: CalcContext): boolean {
  const key = (team: TeamChoice) => {
    const read = readTeam(team, ctx);
    return read && JSON.stringify([read.units, read.supports]);
  };
  return key(a) === key(b);
}
