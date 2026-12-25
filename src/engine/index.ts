/**
 * API pública del motor de batalla.
 *
 * Reglas del motor:
 * - Funciones puras y deterministas: mismos datos de entrada → mismo resultado.
 * - Sin APIs del navegador ni de Node (lo comprueba tsconfig.engine.json).
 * - Solo importa archivos de src/engine/ (lo comprueba tests/engine/architecture.test.ts).
 */

/** Versión del formato de datos que entiende el motor. */
export const ENGINE_DATA_VERSION = 1;

export * from './types';
export * from './map/format';
export * from './weapons';
export * from './stats';
export * from './damage';
export * from './triangle';
export * from './trace';
export * from './combat/order';
export * from './combat/specials';
export * from './combat/simulate';
export * from './combat/modifiers';
export * from './skills/conditions';
export { evaluateAmount, evaluateAmountHundredths, percentOf } from './skills/amount';
export * from './skills/resolve';
export * from './battle';
export * from './map/board';
export * from './map/movement';
export * from './map/range';
export * from './map/match';
export * from './map/area';
export * from './map/savior';
export * from './map/situation';
export * from './map/aftermath';
