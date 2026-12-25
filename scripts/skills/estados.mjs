/** Lista los ids de data/statuses.json: node scripts/skills/estados.mjs [palabra] */
import { readData } from './texto.mjs';
const word = (process.argv[2] ?? '').toLowerCase();
for (const s of readData('statuses.json')) if (`${s.id} ${s.name}`.toLowerCase().includes(word)) console.log(`${s.id} (${s.kind}) ${s.name}`);
