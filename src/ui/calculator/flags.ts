/** Las marcas del mapa que se ponen a mano ("Más del mapa"), con su nombre y su ayuda. */
import type { SituationFlag } from '../../engine';
import type { Text } from '../i18n';

export const FLAGS: readonly { flag: SituationFlag; label: Text; title: Text }[] = [
  { flag: 'transformed', label: { en: 'Transformed', es: 'Transformada' }, title: { en: 'Transformed beast unit', es: 'Unidad bestia transformada' } },
  { flag: 'acted', label: { en: 'Already acted this turn', es: 'Ya actuó este turno' }, title: { en: 'Some skills check it', es: 'Lo miran algunas skills' } },
  { flag: 'savior', label: { en: 'Savior triggered', es: 'Savior activado' }, title: { en: 'It fights in place of an ally because of its Savior skill', es: 'Combate en lugar de un aliado por su skill de Savior' } },
  { flag: 'second-combat', label: { en: 'Second combat of the turn', es: 'Segundo combate del turno' }, title: { en: 'Its second combat of that kind this turn (Goddess Bearer…)', es: 'Su segundo combate de esa clase en el turno (Goddess Bearer…)' } },
  {
    flag: 'terrain-nearby',
    label: { en: 'Special terrain nearby', es: 'Terreno especial cerca' },
    title: { en: 'There is a space with a Divine Vein, defensive terrain or difficult terrain within 2 spaces of it or of its foe', es: 'Hay una casilla con Divine Vein, defensiva o difícil a 2 casillas o menos de ella o de su rival' },
  },
  { flag: 'own-divine-vein', label: { en: 'On a Divine Vein from its team', es: 'Sobre una Divine Vein de su equipo' }, title: { en: 'The Human Heart', es: 'The Human Heart' } },
  { flag: 'style', label: { en: 'Uses its Style', es: 'Usa su Style' }, title: { en: 'Turns on what its skills say about the Style; if it attacks from farther away, also set the distance above', es: 'Activa lo que sus skills dicen del Style; si ataca desde más lejos, pon también la distancia arriba' } },
  { flag: 'cadenza', label: { en: 'It is its Cadenza', es: 'Es su Cadenza' }, title: { en: 'It attacks again after its combat: its area-of-effect Special does not trigger', es: 'Ataca otra vez después de su combate: no activa su Special de área' } },
  {
    flag: 'out-of-area',
    label: { en: 'Outside the area-of-effect Special', es: 'Fuera del Special de área' },
    title: { en: 'It came in through Savior and was not in the area of the area-of-effect Special: it reaches combat without that damage', es: 'Entró por Savior y no estaba en la zona del Special de área: llega al combate sin ese daño' },
  },
  { flag: 'fought', label: { en: 'Already fought this turn', es: 'Ya combatió este turno' }, title: { en: 'It already took part in another combat this turn', es: 'Ya participó en otro combate en este turno' } },
  { flag: 'team-fought', label: { en: 'Its team already fought this turn', es: 'Su equipo ya combatió este turno' }, title: { en: 'It or an ally already fought this turn', es: 'Ella o un aliado ya combatieron en este turno' } },
  { flag: 'team-fought-twice', label: { en: 'Its team already fought twice', es: 'Su equipo ya hizo dos combates' }, title: { en: 'Its team has already fought two or more times this turn', es: 'En este turno su equipo ya combatió dos veces o más' } },
  { flag: 'foe-in-line', label: { en: 'Foe in a straight line', es: 'Rival en línea recta' }, title: { en: 'Its foe is in the same row or column', es: 'Su rival está en la misma fila o columna' } },
  { flag: 'foe-in-3-lines', label: { en: 'Foe in its 3 rows or columns', es: 'Rival en sus 3 filas o columnas' }, title: { en: 'Its foe is in the 3 rows or the 3 columns centered on it: it only matters 4 or more spaces away', es: 'Su rival está en las 3 filas o las 3 columnas centradas en ella: solo importa a 4 casillas o más' } },
  { flag: 'fought-before', label: { en: 'Already fought in another turn', es: 'Ya combatió en otro turno' }, title: { en: 'It already fought in an earlier turn on this map (Pure Obsession)', es: 'Ya combatió en un turno anterior de este mapa (Pure Obsession)' } },
  { flag: 'area-hit', label: { en: 'Hit by an area-of-effect Special', es: 'Le alcanzó un Special de área' }, title: { en: 'In this turn, in another combat (Decisive Strike); the one that triggers in this combat already counts by itself', es: 'En este turno, en otro combate (Decisive Strike); el que se activa en este combate ya cuenta solo' } },
  {
    flag: 'turn-effect-used',
    label: { en: 'Already used its “once per turn” effect', es: 'Ya gastó su efecto de "una vez por turno"' },
    title: { en: 'Emblem Roy’s survival with 1 HP, the All for One reduction for an ally, the 1-damage cap from Goddess of Fate (this one, for the whole team)…', es: 'Sobrevivir con 1 HP de Emblem Roy, la reducción de All for One a un aliado, el tope de 1 de daño de Goddess of Fate (este, de todo el equipo)…' },
  },
  {
    flag: 'map-effect-used',
    label: { en: 'Used its “once per map” effect', es: 'Gastó su «una vez por mapa»' },
    title: { en: 'Its once-per-map survival with 1 HP was already used on this map (Emblem’s Miracle and similar)', es: "Ya se usó en este mapa su efecto de sobrevivir con 1 HP una vez por mapa (Emblem's Miracle y parecidos)" },
  },
  { flag: 'partner-in-team', label: { en: 'Its support partner is on the team', es: 'Su pareja de apoyo está en el equipo' }, title: { en: 'Even if it has already fallen (Bond Blast)', es: 'Aunque ya haya caído (Bond Blast)' } },
  { flag: 'team-lost', label: { en: 'Someone on its team fell this turn', es: 'Cayó alguien de su equipo este turno' }, title: { en: 'In the current turn (phase) (Fell Barrier)', es: 'En el turno (fase) actual (Fell Barrier)' } },
  { flag: 'team-lost-twice', label: { en: 'Two or more fell this turn', es: 'Cayeron dos o más este turno' }, title: { en: 'On its team, in the current turn (phase); also check “Someone on its team fell…”', es: 'De su equipo, en el turno (fase) actual; marca también «Cayó alguien…»' } },
  { flag: 'team-lost-before', label: { en: 'Someone fell in another turn', es: 'Cayó alguien en otro turno' }, title: { en: 'On its team, in an earlier turn', es: 'De su equipo, en un turno anterior' } },
  {
    flag: 'ally-pair-nearby',
    label: { en: 'Pair of allies nearby', es: 'Pareja de aliados cerca' },
    title: { en: 'Within 3 spaces there are two allies who are support partners with each other', es: 'A 3 casillas o menos hay dos aliados que son pareja de apoyo entre sí' },
  },
  { flag: 'ally-pair', label: { en: 'Pair of allies on the team', es: 'Pareja de aliados en el equipo' }, title: { en: 'On the team there are two allies who are support partners with each other', es: 'En el equipo hay dos aliados que son pareja de apoyo entre sí' } },
  { flag: 's-plus-pair', label: { en: 'S+ rank support pair', es: 'Pareja de apoyo de rango S+' }, title: { en: 'There is an S+ rank support pair on the map', es: 'Hay en el mapa una pareja de apoyo de rango S+' } },
];
