/** Un ajuste de sí o no de la página: se recuerda en el navegador y vale para todos los sitios que lo usan. */
import { useEffect, useState } from 'preact/hooks';
import { readStorage, writeStorage } from './storage';

export interface Setting {
  readonly get: () => boolean;
  readonly set: (next: boolean) => void;
  /** Avisa de cada cambio. Devuelve cómo dejar de escuchar. */
  readonly onChange: (listener: () => void) => () => void;
  /** Su valor, para un componente: se vuelve a pintar cuando cambia. */
  readonly use: () => boolean;
}

/** `initial` vale mientras no se elija nada. */
export function setting(key: string, initial: boolean): Setting {
  const saved = readStorage(key);
  let current = saved === 'true' || saved === 'false' ? saved === 'true' : initial;
  const listeners = new Set<() => void>();
  const get = () => current;
  const onChange = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    get,
    onChange,
    set: (next) => {
      if (next === current) return;
      current = next;
      writeStorage(key, next);
      for (const listener of listeners) listener();
    },
    use: () => {
      const [now, setNow] = useState(get);
      useEffect(() => onChange(() => setNow(get())), []);
      return now;
    },
  };
}
