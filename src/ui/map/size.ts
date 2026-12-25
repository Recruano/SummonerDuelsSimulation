/** Las medidas del dibujo del tablero: las usan el SVG y los canvas de las animaciones. */
import { BOARD_COLUMNS, BOARD_ROW_COUNT } from '../../engine';

export const TILE = 60;
export const BOARD_WIDTH = TILE * BOARD_COLUMNS.length;
export const BOARD_HEIGHT = TILE * BOARD_ROW_COUNT;
