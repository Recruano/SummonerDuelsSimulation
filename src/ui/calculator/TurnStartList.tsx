/** Los estados que recibió una unidad al empezar el turno (turnStart.ts), con su ayuda. Los números van en sus casillas (SidePanel.tsx). */
import type { StatusData } from '../../engine';
import type { CalcContext } from './model';
import { statGroups } from './statGroups';
import type { TurnGains } from './turnStart';
import { statusText } from '../dataText';
import { t } from '../i18n';

interface Tag {
  readonly text: string;
  readonly kind: StatusData['kind'];
  readonly title?: string;
}

function numberTags(g: TurnGains): Tag[] {
  const stats = (kind: 'bonus' | 'penalty', values: TurnGains['bonuses'], name = ''): Tag[] => {
    const text = statGroups(values, kind === 'bonus' ? '+' : '−').join(' ');
    return text ? [{ kind, text: name + text }] : [];
  };
  return [
    ...stats('bonus', g.bonuses),
    ...stats('penalty', g.penalties),
    ...stats('bonus', g.greatTalent, 'Great Talent '),
    ...(g.hp === null ? [] : [{ kind: 'penalty', text: `HP ${g.hp}` } as const]),
    ...(g.specialCount === null ? [] : [{ kind: 'bonus', text: t(`Special cooldown count ${g.specialCount}`, `Contador del Special ${g.specialCount}`) } as const]),
  ];
}

const statusTags = (g: TurnGains, ctx: CalcContext): Tag[] => [
  ...(g.transformed ? [{ kind: 'bonus', text: t('Transformed', 'Transformada') } as const] : []),
  ...g.statuses.flatMap((id) => ctx.game.statusesById.get(id) ?? []).map((s): Tag => ({ kind: s.kind, text: s.name, title: statusText(s) })),
];

export interface TurnStartProps {
  readonly gains: TurnGains;
  /** Lo que recibiría de más con un aliado cerca. */
  readonly withAlly: TurnGains | null;
  readonly ctx: CalcContext;
}

export function TurnStartList({ gains, withAlly, ctx }: TurnStartProps) {
  const tags = statusTags(gains, ctx);
  const more = withAlly ? [...numberTags(withAlly), ...statusTags(withAlly, ctx)].map((tag) => tag.text) : [];
  return (
    <div class="turn-start">
      <span class="row-label">{t('Start of turn', 'Al empezar el turno')}</span>
      {tags.length > 0 ? (
        <ul class="status-list">
          {tags.map(({ text, kind, title }) => (
            <li key={text} class={kind}>
              <span title={title}>{text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p class="muted small">{numberTags(gains).length > 0 ? t('Only the numbers below.', 'Solo los números de abajo.') : t('It gets nothing.', 'No recibe nada.')}</p>
      )}
      {more.length > 0 && <p class="muted small">{t(`With an ally nearby, also: ${more.join(', ')}. Add one in “Allies”.`, `Con un aliado cerca, también: ${more.join(', ')}. Añádelo en «Aliados».`)}</p>}
    </div>
  );
}
