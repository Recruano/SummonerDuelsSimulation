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

/** Los de arma son figuras rellenas: en pequeño se distinguen mejor que las líneas. */
const SOLID = { fill: 'currentColor', stroke: 'none' } as const;
const line = (width: number) => ({ ...STROKE, 'stroke-width': width });

const WEAPON_PATHS: Readonly<Record<WeaponFamily, JSX.Element>> = {
  // Hoja ancha, guarda y pomo.
  sword: (
    <g {...SOLID} transform="translate(12 12) scale(1.1) rotate(45)">
      <path d="M0 -13.5L2.6 -9.8V2H-2.6V-9.8Z" />
      <path d="M-6 2.2H6V4.8H-6Z" />
      <path d="M-1.2 4.8H1.2V9.4H-1.2Z" />
      <circle cx="0" cy="10.8" r="2" />
    </g>
  ),
  // Punta en rombo y asta larga.
  lance: (
    <g {...SOLID} transform="translate(12.2 11.8) scale(1.02) rotate(45)">
      <path d="M0 -15L3.8 -7L1.6 -2.4H-1.6L-3.8 -7Z" />
      <path d="M-3.6 -1.6H3.6V0.4H-3.6Z" />
      <path d="M-1 0H1V14.5H-1Z" />
    </g>
  ),
  // Filo grande a un lado y pico al otro.
  axe: (
    <g {...SOLID} transform="translate(10.1 12) scale(0.96) rotate(32)">
      <path d="M-1.8 -12.4H0.8V13H-1.8Z" />
      <path d="M0.5 -8.2Q4.6 -8.6 6.6 -12.8Q12 -4.6 6.6 3.6Q4.6 -0.6 0.5 -1Z" />
      <path d="M-1.4 -7.4L-6.6 -4.6L-1.4 -1.8Z" />
    </g>
  ),
  // Tapa con una estrella y el canto de las hojas.
  tome: (
    <path
      {...SOLID}
      fill-rule="evenodd"
      d="M6.4 1.8H20V22.2H6.4Q4 22.2 4 19.8V4.2Q4 1.8 6.4 1.8ZM12.6 4.6L14 8.7L18 10.1L14 11.5L12.6 15.6L11.2 11.5L7.2 10.1L11.2 8.7ZM6.6 18.2Q5.8 18.2 5.8 19.3Q5.8 20.4 6.6 20.4H18.2V18.2Z"
    />
  ),
  // Tensado y con flecha.
  bow: (
    <g transform="translate(13.4 10.6) scale(1.02) rotate(-45)">
      <path {...line(2.8)} d="M-4 -11.2C-2 -8.8 4.5 -7 4.5 0C4.5 7 -2 8.8 -4 11.2" />
      <path {...line(1.3)} d="M-4 -11.2L-7.4 0L-4 11.2" />
      <path {...line(1.8)} d="M-7.4 0H8.5" />
      <path {...SOLID} d="M13.2 0L7.6 -3.2V3.2Z" />
    </g>
  ),
  // Hoja corta y curva, con una argolla.
  dagger: (
    <g transform="translate(13 11.8) scale(1.1) rotate(45)">
      <path {...SOLID} d="M-1.4 -11.6Q5.6 -7 3 1H-2.8Q-0.6 -5.4 -1.4 -11.6Z" />
      <path {...SOLID} d="M-5.2 0.8H5.2V3H-5.2Z" />
      <path {...SOLID} d="M-1.1 3H1.1V6.6H-1.1Z" />
      <circle {...line(1.9)} cx="0" cy="8.8" r="2.3" />
    </g>
  ),
  // Remate abierto con una esfera.
  staff: (
    <g transform="translate(11.1 12.5) scale(0.9) rotate(38)">
      <path {...SOLID} d="M-1.1 -1H1.1V14H-1.1Z" />
      <path {...SOLID} d="M-3.8 -0.8H3.8V1.4H-3.8Z" />
      <path {...line(2.2)} d="M-2.6 -1.6Q-6.6 -4 -5.6 -8.4Q-5 -11 -3 -12.6M2.6 -1.6Q6.6 -4 5.6 -8.4Q5 -11 3 -12.6" />
      <circle {...SOLID} cx="0" cy="-7" r="2.9" />
    </g>
  ),
  // Llama.
  breath: (
    <path
      {...SOLID}
      fill-rule="evenodd"
      d="M12.4 1C13 5.4 19.6 8 19.6 15C19.6 19.6 16.4 23 12 23C7.6 23 4.4 19.8 4.4 15.4C4.4 12 6 9.8 7.4 7.8C7.8 9.6 8.6 10.6 9.6 11C9.2 7 10 3.6 12.4 1ZM12.3 12.4C12.4 14.6 9 15.4 9 18C9 19.8 10.3 21 12 21C13.8 21 15 19.8 15 18C15 15.6 13 14.8 12.3 12.4Z"
    />
  ),
  // Huella.
  beast: (
    <g {...SOLID}>
      <path d="M12 11C15 11 18.4 15.2 18.4 18.4C18.4 21 16.4 22 14.6 21.4Q12 20.6 9.4 21.4C7.6 22 5.6 21 5.6 18.4C5.6 15.2 9 11 12 11Z" />
      <ellipse cx="4" cy="11.6" rx="2.1" ry="3" transform="rotate(-24 4 11.6)" />
      <ellipse cx="8.8" cy="5.8" rx="2.3" ry="3.5" transform="rotate(-8 8.8 5.8)" />
      <ellipse cx="15.2" cy="5.8" rx="2.3" ry="3.5" transform="rotate(8 15.2 5.8)" />
      <ellipse cx="20" cy="11.6" rx="2.1" ry="3" transform="rotate(24 20 11.6)" />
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

const SEQUENCE_PATHS = {
  // Estrella de cuatro puntas en un círculo.
  special: (
    <>
      <circle cx="12" cy="12" r="10.5" fill="#7a4fc4" stroke="#d9c6ff" stroke-width="1.5" />
      <path d="M12 3.6L14.1 9.9L20.4 12L14.1 14.1L12 20.4L9.9 14.1L3.6 12L9.9 9.9Z" fill="#fff" />
    </>
  ),
  // Dos espadas cruzadas.
  swords: (
    <g {...line(2.4)} stroke="#e9ecf3">
      <path d="M4 3L17.5 16.5M20 3L6.5 16.5" />
      <path d="M14.4 19.6L20.6 13.4M9.6 19.6L3.4 13.4M18.4 17.4L21 20M5.6 17.4L3 20" />
    </g>
  ),
  flame: <g style={{ color: '#ff9a3c' }}>{WEAPON_PATHS.breath}</g>,
  // Una cruz.
  heal: (
    <>
      <circle cx="12" cy="12" r="10.5" fill="#2f8f57" stroke="#bff0d2" stroke-width="1.5" />
      <path d="M10 5.6H14V10H18.4V14H14V18.4H10V14H5.6V10H10Z" fill="#fff" />
    </>
  ),
} as const;

/** Qué clase de paso es, en la fila «Sequence». */
export function SequenceIcon({ kind }: { readonly kind: keyof typeof SEQUENCE_PATHS }) {
  return (
    <svg class="sequence-icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      {SEQUENCE_PATHS[kind]}
    </svg>
  );
}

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
