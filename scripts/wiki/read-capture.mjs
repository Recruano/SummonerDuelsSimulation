// Lee el resultado de un script del navegador: el texto JSON tal cual, o la
// salida guardada de la herramienta javascript_tool ([{ type, text }], con el
// resultado como texto JSON seguido de una nota "(captured at origin ...)").
import { readFileSync } from 'node:fs';

export function readCapture(file) {
  let value = JSON.parse(readFileSync(file, 'utf8'));
  if (Array.isArray(value) && typeof value[0] === 'object' && value[0] !== null && 'text' in value[0]) {
    const text = value[0].text;
    const note = text.lastIndexOf('\n\n(captured');
    value = JSON.parse(note >= 0 ? text.slice(0, note) : text);
  }
  if (typeof value === 'string') value = JSON.parse(value);
  return value;
}

/** "Alfaðör: Celestial King" → "alfador-celestial-king"; "Silver Sword+" → "silver-sword-plus". */
export function toId(text) {
  return text
    .replace(/\+/g, ' plus ')
    .replace(/[ðÐ]/g, 'd').replace(/[þÞ]/g, 'th').replace(/[æÆ]/g, 'ae').replace(/[øØ]/g, 'o').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['"’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
