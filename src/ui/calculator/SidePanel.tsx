/** Panel de un lado del combate: unidad, build, skills y situación antes del combate. */
import { NumberField } from '../components/NumberField';
import type { SearchOption } from '../components/SearchSelect';
import { StatRow } from '../components/StatRow';
import { UnitPicker } from '../components/UnitPicker';
import { UnitToken } from '../components/UnitToken';
import { HeroTools, type HeroPlace } from '../teams/HeroTools';
import type { SavedHeroes } from '../teams/useShelf';
import { BuildFields, StatSheet } from './BuildFields';
import { SituationFields } from './SituationFields';
import { ROLE_NAME, buildFromSide, defaultSide, type CalcContext, type CalcRole, type ResolvedSide, type SideState } from './model';
import { TurnStartList, type TurnStartProps } from './TurnStartList';
import { t } from '../i18n';

export interface SidePanelProps {
  readonly role: CalcRole;
  readonly side: SideState;
  readonly onChange: (side: SideState) => void;
  readonly ctx: CalcContext;
  readonly unitOptions: readonly SearchOption[];
  readonly heroes: SavedHeroes;
  /** Este lado, para poner en él un héroe guardado. */
  readonly place: HeroPlace;
  /** Lado ya resuelto (stats visibles, cooldown) o el error que lo impide. */
  readonly resolved: ResolvedSide | string;
  /** Si se empieza el turno, lo que recibió y cómo queda. */
  readonly turnStart: (Omit<TurnStartProps, 'ctx'> & { readonly started: SideState }) | null;
}

/** Un lado sin unidad: solo se puede elegir una. */
export function EmptySide({ role, onChange, ctx, unitOptions, heroes, place }: Omit<SidePanelProps, 'side' | 'resolved' | 'turnStart'>) {
  return (
    <section class="card side" aria-labelledby={`${role}-title`}>
      <h2 id={`${role}-title`}>{ROLE_NAME[role]}</h2>
      <UnitPicker id={`${role}-unit`} options={unitOptions} onPick={(id) => onChange(defaultSide(id))} />
      <HeroTools id={`${role}-hero`} ctx={ctx} library={heroes} build={null} place={place} />
    </section>
  );
}

export function SidePanel({ role, side, onChange, ctx, unitOptions, heroes, place, resolved, turnStart }: SidePanelProps) {
  const unit = ctx.game.unitsById.get(side.unitId)!;
  const p = `${role}-`;
  const set = (patch: Partial<SideState>) => onChange({ ...side, ...patch });
  const ok = typeof resolved !== 'string';
  const maxHp = ok ? resolved.visible.hp : null;
  /** Lo que no está escrito a mano y puso el inicio del turno. */
  const started = turnStart?.started;
  const hp = side.hp ?? started?.hp ?? null;
  const autoHp = side.hp === null && hp !== null;
  const autoCount = side.specialCount === null ? (started?.specialCount ?? null) : null;
  return (
    <section class="card side" aria-labelledby={`${p}title`}>
      <header class="side-header">
        {maxHp !== null && <UnitToken unit={unit} maxHp={maxHp} hp={Math.min(hp ?? maxHp, maxHp)} size={72} />}
        <div>
          <h2 id={`${p}title`}>{ROLE_NAME[role]}</h2>
          <p class="muted">
            {unit.name}: {unit.title}
          </p>
        </div>
      </header>

      <HeroTools id={`${p}hero`} ctx={ctx} library={heroes} build={buildFromSide(side)} place={place} />
      <BuildFields prefix={p} side={side} onChange={onChange} ctx={ctx} unitOptions={unitOptions} />

      <fieldset class="group">
        <legend>{t('Before combat', 'Antes del combate')}</legend>
        {turnStart && <TurnStartList gains={turnStart.gains} withAlly={turnStart.withAlly} ctx={ctx} />}
        <div class="row">
          <NumberField
            id={`${p}hp`}
            label={t('HP at the start', 'HP al empezar')}
            value={side.hp}
            min={1}
            max={maxHp ?? undefined}
            placeholder={autoHp ? `${hp} / ${maxHp}` : maxHp !== null ? t(`${maxHp} (full)`, `${maxHp} (lleno)`) : ''}
            auto={autoHp}
            onChange={(v) => set({ hp: v })}
          />
          {ok && resolved.specialMax !== null && (
            <NumberField
              id={`${p}count`}
              label={t(`Special cooldown count (max. ${resolved.specialMax})`, `Contador del Special (máx. ${resolved.specialMax})`)}
              value={side.specialCount}
              min={0}
              max={resolved.specialMax}
              placeholder={`${autoCount ?? resolved.specialMax}`}
              auto={autoCount !== null}
              onChange={(v) => set({ specialCount: v })}
            />
          )}
          <label class="check">
            <input
              type="checkbox"
              checked={side.defensiveTerrain}
              onChange={(e) => set({ defensiveTerrain: (e.target as HTMLInputElement).checked })}
            />
            {t('Defensive terrain', 'Casilla defensiva')}
          </label>
        </div>
        <StatRow id={`${p}talent`} label="Great Talent (+)" values={side.greatTalent} auto={started?.greatTalent ?? {}} onChange={(greatTalent) => set({ greatTalent })} />
        <StatRow id={`${p}bonuses`} label={t('Bonuses (+)', 'Bonus (+)')} values={side.bonuses} auto={started?.bonuses ?? {}} onChange={(bonuses) => set({ bonuses })} />
        <label class="check panic">
          <input
            type="checkbox"
            checked={side.statuses.includes('panic')}
            onChange={() => set({ statuses: side.statuses.includes('panic') ? side.statuses.filter((s) => s !== 'panic') : [...side.statuses, 'panic'] })}
          />
          {t('Panic (these bonuses are subtracted)', 'Panic (estos bonus restan)')}
        </label>
        <StatRow id={`${p}penalties`} label={t('Penalties (−)', 'Penalizaciones (−)')} values={side.penalties} auto={started?.penalties ?? {}} onChange={(penalties) => set({ penalties })} />
      </fieldset>

      <SituationFields prefix={p} side={side} started={started} set={set} ctx={ctx} />

      <StatSheet resolved={resolved} />
    </section>
  );
}
