/**
 * El reporte de Feedback (sin DOM, probado en tests/ui/compare.test.ts): un texto para
 * pegar en cualquier sitio, con el combate, lo que se vio en el juego, lo que da el
 * simulador y, en la última línea, el caso con todos los datos para las pruebas.
 */
import type { CombatStatKey } from '../../engine';
import { noTraits, skillTexts, traits } from './buildText';
import { STAT_LABEL, compareObserved, toGoldenCase, type Observed } from './compare';
import { COMBAT_STAT_KEYS, buildFromSide, type CalcContext, type CalcOutcome, type CalcRole, type ReadyCalc, type SideState } from './model';
import { FLAGS } from './flags';
import { pick, t } from '../i18n';

const NO_DATA = '—';

const values = (v: Readonly<Partial<Record<CombatStatKey, number>>>, sign: string) =>
  COMBAT_STAT_KEYS.filter((k) => v[k]).map((k) => `${STAT_LABEL[k]} ${sign}${v[k]}`).join(', ');

/** Lo que tenía antes del combate, si cambia algo. */
function situation(s: SideState, ctx: CalcContext): string[] {
  const near = (label: string, units: SideState['allies']) => units.length > 0 && t(`${label}: ${units.length} (spaces away: ${units.map((u) => u.distance).join(', ')})`, `${label}: ${units.length} (a casillas: ${units.map((u) => u.distance).join(', ')})`);
  const [bonuses, penalties, talent] = [values(s.bonuses, '+'), values(s.penalties, '−'), values(s.greatTalent, '+')];
  return [
    s.isCaptain && t('captain', 'capitán'),
    s.hp !== null && `HP ${s.hp}`,
    s.specialCount !== null && `Special ${s.specialCount}`,
    bonuses && `Bonus ${bonuses}`,
    penalties && t(`Penalty ${penalties}`, `Penalización ${penalties}`),
    talent && `Great Talent ${talent}`,
    s.statuses.length > 0 && t('Statuses: ', 'Estados: ') + s.statuses.map((id) => ctx.game.statusesById.get(id)?.name ?? id).join(', '),
    s.defensiveTerrain && t('defensive terrain', 'casilla defensiva'),
    s.firstCombatThisTurn && t('first combat of the turn', 'primer combate del turno'),
    ...FLAGS.filter(({ flag }) => s.flags.includes(flag)).map(({ label }) => pick(label)),
    near(t('Allies nearby', 'Aliados cerca'), s.allies),
    near(t('Other foes nearby', 'Otros rivales cerca'), s.foes),
  ].filter((text): text is string => typeof text === 'string' && text !== '');
}

/** `date` es AAAA-MM-DD: lo da la interfaz. */
export function reportText(state: ReadyCalc, o: Observed, outcome: Extract<CalcOutcome, { ok: true }>, date: string, ctx: CalcContext): string {
  const names = { attacker: outcome.attacker.unit.name, defender: outcome.defender.unit.name };
  const { result } = outcome;
  const { rows, errors } = compareObserved(o, outcome);

  const unit = (role: CalcRole, title: string): string[] => {
    const { unit } = outcome[role];
    const build = buildFromSide(state[role]);
    const before = situation(state[role], ctx);
    return [
      '',
      `${title}: ${unit.name}: ${unit.title}`,
      `  ${traits(build).join(' · ') || noTraits()}`,
      ...skillTexts(build, ctx).map(({ name, text }) => `  ${name}: ${text}`),
      ...(before.length > 0 ? [`  ${t('Before combat', 'Antes del combate')}: ${before.join(' · ')}`] : []),
    ];
  };
  const gives = (role: CalcRole): string => {
    const side = result[role];
    const hits = result.combat.strikes.filter((s) => s.side === role).map((s) => `${s.damage}${s.offensiveSpecial ? '★' : ''}`);
    return `  ${names[role]}: HP ${side.hpStart} → ${side.hpFinal} · ${hits.length > 0 ? t(`hits ${hits.join(' + ')}`, `golpes ${hits.join(' + ')}`) : t('does not attack', 'no ataca')}`;
  };
  const rules = [
    state.summonerDuels ? 'Summoner Duels' : t('Without Summoner Duels rules', 'Sin las reglas de Summoner Duels'),
    state.noSupport && 'Lv.40, No Support',
    t(`turn ${state.turn}`, `turno ${state.turn}`),
    state.spacesMoved > 0 && t(`spaces moved: ${state.spacesMoved}`, `casillas movidas: ${state.spacesMoved}`),
    state.distance !== null && t(`distance: ${state.distance}`, `distancia: ${state.distance}`),
  ].filter(Boolean);
  const comment = o.description.trim();

  return [
    t(`FEH PvP Simulator · combat report · ${date}`, `FEH PvP Simulator · reporte de combate · ${date}`),
    t(`${names.attacker} attacks ${names.defender}`, `${names.attacker} ataca a ${names.defender}`),
    rules.join(' · '),
    ...(comment ? [`${t('Comment', 'Comentario')}: ${comment}`] : []),
    ...unit('attacker', t('ATTACKER', 'ATACANTE')),
    ...unit('defender', t('DEFENDER', 'DEFENSOR')),
    '',
    t('THE SIMULATOR SAYS (★ = hit with its Special)', 'EL SIMULADOR DICE (★ = golpe con su Special)'),
    gives('attacker'),
    gives('defender'),
    ...(result.aoeDamage === null ? [] : [t(`  Area-of-effect Special: ${result.aoeDamage}`, `  Special de área: ${result.aoeDamage}`)]),
    ...(rows.length + errors.length === 0
      ? []
      : [
          '',
          o.source === 'forecast' ? t('SEEN IN THE GAME (forecast screen)', 'VISTO EN EL JUEGO (pantalla de pronóstico)') : t('SEEN IN THE GAME (what happened)', 'VISTO EN EL JUEGO (lo que pasó)'),
          ...rows.map((r) => `  ${r.match ? '✓' : '✗'} ${r.side ? names[r.side] : NO_DATA} · ${r.label}: ${t(`game ${r.game}, simulator ${r.engine}`, `juego ${r.game}, simulador ${r.engine}`)}`),
          ...errors.map((e) => `  ? ${e}`),
        ]),
    '',
    t('DATA FOR THE TESTS', 'DATOS PARA LAS PRUEBAS'),
    JSON.stringify(toGoldenCase(state, o, date, names)),
  ].join('\n');
}
