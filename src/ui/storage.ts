/** Guardar y leer en el navegador. Sin almacenamiento (modo privado, etc.) la página sigue funcionando. */
export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Dice si se pudo: falla en algunos modos privados y cuando no queda sitio. */
export function writeStorage(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
