/**
 * Íconos propios (dibujados aquí, no son los del juego) de tipo de arma y de
 * movimiento. Se dibujan en un cuadro de 24 × 24 y se colocan con x/y/size.
 */
import type { JSX } from 'preact';
import type { MoveType, Color, WeaponFamily } from '../../engine';
import { table } from '../i18n';

interface IconProps {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

const STROKE = { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;

const WEAPON_PATHS: Readonly<Record<WeaponFamily, JSX.Element>> = {
  // Hoja recta con guarda.
  sword: (
    <g {...STROKE}>
      <path d="M17 3 L7 13" />
      <path d="M5 11 L11 17" />
      <path d="M8 16 L4 20" />
    </g>
  ),
  // Asta con punta.
  lance: (
    <g {...STROKE}>
      <path d="M4 20 L15 9" />
      <path d="M15 9 L20 4 L19 10 Z" fill="currentColor" />
    </g>
  ),
  // Mango y filo en media luna.
  axe: (
    <g {...STROKE}>
      <path d="M5 20 L15 6" />
      <path d="M12 4 Q20 4 20 12 L15 9 Z" fill="currentColor" />
    </g>
  ),
  // Libro abierto.
  tome: (
    <g {...STROKE}>
      <path d="M12 6 Q8 4 4 5 L4 18 Q8 17 12 19 Q16 17 20 18 L20 5 Q16 4 12 6 Z" />
      <path d="M12 6 L12 19" />
    </g>
  ),
  // Arco y cuerda.
  bow: (
    <g {...STROKE}>
      <path d="M7 3 Q19 12 7 21" />
      <path d="M7 3 L7 21" />
    </g>
  ),
  // Hoja corta en diagonal.
  dagger: (
    <g {...STROKE}>
      <path d="M8 16 L18 6 L16 11 Z" fill="currentColor" />
      <path d="M6 14 L10 18" />
      <path d="M8 16 L5 19" />
    </g>
  ),
  // Vara con un círculo arriba.
  staff: (
    <g {...STROKE}>
      <path d="M6 20 L14 9" />
      <circle cx="17" cy="6" r="3" />
    </g>
  ),
  // Llama.
  breath: (
    <g {...STROKE}>
      <path d="M12 21 Q5 18 7 11 Q9 13 10 12 Q9 7 13 3 Q14 8 17 10 Q20 17 12 21 Z" />
    </g>
  ),
  // Huella.
  beast: (
    <g fill="currentColor">
      <ellipse cx="12" cy="16" rx="5" ry="4" />
      <circle cx="6" cy="10" r="2" />
      <circle cx="10" cy="6.5" r="2" />
      <circle cx="14" cy="6.5" r="2" />
      <circle cx="18" cy="10" r="2" />
    </g>
  ),
};

const MOVE_PATHS: Readonly<Record<MoveType, JSX.Element>> = {
  // Bota.
  infantry: (
    <g {...STROKE}>
      <path d="M8 4 L8 15 L5 18 L5 20 L19 20 L19 17 Q14 16 13 13 L13 4 Z" />
    </g>
  ),
  // Escudo.
  armored: (
    <g {...STROKE}>
      <path d="M12 3 L20 6 Q20 15 12 21 Q4 15 4 6 Z" />
    </g>
  ),
  // Herradura.
  cavalry: (
    <g {...STROKE}>
      <path d="M7 20 L6 12 Q6 4 12 4 Q18 4 18 12 L17 20" />
    </g>
  ),
  // Ala.
  flying: (
    <g {...STROKE}>
      <path d="M3 18 Q8 6 21 4 Q18 9 13 10 Q17 11 18 13 Q13 15 9 14 Q11 16 10 18 Z" />
    </g>
  ),
};

const WEAPON_NAMES = table<WeaponFamily>({
  sword: 'sword',
  lance: 'lance',
  axe: 'axe',
  tome: 'tome',
  bow: 'bow',
  dagger: 'dagger',
  staff: 'staff',
  breath: 'breath (dragon)',
  beast: 'beast',
}, {
  sword: 'espada',
  lance: 'lanza',
  axe: 'hacha',
  tome: 'tomo',
  bow: 'arco',
  dagger: 'daga',
  staff: 'bastón',
  breath: 'aliento (dragón)',
  beast: 'bestia',
});

const MOVE_NAMES = table<MoveType>(
  { infantry: 'infantry', armored: 'armored', cavalry: 'cavalry', flying: 'flying' },
  { infantry: 'infantería', armored: 'acorazado', cavalry: 'jinete', flying: 'volador' },
);

const COLOR_NAMES = table<Color>(
  { red: 'red', blue: 'blue', green: 'green', colorless: 'colorless' },
  { red: 'rojo', blue: 'azul', green: 'verde', colorless: 'incoloro' },
);

export const weaponName = (f: WeaponFamily) => WEAPON_NAMES[f];
export const moveName = (m: MoveType) => MOVE_NAMES[m];
export const colorName = (c: Color) => COLOR_NAMES[c];

export function WeaponIcon({ family, ...p }: IconProps & { readonly family: WeaponFamily }) {
  return (
    <svg x={p.x} y={p.y} width={p.size} height={p.size} viewBox="0 0 24 24" role="img" aria-label={WEAPON_NAMES[family]}>
      <title>{WEAPON_NAMES[family]}</title>
      {WEAPON_PATHS[family]}
    </svg>
  );
}

export function MoveIcon({ move, ...p }: IconProps & { readonly move: MoveType }) {
  return (
    <svg x={p.x} y={p.y} width={p.size} height={p.size} viewBox="0 0 24 24" role="img" aria-label={MOVE_NAMES[move]}>
      <title>{MOVE_NAMES[move]}</title>
      {MOVE_PATHS[move]}
    </svg>
  );
}
