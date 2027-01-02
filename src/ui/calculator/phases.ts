/**
 * Cómo empieza el turno en la calculadora. En Summoner Duels las dos fases son una; en los
 * demás modos van aparte, y «al empezar el turno» es solo al empezar la fase propia. Los
 * datos de las skills están escritos para Summoner Duels: aquí está lo que en los demás
 * modos es distinto (docs/mecanicas/mapa.md §8).
 */
import type { SkillData, SkillEffectBlock } from '../../engine';

/** 'duel': las dos fases a la vez. 'player' y 'enemy': la fase del jugador o la enemiga, con la contraria ya jugada si le tocaba. */
export const TURN_STARTS = ['duel', 'player', 'enemy'] as const;
export type TurnStart = (typeof TURN_STARTS)[number];

/**
 * «Al empezar la fase enemiga», y nada más: qué parte de la skill (un estado o una clase de
 * efecto). La fase enemiga de una unidad es la del otro equipo. Lo que solo pasa al defender en
 * Aether Raids no está: la calculadora no conoce ese modo.
 */
export const ENEMY_PHASE_ONLY: Readonly<Record<string, string>> = {
  'ascendant-king': 'divine-vein',
  'bitter-winter': 'divine-vein',
  'carnage-amatsu': 'divine-vein',
  'frozen-mirror': 'divine-vein',
  'glacial-seal': 'divine-vein',
  gjallarhorn: 'foresight-snare',
  'inspirited-spear': 'guard',
  'masterful-aura': 'magic-twin-save',
  'mystic-gjallarhorn': 'foresight-snare',
  'naga-the-eternal': 'divine-vein',
  'new-years-fan': 'foresight-snare',
  'nifls-bite': 'divine-vein',
  'piercing-glare-2': 'null-undefended',
  'piercing-glare-3': 'null-undefended',
  'piercing-glare-4': 'null-undefended',
  'scroll-of-teas': 'heal',
  'silver-of-dawn': 'heal',
  'torrential-roar': 'divine-vein',
  'veterans-axe': 'physical-twin-save',
};

/** «Al empezar el turno, y al empezar la fase enemiga (excepto en Summoner Duels)». */
export const ENEMY_PHASE_TOO: ReadonlySet<string> = new Set([
  'blue-lion-reign',
  'connected-world',
  'divine-rumble',
  'duskstone',
  'hot-blooded',
  'icy-ravager',
  'opened-domain-plus',
  'profs-guidance',
  'quicken-null',
  'spirit-forest-writ',
  'wandering-horn',
  'winter-camellia',
]);

/** Las skills de una unidad al empezar una fase: la suya (`own`) o la del otro equipo. */
export function inPhase(skills: readonly SkillData[], own: boolean): SkillData[] {
  return skills.map((skill) => {
    const id = skill.id.split('#')[0]!;
    const enemyOnly = ENEMY_PHASE_ONLY[id];
    if (enemyOnly === undefined && (own || !ENEMY_PHASE_TOO.has(id))) return skill;
    const effects = skill.effects.flatMap((b): SkillEffectBlock[] => {
      if (b.when !== 'on-map') return [b];
      if (enemyOnly !== undefined && b.at.some((at) => at === 'start-of-phase' || at === 'after-start-of-turn') && b.then.some((e) => e.type === enemyOnly || ('status' in e && e.status === enemyOnly))) {
        return own ? [] : [{ ...b, at: ['start-of-phase'] }];
      }
      return !own && ENEMY_PHASE_TOO.has(id) && b.at.includes('start-of-turn') ? [{ ...b, at: ['start-of-phase'] }] : [b];
    });
    return { ...skill, effects };
  });
}
