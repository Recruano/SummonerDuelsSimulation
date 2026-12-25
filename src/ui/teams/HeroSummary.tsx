/** Un héroe con su build en pocas líneas: en lo que trae un enlace y en "Mis héroes". */
import type { UnitBuild } from '../../engine';
import { noTraits, skillTexts, traits } from '../calculator/buildText';
import { foreignSkills, foreignText } from '../calculator/exclusive';
import type { CalcContext } from '../calculator/model';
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
  const skills = skillTexts(build, ctx);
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
      <p class="small">{traits(build).join(' · ') || noTraits()}</p>
      {compact ? (
        <p class="small muted">{skills.map(({ text }) => text).join(' · ') || t('No skills', 'Sin skills')}</p>
      ) : (
        <ul class="small">
          {skills.map(({ slot, name, text }) => (
            <li key={slot}>
              <span class="muted">{name}:</span> {text}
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
