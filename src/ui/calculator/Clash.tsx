/** El resumen de un combate como el pronóstico del juego: cada unidad en su lado y, en medio, qué es cada número. */
import type { ComponentChildren } from 'preact';
import { weaponTypeInfo, type TeamSide, type UnitData } from '../../engine';
import { UnitToken } from '../components/UnitToken';
import { WeaponIcon } from '../components/icons';
import { clashRows, type ClashCell, type ClashRow } from './clashRows';
import { hasName, nameParts, type Lookups, type Outcome, type Side } from './explain';
import { Sequence } from './Sequence';
import { t } from '../i18n';

/** De qué equipo es cada uno, para darle su color. En la calculadora no hay equipos. */
export type Teams = Readonly<Record<Side, TeamSide>>;
export const tone = (side: Side, teams: Teams | undefined): string => (teams?.[side] ?? (side === 'attacker' ? 'blue' : 'red'));

/** Un texto con los nombres de skills y estados en blanco y lo demás en gris. Sin nombres, tal cual. */
export function Named({ text }: { readonly text: string }) {
  if (!hasName(text)) return <>{text}</>;
  return <span class="named">{nameParts(text).map((p, i) => (p.name ? <b key={i}>{p.text}</b> : p.text))}</span>;
}

/** El arma de la unidad, en un círculo de su color. */
function WeaponBadge({ unit }: { readonly unit: UnitData }) {
  const { family, color } = weaponTypeInfo(unit.weaponType);
  return (
    <svg class="weapon-badge" width="22" height="22" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="13" fill={`var(--color-${color})`} stroke="var(--token-ring)" stroke-width="1.5" />
      <WeaponIcon family={family} x={5} y={5} size={18} />
    </svg>
  );
}

function Cell({ row, cell, color }: { readonly row: ClashRow; readonly cell: ClashCell | null; readonly color: string }) {
  if (!cell) return <td class={color} />;
  const fallen = row.key === 'hp' && cell.value === '0';
  return (
    <td class={color}>
      {cell.from !== undefined && <>{cell.from} <span class="arrow">→</span> </>}
      <strong class={fallen ? 'down' : cell.tone}>{cell.value}</strong>
      {fallen && <span class="ko">KO</span>}
      {cell.why && (
        <small>
          <Named text={cell.why} />
        </small>
      )}
    </td>
  );
}

interface Props extends Lookups {
  readonly outcome: Outcome;
  readonly teams?: Teams | undefined;
  /** Con las fichas, los títulos y el contador de Special. */
  readonly full?: boolean;
  /** Lo que va entre los dos nombres. */
  readonly children?: ComponentChildren;
}

export function Clash({ outcome, teams, full = false, children, ...lookups }: Props) {
  const head = (side: Side) => {
    const { unit } = outcome[side];
    const r = outcome.result[side];
    return (
      <th scope="col" class={tone(side, teams)} title={`${unit.name}: ${unit.title}`}>
        {full && (
          <>
            <small>{side === 'attacker' ? t('Attacker', 'Atacante') : t('Defender', 'Defensor')}</small>
            <UnitToken unit={unit} maxHp={r.maxHp} hp={r.hpFinal} hpBefore={r.hpStart} size={72} />
          </>
        )}
        <span class="clash-name">
          {!full && <WeaponBadge unit={unit} />}
          {unit.name}
        </span>
        {full && <small>{unit.title}</small>}
      </th>
    );
  };
  return (
    <table class={`clash${full ? ' full' : ''}`}>
      <colgroup>
        <col />
        <col class="mid" />
        <col />
      </colgroup>
      <thead>
        <tr>
          {head('attacker')}
          <td>{children}</td>
          {head('defender')}
        </tr>
      </thead>
      <tbody>
        {clashRows(outcome, lookups)
          .filter((row) => full || row.key !== 'special')
          .map((row) => (
            <tr key={row.key} class={row.key}>
              <Cell row={row} cell={row.cells.attacker} color={tone('attacker', teams)} />
              <th scope="row">{row.label}</th>
              <Cell row={row} cell={row.cells.defender} color={tone('defender', teams)} />
            </tr>
          ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={3}>
            <Sequence outcome={outcome} lookups={lookups} colorOf={(side) => tone(side, teams)} />
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
