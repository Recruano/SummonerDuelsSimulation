import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENGINE_DIR = join(ROOT, 'src', 'engine');

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listSourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

// Captura los destinos de: import ... from 'x', export ... from 'x', import 'x', import('x')
const IMPORT_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;

function importsOf(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(IMPORT_RE)].map((m) => m[1]!);
}

describe('arquitectura del motor', () => {
  const files = listSourceFiles(ENGINE_DIR);

  it('tiene archivos fuente', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files.map((f) => [relative(ROOT, f), f]))(
    '%s solo importa archivos del propio motor',
    (_name, file) => {
      for (const spec of importsOf(file)) {
        // Nada de paquetes externos (ni preact, ni node:fs, etc.).
        expect(spec.startsWith('.'), `importa el paquete "${spec}"`).toBe(true);
        // Nada fuera de src/engine (ni ui, ni data).
        const target = resolve(dirname(file), spec);
        expect(
          target === ENGINE_DIR || target.startsWith(ENGINE_DIR + sep),
          `importa "${spec}", que está fuera de src/engine`,
        ).toBe(true);
      }
    },
  );
});
