/**
 * Los mensajes del motor, en el idioma de la página. El motor los escribe en español y no
 * sabe de idiomas; aquí se reconoce la frase y se dice en inglés. Si aparece una que no está,
 * se enseña tal cual: tests/ui/i18n.test.ts lee el motor y avisa de las que falten.
 */
import { lang, t } from './i18n';

/**
 * [Lo que escribe el motor, en inglés]. `{a}` es un dato, que se copia igual; `{*a}`, otra
 * frase del motor, y `{+a}`, varias separadas por "; ". Gana la primera que encaje.
 */
const MESSAGES: readonly (readonly [es: string, en: string])[] = [
  // Partida: por qué no se puede dar un paso.
  ['{a} no tiene arma', '{a} has no weapon'],
  ['{a} es de su equipo', '{a} is on its team'],
  ['La Cadenza de {a} no llega a {b}', '{a}’s Cadenza does not reach {b}'],
  ['{a} no puede usar ahora un Style para asistir', '{a} cannot use a Style to assist now'],
  ['{a} no puede usar ahora un Style', '{a} cannot use a Style now'],
  ['El Style de {a} es para asistir, no para atacar', '{a}’s Style is for assisting, not for attacking'],
  ['Con ese Style {a} no puede moverse antes de atacar', 'With that Style, {a} cannot move before attacking'],
  ['Con ese Style {a} no puede moverse antes de asistir', 'With that Style, {a} cannot move before assisting'],
  ['{a} no está en las {n} filas o columnas centradas en {b}', '{a} is not in the {n} rows or columns centered on {b}'],
  ['{a} está a {n} casillas de {s}, y el ataque llega a entre {f} y {t}', '{a} is {n} spaces from {s}, and the attack reaches between {f} and {t}'],
  ['{a} está a {n} casillas de {s}, y el ataque llega a {t}', '{a} is {n} spaces from {s}, and the attack reaches {t}'],
  ['{a} no lleva asistencia', '{a} has no Assist'],
  ['{a} tiene Isolation: ni usa ni recibe asistencias', '{a} has Isolation: it can neither use nor receive Assists'],
  ['El Style de {a} no llega a {b}', '{a}’s Style does not reach {b}'],
  ['{a} no está a 1 casilla de {s}', '{a} is not 1 space from {s}'],
  ['{a} no está a {n} casillas de {s}', '{a} is not {n} spaces from {s}'],
  ['{a} no puede mover así a {b}', '{a} cannot move {b} that way'],
  ['{a} todavía puede actuar', '{a} can still act'],
  ['{a} no tiene ninguna penalización que quitar', '{a} has no penalties to remove'],
  ['{a} no puede recibir otra acción de una asistencia', '{a} cannot be granted another action by an Assist'],
  ['{a} no puede recibir otra acción así', '{a} cannot be granted another action that way'],
  ['HP no válidos para {a}: {n}', 'Invalid HP for {a}: {n}'],
  ['Contador de Special no válido para {a}: {n}', 'Invalid Special cooldown count for {a}: {n}'],
  ['No existe el estado {a}', 'Status {a} does not exist'],
  ['{a} no es una Divine Vein', '{a} is not a Divine Vein'],
  ['No le toca al equipo de {a}', 'It is not {a}’s team’s turn'],
  ['{a} ya actuó en este turno', '{a} already acted this turn'],
  ['{a} no puede llegar de {f} a {t}', '{a} cannot get from {f} to {t}'],
  ['Paso {n} ({a}): {*p}', 'Step {n} ({a}): {*p}'],
  ['La partida ya terminó', 'The match is already over'],
  ['{a} no ha terminado su acción', '{a} has not finished its action'],
  ['No hay ninguna acción abierta para {*a}', 'There is no open action for {*a}'],
  ['terminar la acción', 'ending the action'],
  ['terminar la Cadenza', 'ending Cadenza'],
  ['No hay ninguna Cadenza que terminar', 'There is no Cadenza to end'],
  ['El turno ya acabó', 'The turn is already over'],
  ['En {s} no hay un muro que se rompa', 'There is no breakable wall on {s}'],
  ['{a} no alcanza {t} desde {f}', '{a} does not reach {t} from {f}'],
  ['{a} no es un aliado de {b}', '{a} is not an ally of {b}'],
  ['Falta el aliado que vuelve a actuar', 'The ally that acts again is missing'],
  ['{a} no puede usar ahora un botón Duo o Harmonized: {*p}', '{a} cannot use a Duo or Harmonized button now: {*p}'],
  ['{a} no llega a {t} con Canto', '{a} does not reach {t} with Canto'],
  ['El turno no ha acabado', 'The turn is not over'],
  ['{a} recibe otra acción: Canto se activa después de ella', '{a} gets another action: Canto triggers after it'],
  ['{a} no tiene Canto', '{a} does not have Canto'],
  ['{a} no puede mover a un aliado con Canto', '{a} cannot move an ally with Canto'],
  ['{a} no está al lado de {b}', '{a} is not next to {b}'],
  ['{a} ya usó Sing/Dance con Canto en este turno', '{a} already used Sing/Dance with Canto this turn'],
  ['Cada héroe puede tener una sola pareja de apoyo, de su equipo', 'Each Hero can have only one support partner, from its own team'],
  ['{a} no puede estar en {s}', '{a} cannot be on {s}'],
  ['No existe la unidad {a}', 'Unit {a} does not exist'],
  ['{a} ya fue derrotado', '{a} has already been defeated'],
  // Botones Duo y Harmonized.
  ['{a} no tiene botón Duo ni Harmonized', '{a} has no Duo or Harmonized button'],
  ['{a} ya usó su botón', '{a} already used its button'],
  ['Su equipo ya usó un botón en este turno', 'Its team already used a button this turn'],
  ['Mientras {a} pueda usar su Style, el botón espera a que actúe', 'While {a} can use its Style, the button waits until it acts'],
  ['No se cumple lo que pide', 'Its conditions are not met'],
  ['Ningún aliado de al lado cabe en la casilla contraria', 'No adjacent ally fits on the opposite space'],
  // Builds.
  ['Build no válida: {+p}', 'Invalid build: {+p}'],
  ['la build es de "{a}", no de "{b}"', 'the build belongs to “{a}”, not to “{b}”'],
  ['ventaja y desventaja van juntas: las dos o ninguna', 'the asset and the flaw go together: both or neither'],
  ['la ventaja y la desventaja deben ser stats distintos', 'the asset and the flaw must be different stats'],
  ['la ventaja ascendida debe ser un stat distinto de la ventaja', 'the Ascended Asset must be a different stat from the asset'],
  ['ventaja no válida: {a}', 'invalid asset: {a}'],
  ['desventaja no válida: {a}', 'invalid flaw: {a}'],
  ['ventaja ascendida no válida: {a}', 'invalid Ascended Asset: {a}'],
  ['los merges deben ser un entero de 0 a 10 (son {n})', 'merges must be a whole number from 0 to 10 (there are {n})'],
  ['las flores deben ser un entero de 0 a {m} (son {n})', 'Dragonflowers must be a whole number from 0 to {m} (there are {n})'],
  ['esta unidad no tiene traje Resplendent', 'this unit has no Resplendent attire'],
  ['las Vignettes deben ser un entero de 0 a {m} (son {n})', 'Vignettes must be a whole number from 0 to {m} (there are {n})'],
  ['los merges del Emblem deben ser un entero de 0 a 10 (son {n})', 'Emblem merges must be a whole number from 0 to 10 (there are {n})'],
  ['los merges del Chosen Hero deben ser un entero de 0 a 10 (son {n})', 'Chosen Hero merges must be a whole number from 0 to 10 (there are {n})'],
  ['rango de Summoner Support no válido: {a}', 'invalid Summoner Support rank: {a}'],
  ['solo los legendarios tienen stats de Pair Up', 'only Legendary Heroes have Pair Up stats'],
  ['elemento de bendición no válido: {a}', 'invalid Blessing element: {a}'],
  ['solo los míticos eligen el elemento de su bendición', 'only Mythic Heroes choose the element of their Blessing'],
  ['los stats de Pair Up son enteros de 0 a {m} en Atk, Spd, Def o Res ({a}: {n})', 'Pair Up stats are whole numbers from 0 to {m} in Atk, Spd, Def or Res ({a}: {n})'],
  // Skills.
  ['La skill {a} no existe como Sacred Seal', 'The skill {a} does not exist as a Sacred Seal'],
  ['Skill desconocida en la ranura {s}: {a}', 'Unknown skill in the {s} slot: {a}'],
  ['La skill {a} es de la ranura {s}, no de {r}', 'The skill {a} belongs to the {s} slot, not to {r}'],
  ['hay dos skills en la ranura {s}', 'there are two skills in the {s} slot'],
  ['{a} no se puede usar con movimiento {m}', '{a} cannot be used with {m} movement'],
  ['{a} no se puede usar con {w}', '{a} cannot be used with {w}'],
  ['{a} no puede llevar su propio anillo', '{a} cannot equip its own ring'],
  ['Skills no válidas ({a}): {+p}', 'Invalid skills ({a}): {+p}'],
  // Combate y datos mal formados (no deberían verse nunca).
  ['El atacante necesita un arma para iniciar un combate', 'The attacker needs a weapon to initiate combat'],
  ['Combate no válido (atacante): {*p}', 'Invalid combat (attacker): {*p}'],
  ['Combate no válido (defensor): {*p}', 'Invalid combat (defender): {*p}'],
  ['HP máximos no válidos: {n}', 'invalid max HP: {n}'],
  ['HP {n} fuera de 1..{m}', 'HP {n} is outside 1–{m}'],
  ['cooldown máximo no válido: {n}', 'invalid max cooldown: {n}'],
  ['contador de Special {n} fuera de 0..{m}', 'Special cooldown count {n} is outside 0–{m}'],
  ['El porcentaje del Special no está calculado (ver resolveSkills)', 'The Special’s percentage has not been calculated (see resolveSkills)'],
  ['La parte variable del Special no está calculada (ver resolveSkills)', 'The Special’s variable part has not been calculated (see resolveSkills)'],
  ['Porcentaje no válido: {n} (debe ser un entero de 0 a 100)', 'Invalid percentage: {n} (it must be a whole number from 0 to 100)'],
  ['Tipo de arma desconocido: {a}', 'Unknown weapon type: {a}'],
  ['La zona del Special no tiene una casilla "t"', 'The Special’s area has no “t” space'],
  ['Mapa mal escrito: casilla {s} con "{a}"', 'Badly written map: space {s} has “{a}”'],
  ['Casilla desconocida: {s}', 'Unknown space: {s}'],
];

const PLACEHOLDER = /\{([*+]?)(\w+)\}/g;
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

interface Pattern {
  readonly match: RegExp;
  readonly en: string;
}

let patterns: readonly Pattern[] | null = null;

/** De las dos plantillas sale la expresión que reconoce el mensaje; se preparan la primera vez que hace falta. */
const compiled = (): readonly Pattern[] =>
  (patterns ??= MESSAGES.map(([es, en]) => {
    let source = '';
    let end = 0;
    for (const found of es.matchAll(PLACEHOLDER)) {
      source += `${escaped(es.slice(end, found.index))}(?<${found[2]}>.+?)`;
      end = found.index + found[0].length;
    }
    return { match: new RegExp(`^${source}${escaped(es.slice(end))}$`, 's'), en };
  }));

/** El mensaje en inglés; null si no se conoce. */
export function engineMessageInEnglish(message: string): string | null {
  for (const { match, en } of compiled()) {
    const groups = match.exec(message)?.groups;
    if (!groups && !match.test(message)) continue;
    const say = (text: string) => engineMessageInEnglish(text) ?? text;
    return en.replace(PLACEHOLDER, (_all, kind: string, name: string) => {
      const value = groups?.[name] ?? '';
      return kind === '*' ? say(value) : kind === '+' ? value.split('; ').map(say).join('; ') : value;
    });
  }
  return null;
}

export const engineText = (message: string): string => (lang() === 'en' ? (engineMessageInEnglish(message) ?? message) : message);

/** Lo que dice un error del motor (o de la página, que ya viene en su idioma). */
export const errorText = (e: unknown): string => engineText(e instanceof Error ? e.message : String(e || t('Unknown error', 'Error desconocido')));
