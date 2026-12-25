/**
 * Ficha de una unidad: círculo del color de su arma, iniciales, íconos propios
 * de arma y movimiento, y barra de vida. Sin arte oficial.
 */
import { weaponTypeInfo, type UnitData } from '../../engine';
import { MoveIcon, WeaponIcon, colorName, moveName, weaponName } from './icons';
import { t } from '../i18n';

export interface UnitTokenProps {
  readonly unit: UnitData;
  /** Sin HP, la ficha va sin barra de vida. */
  readonly maxHp?: number;
  /** HP que se muestran en la barra. */
  readonly hp?: number;
  /** HP de antes (la parte perdida se ve más clara en la barra). */
  readonly hpBefore?: number;
  readonly size?: number;
}

/** Iniciales: la primera letra de las dos primeras palabras, o dos letras si es una sola palabra. */
export function initials(name: string): string {
  const words = name.split(/[\s-]+/).filter((w) => /\p{L}/u.test(w));
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase();
  const letters = [...(words[0] ?? '?')].filter((c) => /\p{L}/u.test(c));
  return (letters[0] ?? '?').toUpperCase() + (letters[1] ?? '').toLowerCase();
}

export function UnitToken({ unit, maxHp, hp, hpBefore, size = 96 }: UnitTokenProps) {
  const weapon = weaponTypeInfo(unit.weaponType);
  const r = 34;
  const hasBar = hp !== undefined && maxHp !== undefined;
  const label = `${unit.name}: ${unit.title}. ${weaponName(weapon.family)} (${colorName(weapon.color)}), ${moveName(unit.moveType)}${hasBar ? t(`. HP ${hp} of ${maxHp}`, `. HP ${hp} de ${maxHp}`) : ''}`;
  const height = hasBar ? 120 : 90;
  return (
    <svg class="token" width={size} height={(size * height) / 100} viewBox={`0 0 100 ${height}`} role="img" aria-label={label}>
      <title>{label}</title>
      <circle cx="50" cy="50" r={r} fill={`var(--color-${weapon.color})`} stroke="var(--token-ring)" stroke-width="3" />
      <text x="50" y="51" text-anchor="middle" dominant-baseline="central" class="token-initials">
        {initials(unit.name)}
      </text>
      {/* Íconos en insignias: arma arriba a la izquierda, movimiento arriba a la derecha. */}
      <circle cx="20" cy="20" r="14" fill="var(--surface)" stroke="var(--border)" />
      <g style={{ color: 'var(--text)' }}>
        <WeaponIcon family={weapon.family} x={10} y={10} size={20} />
      </g>
      <circle cx="80" cy="20" r="14" fill="var(--surface)" stroke="var(--border)" />
      <g style={{ color: 'var(--text)' }}>
        <MoveIcon move={unit.moveType} x={70} y={10} size={20} />
      </g>
      {hasBar && <HpBar hp={hp} maxHp={maxHp} hpBefore={hpBefore} />}
    </svg>
  );
}

/** El hueco de un héroe por elegir, del tamaño de una ficha. */
export function EmptyToken({ size }: { readonly size: number }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="9 7" opacity="0.5" />
      <path d="M50 34v32M34 50h32" stroke="currentColor" stroke-width="5" stroke-linecap="round" opacity="0.7" />
    </svg>
  );
}

function HpBar({ hp, maxHp, hpBefore }: { readonly hp: number; readonly maxHp: number; readonly hpBefore?: number | undefined }) {
  const ratio = (v: number) => Math.max(0, Math.min(1, v / maxHp));
  const barW = 80;
  const hpColor = ratio(hp) > 0.5 ? 'var(--hp-high)' : ratio(hp) > 0.25 ? 'var(--hp-mid)' : 'var(--hp-low)';
  return (
    <>
      <rect x={50 - barW / 2} y="94" width={barW} height="8" rx="4" fill="var(--hp-empty)" />
      {hpBefore !== undefined && hpBefore > hp && (
        <rect x={50 - barW / 2} y="94" width={barW * ratio(hpBefore)} height="8" rx="4" fill="var(--hp-lost)" />
      )}
      <rect x={50 - barW / 2} y="94" width={barW * ratio(hp)} height="8" rx="4" fill={hpColor} />
      <text x="50" y="115" text-anchor="middle" class="token-hp">
        {hp} / {maxHp}
      </text>
    </>
  );
}
