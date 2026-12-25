/** Un héroe con su build en pocas líneas: en lo que trae un enlace y en "Mis héroes". */
import type { UnitBuild } from '../../engine';
import { STAT_LABEL } from '../calculator/BuildFields';
import { foreignSkills, foreignText } from '../calculator/exclusive';
import { PICK_SLOTS, SLOT_NAME, refineLabel, type CalcContext } from '../calculator/model';
import { UnitToken } from '../components/UnitToken';
import { t } from '../i18n';

interface Props {
  readonly build: UnitBuild;
  readonly ctx: CalcContext;
  readonly isCaptain?: boolean;
  /** Las skills seguidas, sin decir la ranura. */
  readonly compact?: boolean;
}

export function HeroSummary({ build, ctx, isCaptain = false, compact = false }: Props) {
  const unit = ctx.game.unitsById.get(build.unitId)!;
  const skillName = (id: string) => ctx.game.skillsById.get(id)?.name ?? ctx.catalog.get(id)?.name ?? id;
  const skills = PICK_SLOTS.flatMap((slot) => {
    const [id, refine] = (build.skills[slot] ?? '').split('#');
    return id ? [{ slot, text: `${skillName(id)}${refine ? ` (${refineLabel(refine)})` : ''}` }] : [];
  });
  return (
    <>
      <div class="hero-name">
        <UnitToken unit={unit} size={44} />
        <div>
          <strong>
            {isCaptain && '♛ '}
            {unit.name}
          </strong>
          <br />
          <span class="small muted">{unit.title}</span>
        </div>
      </div>
      <p class="small">{traits(build).join(' · ') || t('No merges or Dragonflowers', 'Sin merges ni flores')}</p>
      {compact ? (
        <p class="small muted">{skills.map(({ text }) => text).join(' · ') || t('No skills', 'Sin skills')}</p>
      ) : (
        <ul class="small">
          {skills.map(({ slot, text }) => (
            <li key={slot}>
              <span class="muted">{SLOT_NAME[slot]}:</span> {text}
            </li>
          ))}
        </ul>
      )}
      {foreignSkills(build, ctx).map((skill) => (
        <p key={skill.slot} class="small foreign">
          ⚠ {foreignText(unit, skill)}
        </p>
      ))}
    </>
  );
}

function traits(b: UnitBuild): string[] {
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
    pairUp.length > 0 && `Pair Up ${pairUp.join(', ')}`,
  ].filter((text): text is string => typeof text === 'string');
}
