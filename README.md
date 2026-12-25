# FEH PvP Simulator

Simulador web de batallas, hecho por fans, para practicar el modo Summoner Duels de Fire Emblem Heroes.
Tiene una calculadora 1 contra 1 y duelos completos en el mapa, con todas las unidades y skills. La página está en
inglés y en español.

## Aviso legal

Este proyecto **no tiene fines comerciales** y no está afiliado, patrocinado ni respaldado por Nintendo, Intelligent
Systems ni ninguna otra empresa relacionada con Fire Emblem Heroes. *Fire Emblem* y *Fire Emblem Heroes* son marcas de
sus respectivos dueños. El repositorio no incluye arte, sprites, música ni logos oficiales.

## Uso

**Ábrela aquí: https://recruano.github.io/SummonerDuelsSimulation/**

Funciona en el navegador, sin instalar nada.

### Para programadores

Solo si quieres cambiar el código o ejecutarla en tu PC. Requiere Node.js 22.12 o superior.

```bash
npm install
npm run dev       # servidor de desarrollo
npm test          # pruebas
npm run build     # compila el sitio estático en dist/
npm run preview   # sirve dist/ para probar la versión compilada
```

## Licencia

- **Código**: [MIT](LICENSE). Puedes usarlo, cambiarlo y compartirlo.
- **Datos** (`data/` y `tests/data/level40-wiki.json`): salen del
  [Fire Emblem Heroes Wiki](https://feheroes.fandom.com) y llevan su licencia, **CC BY-NC-SA**: hay que citar a la
  wiki y no se pueden usar con fines comerciales. Más en [data/README.md](data/README.md).
