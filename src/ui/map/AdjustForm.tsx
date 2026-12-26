/**
 * Ajustes a mano de una unidad en la partida: para corregir algo o poner lo que
 * hace una skill que aún no está escrita. Se aplica todo junto, como un paso que también se puede deshacer.
 */
import { useState } from 'preact/hooks';
import { HAND_FLAGS, livingHeroes, matchHero, matchUnit, otherSide, type MatchStep, type Square } from '../../engine';
import { FLAGS } from '../calculator/flags';
import { StatusPicker } from '../calculator/SituationFields';
import { NumberField } from '../components/NumberField';
import { StatRow } from '../components/StatRow';
import { draftChange, draftOf, standSquares, stateOf, type MatchContext, type MatchRun, type UnitDraft } from './matchModel';
import { pick, t } from '../i18n';

interface Props {
  readonly ctx: MatchContext;
  readonly run: MatchRun;
  readonly id: string;
  readonly act: (step: MatchStep) => void;
}

export function AdjustForm({ ctx, run, id, act }: Props) {
  const state = stateOf(run);
  const hero = matchHero(run.match, id);
  const before = matchUnit(state, id);
  const [draft, setDraft] = useState<UnitDraft>(() => draftOf(before));
  const [by, setBy] = useState('');
  const [open, setOpen] = useState(false);
  const set = (patch: Partial<UnitDraft>) => setDraft({ ...draft, ...patch });
  const change = draftChange(id, before, draft);
  const foes = livingHeroes(run.match, state, otherSide(hero.side));

  return (
    <details class="more" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>{t(`Change ${hero.unit.name} by hand`, `Cambiar a ${hero.unit.name} a mano`)}</summary>
      {open && (
        <>
          <div class="row">
            <NumberField id="adjust-hp" label={t(`HP (max. ${hero.maxHp})`, `HP (máx. ${hero.maxHp})`)} min={0} max={hero.maxHp} value={draft.hp} title={t('0 = defeated', '0 = derrotada')} onChange={(hp) => set({ hp: hp ?? before.hp })} />
            {hero.maxSpecialCount !== null && (
              <NumberField
                id="adjust-special"
                label={t(`Special cooldown count (max. ${hero.maxSpecialCount})`, `Contador de Special (máx. ${hero.maxSpecialCount})`)}
                min={0}
                max={hero.maxSpecialCount}
                value={draft.specialCount}
                onChange={(n) => set({ specialCount: n ?? before.specialCount })}
              />
            )}
            <label class="field">
              <span>{t('Space', 'Casilla')}</span>
              <select value={draft.square ?? ''} onChange={(e) => set({ square: (e.target as HTMLSelectElement).value as Square })}>
                {[...standSquares(run.match, state, id)].sort().map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label class="check">
              <input type="checkbox" checked={draft.acted} onChange={() => set({ acted: !draft.acted })} />
              {t('Already acted', 'Ya actuó')}
            </label>
          </div>
          {draft.hp === 0 && (
            <label class="field" title={t('If a captain defeats it, it is worth one more point', 'Si la derrota un capitán, vale un punto más')}>
              <span>{t('Who defeated it', 'Quién la derrotó')}</span>
              <select value={by} onChange={(e) => setBy((e.target as HTMLSelectElement).value)}>
                <option value="">{t('No one in particular', 'Nadie en especial')}</option>
                {foes.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.unit.name}
                    {h.isCaptain ? t(' (captain)', ' (capitán)') : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          <StatRow id="adjust-bonus" label={t('Bonuses', 'Bonus')} values={draft.bonuses} onChange={(bonuses) => set({ bonuses })} />
          <StatRow id="adjust-penalty" label={t('Penalties', 'Penalizaciones')} values={draft.penalties} onChange={(penalties) => set({ penalties })} />
          <StatRow id="adjust-talent" label={t('Accumulated Great Talent', 'Great Talent acumulado')} values={draft.greatTalent} onChange={(greatTalent) => set({ greatTalent })} />
          <StatusPicker id="adjust-status" label={t('Statuses', 'Estados')} statuses={draft.statuses} onChange={(statuses) => set({ statuses })} ctx={ctx.calc} inMap />
          <div class="row">
            <label class="field">
              <span>{t('Extra movement', 'Movimiento de más')}</span>
              <select value={String(draft.movement.bonus ?? 0)} onChange={(e) => set({ movement: { ...draft.movement, bonus: Number((e.target as HTMLSelectElement).value) } })}>
                <option value="0">{t('None', 'Ninguno')}</option>
                <option value="1">+1 (Mobility Increased)</option>
                <option value="2">+2 (Gallop)</option>
              </select>
            </label>
            {(['gravity', 'pass'] as const).map((k) => (
              <label key={k} class="check">
                <input type="checkbox" checked={draft.movement[k] ?? false} onChange={() => set({ movement: { ...draft.movement, [k]: !draft.movement[k] } })} />
                {k === 'gravity' ? 'Gravity' : 'Pass'}
              </label>
            ))}
          </div>
          <div class="row">
            {FLAGS.filter((f) => HAND_FLAGS.includes(f.flag)).map(({ flag, label, title }) => (
              <label key={flag} class="check" title={pick(title)}>
                <input
                  type="checkbox"
                  checked={draft.flags.includes(flag)}
                  onChange={() => set({ flags: draft.flags.includes(flag) ? draft.flags.filter((f) => f !== flag) : [...draft.flags, flag] })}
                />
                {pick(label)}
              </label>
            ))}
          </div>
          <div class="row">
            <button type="button" disabled={!change} onClick={() => change && act({ type: 'adjust', changes: [{ ...change, ...(change.hp === 0 && by && { by }) }] })}>
              {t('Apply changes', 'Aplicar cambios')}
            </button>
            <button type="button" class="secondary" disabled={!change} onClick={() => setDraft(draftOf(before))}>
              {t('Discard', 'Descartar')}
            </button>
          </div>
        </>
      )}
    </details>
  );
}
