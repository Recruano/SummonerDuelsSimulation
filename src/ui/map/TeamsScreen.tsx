/** Primera pantalla del duelo: las builds de los dos equipos, el orden del menú y el mapa. */
import { useMemo, useRef, useState } from 'preact/hooks';
import { TEAM_SIDES, TEAM_SIZE, type MapData, type TeamSide, type UnitBuild } from '../../engine';
import { RulesCard, SupportFields } from './SeasonAndSupport';
import { BuildFields, StatSheet } from '../calculator/BuildFields';
import { foreignSkills } from '../calculator/exclusive';
import { buildFromSide, sideFromBuild, type CalcContext } from '../calculator/model';
import { UnitPicker } from '../components/UnitPicker';
import { EmptyToken, UnitToken } from '../components/UnitToken';
import { unitSearchOptions } from '../components/unitOptions';
import { HeroTools } from '../teams/HeroTools';
import { SavedHeroesCard } from '../teams/SavedHeroesCard';
import { SavedTeamsCard } from '../teams/SavedTeamsCard';
import { SharePanel } from '../teams/SharePanel';
import { TransferTools } from '../teams/TransferTools';
import { SIDE_NAME } from './BoardView';
import { MapGallery } from './MapGallery';
import { TeamTools, type PlacedHeroes, type PlacedTeams } from './TeamTools';
import type { Resolve } from './boardTokens';
import { teamOf } from './duel';
import { duelTeams, isReady, mapOf, missingIn, plainBuild, sameRef, unitAt, type MapContext, type MapState, type UnitRef } from './model';
import { capital, listed, t } from '../i18n';

interface Props {
  readonly ctx: CalcContext;
  readonly mapCtx: MapContext;
  readonly state: MapState;
  readonly resolve: Resolve;
  readonly onBuild: (ref: UnitRef, build: UnitBuild) => void;
  /** Deja vacío su puesto. */
  readonly onRemove: (ref: UnitRef) => void;
  readonly placed: PlacedTeams;
  readonly heroes: PlacedHeroes;
  /** Reglas o parejas de apoyo. */
  readonly onChange: (state: MapState) => void;
  /** Dos héroes se cambian el puesto en el menú. */
  readonly onSwap: (side: TeamSide, a: number, b: number) => void;
  readonly onMap: (map: MapData) => void;
  readonly onNext: () => void;
}

export function TeamsScreen({ ctx, mapCtx, state, resolve, placed, heroes, onBuild, onRemove, onChange, onSwap, onMap, onNext }: Props) {
  const [selected, setSelected] = useState<UnitRef>(heroes.last ?? { side: 'blue', index: 0 });
  const [sharing, setSharing] = useState(false);
  const editorRef = useRef<HTMLElement>(null);
  const unitOptions = useMemo(() => unitSearchOptions(ctx.game.units), [ctx]);
  const { build } = unitAt(state, selected);
  const isCaptain = selected.index === 0;
  // Con los stats de la temporada y las reglas, como la ficha del juego.
  const builds = duelTeams(state, mapCtx);
  const played = builds[selected.side][selected.index];
  const resolved = played ? resolve(played, isCaptain) : null;
  const unit = build && ctx.game.unitsById.get(build.unitId)!;
  const broken = TEAM_SIDES.flatMap((side) => builds[side].filter((b, i): b is UnitBuild => b !== null && typeof resolve(b, i === 0) === 'string'));
  const missing = TEAM_SIDES.filter((side) => missingIn(state, side) > 0).map((side) => t(`${missingIn(state, side)} on the ${SIDE_NAME[side]} team`, `${missingIn(state, side)} en el equipo ${SIDE_NAME[side]}`));

  /** Quiénes llevan skills exclusivas de otros, y cuáles. Se avisa, pero se puede jugar. */
  const foreignIn = (side: TeamSide) =>
    builds[side].flatMap((b) => {
      const found = b ? foreignSkills(b, ctx) : [];
      return b && found.length > 0 ? [`${ctx.game.unitsById.get(b.unitId)!.name} (${listed(found.map((f) => f.name))})`] : [];
    });

  // Con un lado vacío no hay duelo: lo que se comparte es el equipo.
  const canShare = TEAM_SIDES.every((side) => missingIn(state, side) < TEAM_SIZE);
  const shareName = (side: TeamSide) => placed.library.items.find((t) => t.id === placed.links[side]?.id)?.name ?? '';
  const shareTeam = (side: TeamSide) => ({ ...teamOf(state, side), name: shareName(side) });

  const select = (ref: UnitRef) => {
    setSelected(ref);
    // En pantallas estrechas el editor queda debajo de los equipos.
    if (matchMedia('(max-width: 52rem)').matches) requestAnimationFrame(() => editorRef.current?.scrollIntoView({ block: 'start' }));
  };
  const move = (by: -1 | 1) => {
    const to = selected.index + by;
    onSwap(selected.side, selected.index, to);
    setSelected({ side: selected.side, index: to });
  };

  return (
    <div class="teams-screen">
      <div class="teams-list">
        {placed.undoDuel && (
          <p class="small" role="status">
            {placed.undoDuel.text}{' '}
            <button type="button" class="link" onClick={placed.onUndoDuel}>
              {t('Undo', 'Deshacer')}
            </button>
          </p>
        )}
        {TEAM_SIDES.map((side) => (
          <section key={side} class={`card team ${side}`} aria-label={t(`${capital(SIDE_NAME[side])} team`, `Equipo ${SIDE_NAME[side]}`)}>
            <TeamTools side={side} state={state} ctx={ctx} placed={placed} />
            <div class="menu">
              {builds[side].map((b, index) => {
                const ref = { side, index };
                const data = b && ctx.game.unitsById.get(b.unitId)!;
                const r = b ? resolve(b, index === 0) : '';
                const hp = typeof r === 'string' ? 0 : r.visible.hp;
                return (
                  <button key={index} type="button" class="secondary" aria-pressed={sameRef(ref, selected)} onClick={() => select(ref)}>
                    <span class="slot">
                      {index === 0 ? '♛ ' : ''}
                      {index + 1}
                    </span>
                    {data ? <UnitToken unit={data} hp={hp} maxHp={Math.max(1, hp)} size={52} /> : <EmptyToken size={52} />}
                    <span class="name">{data ? data.name : t('Choose', 'Elegir')}</span>
                  </button>
                );
              })}
            </div>
            {foreignIn(side).length > 0 && <p class="small foreign">{t(`⚠ With skills the game does not allow them: ${listed(foreignIn(side))}. You can still play here.`, `⚠ Llevan skills que el juego no les deja: ${listed(foreignIn(side))}. Aquí se puede jugar igual.`)}</p>}
          </section>
        ))}
        <p class="small muted">
          {t('(♛) captain', '(♛) capitán')}
        </p>
        <SavedTeamsCard ctx={ctx} placed={placed} />
        <SavedHeroesCard ctx={ctx} library={heroes.library} targets={[{ ...heroes.at(selected), name: t(`${SIDE_NAME[selected.side]} ${selected.index + 1}`, `el puesto ${selected.index + 1} ${SIDE_NAME[selected.side]}`), tone: selected.side }]} />
        <TransferTools ctx={ctx} teams={placed.library} heroes={heroes.library} onOpen={placed.onOpen} />
        <RulesCard state={state} onChange={onChange} />
        <MapGallery maps={mapCtx.maps} current={mapOf(state, mapCtx)} onChoose={onMap} />
        {broken.length > 0 && (
          <p class="error" role="alert">
            {t(`There ${broken.length === 1 ? 'is 1 build that cannot be used' : `are ${broken.length} builds that cannot be used`}: ${broken.map((b) => ctx.game.unitsById.get(b.unitId)?.name).join(', ')}.`, `Hay ${broken.length} ${broken.length === 1 ? 'build que no se puede usar' : 'builds que no se pueden usar'}: ${broken.map((b) => ctx.game.unitsById.get(b.unitId)?.name).join(', ')}.`)}
          </p>
        )}
        <div class="row">
          <button type="button" disabled={broken.length > 0 || !isReady(state)} onClick={onNext}>
            {t('Go to positions', 'Ir a las posiciones')}
          </button>
          <button type="button" class="secondary" disabled={!canShare} aria-expanded={sharing && canShare} onClick={() => setSharing(!sharing)}>
            {t('Share the duel', 'Compartir el duelo')}
          </button>
          {missing.length > 0 && <span class="small muted">{t(`Heroes missing: ${missing.join(' and ')}.`, `Faltan héroes: ${missing.join(' y ')}.`)}</span>}
        </div>
        {sharing && canShare && (
          <SharePanel id="duel-share" share={{ kind: 'duel', mapId: state.mapId, season: state.season, noSupport: state.noSupport, teams: { blue: shareTeam('blue'), red: shareTeam('red') } }} />
        )}
      </div>

      <section class="card side" aria-labelledby="team-unit" ref={editorRef}>
        <header class="side-header">
          {unit && resolved && typeof resolved !== 'string' && <UnitToken unit={unit} hp={resolved.visible.hp} maxHp={resolved.visible.hp} size={72} />}
          <div>
            <h2 id="team-unit">
              {unit ? `${unit.name}: ${unit.title}` : t('Choose a Hero', 'Elige un héroe')}
            </h2>
            <p class="muted">
              {t(`${capital(SIDE_NAME[selected.side])} team · slot ${selected.index + 1}${isCaptain ? ', captain' : ''}`, `Equipo ${SIDE_NAME[selected.side]} · puesto ${selected.index + 1}${isCaptain ? ', capitán' : ''}`)}
            </p>
          </div>
        </header>
        <div class="row">
          {/* El orden del menú decide quién es el capitán. */}
          <div class="move-unit" role="group" aria-labelledby="team-move">
            <button type="button" class="secondary" aria-label={t('One slot to the left', 'Un puesto a la izquierda')} disabled={selected.index === 0} onClick={() => move(-1)}>
              ←
            </button>
            <span id="team-move">{t('Change unit position', 'Cambiar la posición de la unidad')}</span>
            <button type="button" class="secondary" aria-label={t('One slot to the right', 'Un puesto a la derecha')} disabled={selected.index === TEAM_SIZE - 1} onClick={() => move(1)}>
              →
            </button>
          </div>
          {build && (
            <button type="button" class="secondary" onClick={() => onRemove(selected)}>
              {t('Remove from the team', 'Quitar del equipo')}
            </button>
          )}
        </div>
        {!build && <UnitPicker key={`${selected.side}-${selected.index}`} id="team-unit-pick" options={unitOptions} onPick={(id) => onBuild(selected, plainBuild(id))} />}
        <HeroTools key={`${selected.side}-${selected.index}-hero`} id="team-hero" ctx={ctx} library={heroes.library} build={build} place={heroes.at(selected)} />
        {resolved && <StatSheet resolved={resolved} />}
        {resolved && typeof resolved !== 'string' && resolved.warnings.length > 0 && (
          <ul class="warnings">
            {resolved.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        {build && (
          <>
            <BuildFields
              key={`${selected.side}-${selected.index}`}
              prefix="team-"
              side={sideFromBuild(build, isCaptain)}
              onChange={(side) => onBuild(selected, buildFromSide(side))}
              ctx={ctx}
              unitOptions={unitOptions}
              inTeam
            />
            <SupportFields state={state} selected={selected} ctx={mapCtx} onChange={onChange} />
          </>
        )}
      </section>
    </div>
  );
}
