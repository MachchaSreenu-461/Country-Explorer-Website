# Country Explorer
Frontend Developer project. Explore countries (flag, capital, population, currency, languages) on an interactive world map, and compare two countries side by side.

**Tech:** HTML, CSS, JavaScript, Leaflet.js (bundled in lib/), REST Countries API

**Run:** open `index.html` (VS Code Live Server or double-click). Data comes from the REST Countries API; if it cannot be reached, built-in data (data/countries.js, flags/) is used automatically.
The world map is drawn from bundled country outlines (data/world.js), so no map tile server or API key is used.
