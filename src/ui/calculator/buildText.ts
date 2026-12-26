/** Una build puesta en palabras: en "Mis héroes", en los enlaces compartidos y en el reporte de la calculadora. */
import type { UnitBuild } from '../../engine';
import { STAT_LABEL } from './compare';
import { ELEMENT_NAME, PICK_SLOTS, SLOT_NAME, refineLabel, type CalcContext, type PickSlot } from './model';
import { t } from '../i18n';

/** Merges, ventaja, flores… Vacío si no tiene nada de eso. */
export function traits(b: UnitBuild): string[] {
  const pairUp = Object.entries(b.pairUp ?? {}).map(([stat, value]) => `${STAT_LABEL[stat as keyof typeof STAT_LABEL]} +${value}`);
  return [
    b.merges > 0 && `+${b.merges}`,
    b.asset && b.flaw && `+${STAT_LABEL[b.asset]} −${STAT_LABEL[b.flaw]}`,
    b.ascended && t(`Ascended Asset ${STAT_LABEL[b.ascended]}`, `ventaja ascendida ${STAT_LABEL[b.ascended]}`),
    b.dragonflowers > 0 && t(`${b.dragonflowers} ${b.dragonflowers === 1 ? 'Dragonflower' : 'Dragonflowers'}`, `${b.dragonflowers} flores`),
    b.resplendent && 'Resplendent',
    b.summonerSupport !== 'none' && `Summoner Support ${b.summonerSupport}`,
    b.vignettes && `Vignettes ${b.vignettes}`,
    b.aidesEssence && 'Aide’s Essence',
    b.engageMerges && `Emblem +${b.engageMerges}`,
    b.chosenMerges && `Chosen Hero +${b.chosenMerges}`,
    b.blessing && t(`${ELEMENT_NAME[b.blessing]} Blessing`, `bendición de ${ELEMENT_NAME[b.blessing]}`),
    pairUp.length > 0 && `Pair Up ${pairUp.join(', ')}`,
  ].filter((text): text is string => typeof text === 'string');
}

export const noTraits = () => t('No merges or Dragonflowers', 'Sin merges ni flores');

/** Las skills que lleva, con su refinado y en el orden de las ranuras. */
export function skillTexts(build: UnitBuild, ctx: CalcContext): { readonly slot: PickSlot; readonly name: string; readonly text: string }[] {
  const nameOf = (id: string) => ctx.game.skillsById.get(id)?.name ?? ctx.catalog.get(id)?.name ?? id;
  return PICK_SLOTS.flatMap((slot) => {
    const [id, refine] = (build.skills[slot] ?? '').split('#');
    return id ? [{ slot, name: SLOT_NAME[slot], text: `${nameOf(id)}${refine ? ` (${refineLabel(refine)})` : ''}` }] : [];
  });
}
