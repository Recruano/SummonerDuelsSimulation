/**
 * Compartir un equipo, un héroe o un duelo en un texto: el código que va detrás de la `#`
 * del enlace. Sin DOM (se prueba en tests/ui/share.test.ts).
 *
 * Un código es "1.xxxx": la versión del formato y, comprimidas y en base64url, unas
 * listas cortas en JSON. Los enlaces ya mandados no se pueden cambiar: lo que lee la
 * una versión se queda como está, y si hace falta otra cosa se añade otra versión.
 *
 * Lo que trae un código es de otra persona: tiene un tamaño máximo, también al
 * descomprimirlo, y cada equipo pasa entero por readTeam.
 */
import { SEASON_ELEMENTS, TEAM_SIDES, type MapData, type SeasonElement, type TeamSide, type UnitBuild } from '../../engine';
import type { CalcContext } from '../calculator/model';
import type { Slot, TeamChoice } from '../map/model';
import { hasHeroes, isObj, plainText, readHero, readTeam, type HeroContent, type Read, type TeamContent } from './readTeam';
import { suggestedHeroName, type NamedHero } from './savedHeroes';
import { suggestedName } from './savedTeams';
import { cleanName } from './shelf';
import { t } from '../i18n';

/** Un equipo con su nombre, o '' si no tiene. */
export interface NamedTeam extends TeamChoice {
  readonly name: string;
}

/** Lo que es del duelo y no de un equipo. */
interface DuelRules {
  readonly season: readonly SeasonElement[];
  readonly noSupport: boolean;
}

/** Lo que se comparte. */
export type Share =
  | { readonly kind: 'team'; readonly team: NamedTeam }
  | { readonly kind: 'hero'; readonly hero: HeroContent & { readonly name: string } }
  | (DuelRules & { readonly kind: 'duel'; readonly mapId: string; readonly teams: Readonly<Record<TeamSide, NamedTeam>> });

/** Un equipo recibido, ya comprobado y con nombre. */
export type ReceivedTeam = Read<TeamContent> & { readonly name: string };

export interface ReceivedDuel extends DuelRules {
  readonly kind: 'duel';
  /** null si ese mapa ya no existe. */
  readonly mapId: string | null;
  readonly teams: Readonly<Record<TeamSide, ReceivedTeam>>;
  /** Lo que se quitó del duelo; lo de cada equipo va en el suyo. */
  readonly lost: readonly string[];
}

export type Received = { readonly kind: 'team'; readonly team: ReceivedTeam } | { readonly kind: 'hero'; readonly hero: NamedHero } | ReceivedDuel;

/**
 * 'unreadable': cortado, cambiado o inventado. 'newer': de una versión posterior de la
 * página. 'no-heroes': se entiende, pero ninguno de sus héroes existe. 'unsupported': al
 * navegador le falta CompressionStream.
 */
export type ReadError = 'unreadable' | 'newer' | 'no-heroes' | 'unsupported';
export type ReadResult = { readonly ok: true; readonly value: Received } | { readonly ok: false; readonly error: ReadError };

// ── El enlace ────────────────────────────────────────────────────────────

const HASH = 'compartir=';

/** Lo que va detrás de la dirección de la página. */
export const hashOf = (code: string): string => `#${HASH}${code}`;

/** El código de la dirección, o null si no es un enlace compartido. */
export const codeInHash = (hash: string): string | null => (hash.startsWith(`#${HASH}`) ? hash.slice(HASH.length + 1) : null);

/** El código de lo que se pega: un enlace (aunque lleve texto alrededor) o solo el código (aunque se haya partido en líneas). */
export function codeInText(text: string): string {
  const start = text.indexOf(HASH);
  return start < 0 ? text.replace(/\s+/g, '') : text.slice(start + HASH.length).trimStart().split(/\s/, 1)[0]!;
}

// ── Texto comprimido ─────────────────────────────────────────────────────

/** El duelo más largo posible ocupa unos 2.000 caracteres y 4 kB sin comprimir. */
export const MAX_CODE_LENGTH = 10_000;
export const MAX_JSON_BYTES = 40_000;

/** Pasa los bytes por el compresor; null si salen más de `max`. Falla si están cortados o cambiados. */
async function pipe(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream, max = Infinity): Promise<Uint8Array | null> {
  const reader = new Blob([bytes]).stream().pipeThrough(through).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

/** 'deflate' lleva una suma de comprobación: un solo carácter cambiado se nota. */
const FORMAT = 'deflate';

async function pack(json: string): Promise<string> {
  const bytes = (await pipe(new TextEncoder().encode(json), new CompressionStream(FORMAT)))!;
  const text = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
  return text.replace(/=+$/, '').replaceAll('+', '-').replaceAll('/', '_');
}

async function unpack(text: string): Promise<string | null> {
  const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  const json = await pipe(bytes, new DecompressionStream(FORMAT), MAX_JSON_BYTES);
  return json && new TextDecoder('utf-8', { fatal: true }).decode(json);
}

// ── Versiones 1 y 2 ────────────────────────────────────────────────────────────
//
//   equipo   ["t", nombre, puestos, parejas]
//   héroe    ["h", nombre, puesto]
//   duelo    ["d", mapa, temporada, noSupport, [nombre, puestos, parejas] (azul), [...] (rojo)]
//   puesto   0 (vacío) o [unidad, skills, merges, flores, Summoner Support, ventaja, desventaja,
//            ventaja ascendida, Resplendent, Vignettes, Aide's Essence, merges del Emblem, Pair Up]
//   skills   un id por ranura, en el orden de V1_SLOTS
//   pareja   [puesto, puesto, rango, ramo]
//
// En la versión 2, el puesto lleva además [… , merges del Chosen Hero, bendición de un mítico]. Solo se usa si
// alguna build tiene uno de los dos: los demás enlaces siguen saliendo como siempre.
//
// Un 0 es "nada", y los del final de cada lista no se escriben.

const NEWEST = 2;
/** Datos de un puesto en la versión 1. */
const V1_ITEMS = 13;
const V1_SLOTS = ['weapon', 'assist', 'special', 'emblem', 'a', 'b', 'c', 'seal', 'x', 'captain'] as const;
const V1_PAIR_UP = ['atk', 'spd', 'def', 'res'] as const;

type Wire = string | number | readonly Wire[];

function list(...items: readonly (Wire | boolean | null | undefined)[]): Wire[] {
  const out = items.map((v) => (v === null || v === undefined || v === false ? 0 : v === true ? 1 : v));
  while (out.at(-1) === 0) out.pop();
  return out;
}

function writeBuild(b: Slot): Wire {
  if (!b) return 0;
  const pairUp = b.pairUp && list(...V1_PAIR_UP.map((stat) => b.pairUp![stat]));
  return list(
    b.unitId, list(...V1_SLOTS.map((slot) => b.skills[slot])), b.merges, b.dragonflowers, b.summonerSupport === 'none' ? 0 : b.summonerSupport, b.asset, b.flaw,
    b.ascended, b.resplendent, b.vignettes, b.aidesEssence, b.engageMerges, pairUp, b.chosenMerges, b.blessing,
  );
}

const buildsOf = (share: Share): readonly Slot[] => (share.kind === 'hero' ? [share.hero.build] : share.kind === 'team' ? share.team.units : TEAM_SIDES.flatMap((side) => share.teams[side].units));
const versionOf = (share: Share): number => (buildsOf(share).some((b) => b?.chosenMerges || b?.blessing) ? 2 : 1);

const writeTeam = ({ name, units, supports = [] }: NamedTeam): Wire[] => [
  cleanName(name),
  units.map(writeBuild),
  supports.map(({ heroes, rank, bouquet }) => list(...heroes, rank, bouquet)),
];

function write(share: Share): Wire {
  if (share.kind === 'team') return ['t', ...writeTeam(share.team)];
  if (share.kind === 'hero') return ['h', cleanName(share.hero.name), writeBuild(share.hero.build)];
  return ['d', share.mapId, share.season, share.noSupport ? 1 : 0, writeTeam(share.teams.blue), writeTeam(share.teams.red)];
}

/** Lo contrario de writeBuild, sin comprobar nada: de eso se encarga readBuild. */
function rawBuild(wire: unknown, version: number): unknown {
  if (wire === 0) return null;
  if (!Array.isArray(wire)) return undefined;
  const [unitId, skills, merges = 0, dragonflowers = 0, support, asset, flaw, ascended, resplendent, vignettes = 0, aidesEssence, engageMerges = 0, pairUp, chosenMerges = 0, blessing] = (version === 1 ? wire.slice(0, V1_ITEMS) : wire) as unknown[];
  const named = (keys: readonly string[], values: unknown) => Object.fromEntries(Array.isArray(values) ? keys.flatMap((key, i) => (values[i] ? [[key, values[i]]] : [])) : []);
  return {
    unitId, merges, dragonflowers, vignettes, engageMerges, chosenMerges,
    ...(blessing ? { blessing } : {}),
    asset: asset || null,
    flaw: flaw || null,
    ascended: ascended || null,
    resplendent: resplendent === 1,
    summonerSupport: support || 'none',
    aidesEssence: aidesEssence === 1,
    pairUp: named(V1_PAIR_UP, pairUp),
    skills: named(V1_SLOTS, skills),
  } satisfies Record<keyof Omit<UnitBuild, 'blessingBonus' | 'blessing' | 'noSupport'>, unknown>;
}

const rawPair = (wire: unknown): unknown => (Array.isArray(wire) ? { heroes: wire.slice(0, 2), rank: wire[2], ...(wire[3] ? { bouquet: wire[3] } : {}) } : null);

function readTeamWire(wire: unknown, ctx: CalcContext, version: number): ReceivedTeam | null {
  if (!Array.isArray(wire)) return null;
  const [name, units, supports] = wire as unknown[];
  if (typeof name !== 'string' || !Array.isArray(units) || !Array.isArray(supports)) return null;
  const team = readTeam({ units: units.map((unit) => rawBuild(unit, version)), supports: supports.map(rawPair) }, ctx);
  return team && { ...team, name: cleanName(name) || suggestedName(team, ctx) };
}

function readWire(wire: unknown, ctx: CalcContext, maps: readonly MapData[], version: number): Received | ReadError {
  if (!Array.isArray(wire) || typeof wire[0] !== 'string') return 'unreadable';
  const [kind, ...rest] = wire as [string, ...unknown[]];
  if (kind === 't') {
    const team = readTeamWire(rest, ctx, version);
    return !team ? 'unreadable' : hasHeroes(team) ? { kind: 'team', team } : 'no-heroes';
  }
  if (kind === 'h') {
    const [name, unit] = rest;
    const build = rawBuild(unit, version);
    if (typeof name !== 'string' || !isObj(build)) return 'unreadable';
    const hero = readHero({ build }, ctx);
    return hero ? { kind: 'hero', hero: { ...hero, name: cleanName(name) || suggestedHeroName(hero.build, ctx) } } : 'no-heroes';
  }
  // La suma de comprobación cuadra: es otra cosa que esta página aún no sabe leer.
  if (kind !== 'd') return 'newer';
  const [mapId, season, noSupport] = rest;
  const [blue, red] = [readTeamWire(rest[3], ctx, version), readTeamWire(rest[4], ctx, version)];
  if (typeof mapId !== 'string' || !Array.isArray(season) || !blue || !red) return 'unreadable';
  const teams = { blue, red };
  if (!TEAM_SIDES.some((side) => hasHeroes(teams[side]))) return 'no-heroes';
  const hasMap = maps.some((m) => m.id === mapId);
  const known = SEASON_ELEMENTS.filter((e) => season.includes(e));
  const lost = [...(hasMap ? [] : [t(`the map “${plainText(mapId, 60)}” no longer exists, so the one you have in place stays`, `el mapa «${plainText(mapId, 60)}» ya no existe, y se queda el que tienes puesto`)]), ...(known.length === season.length ? [] : [t('part of the season could not be understood', 'parte de la temporada no se entiende')])];
  return { kind: 'duel', mapId: hasMap ? mapId : null, season: known, noSupport: noSupport === 1, teams, lost };
}

// ── Escribir y leer ──────────────────────────────────────────────────────

export async function writeCode(share: Share): Promise<string> {
  let json = JSON.stringify(write(share));
  for (;;) {
    const text = await pack(json);
    // Algunas aplicaciones de mensajes dejan fuera del enlace un guion final. Un espacio detrás del JSON no cambia lo que dice, pero sí cómo acaba.
    if (!/[-_]$/.test(text)) return `${versionOf(share)}.${text}`;
    json += ' ';
  }
}

/** Lee un código y lo comprueba entero. No falla nunca: si no se puede leer, dice por qué. */
export async function readCode(code: string, ctx: CalcContext, maps: readonly MapData[]): Promise<ReadResult> {
  const no = (error: ReadError): ReadResult => ({ ok: false, error });
  const version = Number(/^(\d{1,4})\./.exec(code)?.[1]);
  if (version > NEWEST) return no('newer');
  if (!(version >= 1) || code.length > MAX_CODE_LENGTH) return no('unreadable');
  if (typeof DecompressionStream === 'undefined') return no('unsupported');
  try {
    const json = await unpack(code.slice(code.indexOf('.') + 1));
    const value = json === null ? 'unreadable' : readWire(JSON.parse(json), ctx, maps, version);
    return typeof value === 'string' ? no(value) : { ok: true, value };
  } catch {
    return no('unreadable');
  }
}
