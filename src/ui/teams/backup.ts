/**
 * La copia de seguridad: un archivo con todos los equipos y los héroes guardados, tal
 * como están en el navegador. Sin DOM (se prueba en tests/ui/heroes.test.ts).
 *
 * { version: 1, teams: [...], heroes: [...] }. Las copias de antes de «Mis héroes» no
 * llevan `heroes`, y se leen igual.
 */
import { isObj } from './readTeam';
import { teamShelf } from './savedTeams';
import type { Entries } from './shelf';

/** Algo más de lo que cabe en el navegador (unos 5 MB): ninguna copia de esta página ocupa tanto. */
export const MAX_BACKUP_BYTES = 6_000_000;

export interface Backup {
  readonly teams: Entries;
  readonly heroes: Entries;
}

export const writeBackup = ({ teams, heroes }: Backup): string => JSON.stringify({ version: 1, teams, heroes });

/** 'broken': no es una copia. 'newer': de una versión posterior de la página. */
export function readBackup(text: string): Backup | 'broken' | 'newer' {
  const opened = teamShelf.open(text);
  if (opened.status !== 'ready') return opened.status;
  const saved: unknown = JSON.parse(text);
  const heroes = isObj(saved) ? (saved.heroes ?? []) : [];
  return Array.isArray(heroes) ? { teams: opened.entries, heroes } : 'broken';
}
