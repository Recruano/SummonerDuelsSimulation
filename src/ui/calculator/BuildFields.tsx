/** Unidad, build y skills: lo usan la calculadora y los equipos del duelo. */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { loadKits, type Kits } from '../../data/kits';
import { MAX_PAIR_UP_STAT, MAX_VIGNETTES, SEASON_ELEMENTS, STAT_KEYS, SUMMONER_SUPPORT_RANKS, maxDragonflowers, type SeasonElement, type StatKey, type SummonerSupportRank } from '../../engine';
import { NumberField } from '../components/NumberField';
import { SearchSelect, type SearchOption } from '../components/SearchSelect';
import { StatRow } from '../components/StatRow';
import { traits } from './buildText';
import { exclusiveTag, foreignSkills, foreignText } from './exclusive';
import { descriptionsHidden } from './HideDescriptions';
import {
  ELEMENT_NAME,
  PICK_SLOTS,
  SLOT_NAME,
  buildFromSide,
  changeUnit,
  hasKit,
  isMapBlock,
  refineLabel,
  refineOptions,
  skillOptions,
  withKit,
  type CalcContext,
  type PickSlot,
  type ResolvedSide,
  type SideState,
} from './model';
import { squadAceLevels, topSquadAces } from './squadAce';
import { otherModesText, skillText, type DataText } from '../dataText';
import { lang, t, table } from '../i18n';

export const STAT_LABEL: Readonly<Record<StatKey, string>> = { hp: 'HP', atk: 'Atk', spd: 'Spd', def: 'Def', res: 'Res' };

const slotLabel = (slot: PickSlot): string => (slot === 'captain' ? t(`${SLOT_NAME.captain} (captain only)`, `${SLOT_NAME.captain} (solo el capitán)`) : SLOT_NAME[slot]);

/** Cuánto de la skill cuenta en el combate (SkillOption.note). */
const NOTE_TAG = table({ full: '', map: 'map only', partial: 'incomplete', 'other-modes': 'other modes' }, { full: '', map: 'solo mapa', partial: 'incompleta', 'other-modes': 'de otros modos' });
const NOTE_TITLE = table(
  { full: '', map: 'It does nothing by itself in combat', partial: 'The engine is missing part of its effect', 'other-modes': 'It does nothing in Summoner Duels' },
  { full: '', map: 'En combate no hace nada por sí sola', partial: 'Al motor le falta una parte de su efecto', 'other-modes': 'No actúa en Summoner Duels' },
);

export interface BuildFieldsProps {
  /** Principio de los id de sus campos. */
  readonly prefix: string;
  readonly side: SideState;
  readonly onChange: (side: SideState) => void;
  readonly ctx: CalcContext;
  readonly unitOptions: readonly SearchOption[];
  /** En un equipo: la Captain Skill solo sale en el capitán, y lo del mapa se pone durante el duelo. */
  readonly inTeam?: boolean;
}

export function BuildFields({ prefix: p, side, onChange, ctx, unitOptions, inTeam = false }: BuildFieldsProps) {
  const unit = ctx.game.unitsById.get(side.unitId)!;
  const set = (patch: Partial<SideState>) => onChange({ ...side, ...patch });
  const setSkill = (slot: PickSlot, id: string | null) =>
    onChange({
      ...side,
      skills: { ...side.skills, [slot]: id },
      ...(slot === 'weapon' ? { refine: null } : {}),
      // Quien lleva la Captain Skill es el capitán (se puede desmarcar abajo).
      ...(slot === 'captain' && id ? { isCaptain: true } : {}),
    });

  const options = useMemo(
    () =>
      Object.fromEntries(
        PICK_SLOTS.map((slot) => [
          slot,
          topSquadAces(skillOptions(slot, unit, ctx), ctx).map(
            (o): SearchOption => ({
              value: o.id,
              label: o.name,
              ...(o.keywords !== undefined && { keywords: o.keywords }),
              tag: [o.implemented || slot === 'assist' ? NOTE_TAG[o.note ?? 'full'] : t('no effect', 'sin efecto'), exclusiveTag(o.id, unit, ctx)].filter(Boolean).join(' · ') || undefined,
              tagTitle: NOTE_TITLE[o.note ?? 'full'] || undefined,
            }),
          ),
        ]),
      ) as Record<PickSlot, SearchOption[]>,
    [unit, ctx],
  );
  const levels = useMemo(() => squadAceLevels(side.skills.seal, ctx), [side.skills.seal, ctx]);
  /** Las de su lista. Si lleva un Squad Ace en un nivel más bajo, sale ese en lugar del más alto. */
  const listed = (slot: PickSlot): readonly SearchOption[] => {
    const id = side.skills.seal;
    if (slot !== 'seal' || !id || levels.length === 0 || levels[0]!.id === id) return options[slot];
    return options.seal.map((o) => (o.value === levels[0]!.id ? { ...o, value: id, label: ctx.game.skillsById.get(id)!.name } : o));
  };
  /** Solo los nombres. El aviso de que una skill es de otro héroe sale siempre. */
  const hideText = descriptionsHidden.use();
  const [kits, setKits] = useState<Kits | null>(null);
  useEffect(() => {
    let gone = false;
    // Si no se pueden descargar, el botón se queda apagado.
    loadKits().then((all) => !gone && setKits(all), () => undefined);
    return () => {
      gone = true;
    };
  }, []);
  const kit = kits?.[side.unitId];
  const isDefault = kit !== undefined && hasKit(side, kit);
  /** Lo que llevaba antes de cargar sus skills de serie. */
  const [before, setBefore] = useState<Pick<SideState, 'unitId' | 'skills' | 'refine'> | null>(null);
  const refines = refineOptions(side.skills.weapon, ctx);
  const description = (slot: PickSlot) => {
    const id = side.skills[slot];
    if (!id) return undefined;
    return skillText(ctx, id, slot === 'weapon' ? side.refine : null);
  };
  /** Lo que hace en el mapa: en la calculadora, el inicio de turno con su botón y lo demás a mano; en el duelo, solo lo que aún no está escrito. */
  const mapNote = (slot: PickSlot) => {
    const skill = ctx.game.skillsById.get(side.skills[slot] ?? '');
    // Sin efectos, la descripción ya dice todo lo que hace.
    if (skill?.otherModes) return skill.effects.length > 0 ? t(`This part belongs to other modes and does nothing in Summoner Duels: ${otherModesText(skill)}`, `Esta parte es de otros modos y no actúa en Summoner Duels: ${skill.otherModes}`) : t('It belongs to other modes: it does nothing in Summoner Duels.', 'Es de otros modos: no actúa en Summoner Duels.');
    if (inTeam) return skill?.mapPart && t(`To do by hand during the duel: ${skill.mapPart}`, `Por hacer a mano durante el duelo: ${skill.mapPart}`);
    return skill && (skill.mapPart || skill.effects.some(isMapBlock)) ? t('On the map: “Start turn” adds what it does at the start of the turn; set the rest by hand, in the situation.', 'En el mapa: «Iniciar turno» pone lo que hace al empezar el turno; lo demás, ponlo a mano en la situación.') : undefined;
  };
  const foreign = foreignSkills(side, ctx);
  /** Se puede poner igual; solo se avisa. */
  const foreignNote = (slot: PickSlot) => {
    const skill = foreign.find((f) => f.slot === slot);
    return skill && foreignText(unit, skill);
  };
  /** Lo que tiene puesto de «More options», para que se vea sin abrirlo. */
  const { blessing, ...build } = buildFromSide(side);
  const extras = [
    ...traits({ ...build, ...(inTeam && blessing ? { blessing } : {}), merges: 0, dragonflowers: 0, asset: null, flaw: null, engageMerges: 0 }),
    ...(!inTeam && Object.keys(side.blessingBonus).length > 0 ? [t('Blessing', 'bendición')] : []),
  ];
  const slots = PICK_SLOTS.filter((slot) => slot !== 'captain' || !inTeam || side.isCaptain || side.skills.captain);

  return (
    <>
      <label class="field wide" for={`${p}unit`}>
        <span>{t('Unit', 'Unidad')}</span>
        <SearchSelect id={`${p}unit`} options={unitOptions} value={side.unitId} onChange={(v) => v && onChange(changeUnit(side, v, ctx))} />
      </label>

      <fieldset class="group">
        <legend>Build</legend>
        <div class="row">
          <label class="field" for={`${p}asset`}>
            <span>{t('Asset', 'Ventaja')}</span>
            <select
              id={`${p}asset`}
              value={side.asset ?? ''}
              onChange={(e) => {
                const v = ((e.target as HTMLSelectElement).value || null) as StatKey | null;
                set({ asset: v, ...(v !== null && v === side.ascended ? { ascended: null } : {}), flaw: v === null ? null : side.flaw && side.flaw !== v ? side.flaw : STAT_KEYS.find((k) => k !== v)! });
              }}
            >
              <option value="">Neutral</option>
              {STAT_KEYS.map((k) => (
                <option key={k} value={k}>+{STAT_LABEL[k]}</option>
              ))}
            </select>
          </label>
          <label class="field" for={`${p}flaw`}>
            <span>{t('Flaw', 'Desventaja')}</span>
            <select
              id={`${p}flaw`}
              value={side.flaw ?? ''}
              disabled={side.asset === null}
              onChange={(e) => set({ flaw: (e.target as HTMLSelectElement).value as StatKey })}
            >
              {side.asset === null && <option value="">Neutral</option>}
              {STAT_KEYS.filter((k) => k !== side.asset).map((k) => (
                <option key={k} value={k}>−{STAT_LABEL[k]}</option>
              ))}
            </select>
          </label>
          <NumberField id={`${p}merges`} label="Merges" value={side.merges} min={0} max={10} onChange={(v) => set({ merges: v ?? 0 })} />
          <NumberField
            id={`${p}flowers`}
            label={t(`Dragonflowers (max. ${maxDragonflowers(unit)})`, `Flores (máx. ${maxDragonflowers(unit)})`)}
            value={side.dragonflowers}
            min={0}
            max={maxDragonflowers(unit)}
            onChange={(v) => set({ dragonflowers: v ?? 0 })}
          />
        </div>
        <details class="more build-more">
          <summary>
            {t('More options', 'Más opciones')}
            {extras.length > 0 && <span class="set">: {extras.join(' · ')}</span>}
          </summary>
          <div class="row">
            <label class="field" for={`${p}ascended`}>
              <span>{t('Ascended Asset', 'Ventaja ascendida')}</span>
              <select
                id={`${p}ascended`}
                value={side.ascended ?? ''}
                onChange={(e) => set({ ascended: ((e.target as HTMLSelectElement).value || null) as StatKey | null })}
              >
                <option value="">{t('None', 'Ninguna')}</option>
                {STAT_KEYS.filter((k) => k !== side.asset).map((k) => (
                  <option key={k} value={k}>+{STAT_LABEL[k]}</option>
                ))}
              </select>
            </label>
            <label class="field" for={`${p}support`}>
              <span>Summoner Support</span>
              <select
                id={`${p}support`}
                value={side.summonerSupport}
                onChange={(e) => set({ summonerSupport: (e.target as HTMLSelectElement).value as SummonerSupportRank })}
              >
                {SUMMONER_SUPPORT_RANKS.map((r) => (
                  <option key={r} value={r}>{r === 'none' ? t('None', 'Ninguno') : r}</option>
                ))}
              </select>
            </label>
            <label class="check" title={unit.hasResplendent ? '' : t('This unit has no Resplendent attire', 'Esta unidad no tiene traje Resplendent')}>
              <input
                type="checkbox"
                checked={side.resplendent}
                disabled={!unit.hasResplendent}
                onChange={(e) => set({ resplendent: (e.target as HTMLInputElement).checked })}
              />
              Resplendent
            </label>
            <NumberField
              id={`${p}vignettes`}
              label={t(`Vignettes (max. ${MAX_VIGNETTES})`, `Vignettes (máx. ${MAX_VIGNETTES})`)}
              value={side.vignettes}
              min={0}
              max={MAX_VIGNETTES}
              onChange={(v) => set({ vignettes: v ?? 0 })}
            />
            <label class="check">
              <input
                type="checkbox"
                checked={side.aidesEssence}
                onChange={(e) => set({ aidesEssence: (e.target as HTMLInputElement).checked })}
              />
              Aide’s Essence
            </label>
            <NumberField
              id={`${p}chosen`}
              label={t('Chosen Hero merges', 'Merges del Chosen Hero')}
              value={side.chosenMerges}
              min={0}
              max={10}
              onChange={(v) => set({ chosenMerges: v ?? 0 })}
            />
            {inTeam && unit.mythic && (
              <label class="field" for={`${p}element`} title={t('It gets the stats of its team’s Legendary Heroes of that element, in their season', 'Recibe los stats de los legendarios de ese elemento de su equipo, en su temporada')}>
                <span>{t('Blessing', 'Bendición')}</span>
                <select
                  id={`${p}element`}
                  value={side.blessing ?? ''}
                  onChange={(e) => set({ blessing: ((e.target as HTMLSelectElement).value || null) as SeasonElement | null })}
                >
                  <option value="">{t('None', 'Ninguna')}</option>
                  {SEASON_ELEMENTS.map((e) => (
                    <option key={e} value={e}>{ELEMENT_NAME[e]}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {unit.legendary && (
            <details class="more">
              <summary>{t(`Pair Up${Object.keys(side.pairUp).length > 0 ? ' (yes)' : ''}`, `Pair Up${Object.keys(side.pairUp).length > 0 ? ' (sí)' : ''}`)}</summary>
              <p class="muted small">
                {t(<>What its partner adds, if it has Pair Up (up to +{MAX_PAIR_UP_STAT} per stat).{inTeam ? ' It only counts in its season.' : ''}</>, <>Lo que le suma su compañero, si tiene Pair Up (hasta +{MAX_PAIR_UP_STAT} por stat).{inTeam && ' Solo cuenta en su temporada.'}</>)}
              </p>
              <StatRow id={`${p}pair-up`} label="Stats" values={side.pairUp} max={MAX_PAIR_UP_STAT} onChange={(pairUp) => set({ pairUp })} />
            </details>
          )}
          {!inTeam && <details class="more">
            <summary>{t(`Blessing${Object.keys(side.blessingBonus).length > 0 ? ' (yes)' : ''}`, `Bendición${Object.keys(side.blessingBonus).length > 0 ? ' (sí)' : ''}`)}</summary>
            <p class="muted small">{t('Stats granted by the Legendary or Mythic Heroes on its team (for example, HP +3 and Spd +3).', 'Stats que le dan los héroes legendarios o míticos de su equipo (por ejemplo, HP +3 y Spd +3).')}</p>
            <NumberField
              id={`${p}blessing-hp`}
              label="HP"
              value={side.blessingBonus.hp ?? null}
              min={0}
              max={99}
              placeholder="0"
              onChange={(v) => {
                const { hp: _old, ...rest } = side.blessingBonus;
                set({ blessingBonus: v ? { hp: v, ...rest } : rest });
              }}
            />
            <StatRow
              id={`${p}blessing`}
              label={t('Other stats', 'Otros stats')}
              values={side.blessingBonus}
              onChange={(values) => set({ blessingBonus: values })}
            />
          </details>}
        </details>
      </fieldset>

      <fieldset class="group">
        <legend>Skills</legend>
        <div class="row default-skills">
          <button
            type="button"
            class="secondary"
            disabled={!kit || isDefault}
            onClick={() => {
              if (!kit) return;
              setBefore({ unitId: side.unitId, skills: side.skills, refine: side.refine });
              onChange(withKit(side, kit));
            }}
          >
            {t('Load default skills', 'Cargar skills predeterminadas')}
          </button>
          {before && isDefault && before.unitId === side.unitId && (
            <button
              type="button"
              class="link"
              onClick={() => {
                setBefore(null);
                set({ skills: before.skills, refine: before.refine });
              }}
            >
              {t('Undo', 'Deshacer')}
            </button>
          )}
        </div>
        {slots.map((slot) => (
          <div class="skill" key={slot}>
            <label class="field wide" for={`${p}${slot}`}>
              <span>{slotLabel(slot)}</span>
              <SearchSelect
                id={`${p}${slot}`}
                options={listed(slot)}
                value={side.skills[slot]}
                onChange={(v) => setSkill(slot, v)}
                noneLabel={t('None', 'Ninguna')}
              />
            </label>
            {slot === 'weapon' && refines.length > 0 && (
              <label class="field" for={`${p}refine`}>
                <span>{t('Refine', 'Refinado')}</span>
                <select
                  id={`${p}refine`}
                  value={side.refine ?? ''}
                  onChange={(e) => set({ refine: (e.target as HTMLSelectElement).value || null })}
                >
                  <option value="">{t('Unrefined', 'Sin refinar')}</option>
                  {refines.map((r) => (
                    <option key={r} value={r}>{refineLabel(r)}</option>
                  ))}
                </select>
              </label>
            )}
            {slot === 'seal' && levels.length > 1 && (
              <label class="field" for={`${p}seal-level`}>
                <span>{t('Level', 'Nivel')}</span>
                <select id={`${p}seal-level`} value={side.skills.seal ?? ''} onChange={(e) => setSkill('seal', (e.target as HTMLSelectElement).value)}>
                  {levels.map(({ id, level }) => (
                    <option key={id} value={id}>{level}</option>
                  ))}
                </select>
              </label>
            )}
            {slot === 'emblem' && side.skills.emblem && (
              <NumberField
                id={`${p}engage`}
                label={t('Emblem merges', 'Merges del Emblem')}
                value={side.engageMerges}
                min={0}
                max={10}
                onChange={(v) => set({ engageMerges: v ?? 0 })}
              />
            )}
            {foreignNote(slot) && <p class="skill-desc foreign">⚠ {foreignNote(slot)}</p>}
            {!hideText && description(slot) && <SkillText {...description(slot)!} />}
            {!hideText && mapNote(slot) && <p class="skill-desc">{mapNote(slot)}</p>}
          </div>
        ))}
      </fieldset>
    </>
  );
}

/** Lo que hace una skill; si aún no está traducida, se dice. */
function SkillText({ text, lang: written }: DataText) {
  return (
    <p class="skill-desc" lang={written}>
      {text}
      {written !== lang() && <span class="muted"> (not translated yet)</span>}
    </p>
  );
}

/** Stats de la ficha, o el error que impide calcularlos. */
export function StatSheet({ resolved }: { readonly resolved: ResolvedSide | string }) {
  return (
    <>
      {typeof resolved !== 'string' ? (
        <div class="sheet" aria-label={t('Stats from the status screen', 'Stats de la ficha')}>
          {STAT_KEYS.map((k) => (
            <div key={k}>
              <span class="muted">{STAT_LABEL[k]}</span>
              <strong>{resolved.visible[k]}</strong>
            </div>
          ))}
        </div>
      ) : (
        <p class="error" role="alert">{resolved}</p>
      )}
    </>
  );
}
