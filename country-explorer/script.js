window.onload = function () {
  const map = L.map('map', { minZoom: 1, maxZoom: 8, worldCopyJump: true }).setView([20, 0], 2);

  // Colours: 1st searched country = orange, 2nd (comparison) = purple
  const COLORS = [
    { stroke: '#e0531f', fill: '#ffd9c2' },
    { stroke: '#6d28d9', fill: '#ddd0ff' }
  ];
  const landStyle = { color: '#b9b3a8', weight: 0.7, fillColor: '#f2efe9', fillOpacity: 1 };

  // ---------- World map drawn from bundled country outlines (data/world.js) ----------
  // No tile server and no API key: works offline and from file://
  const countries = [];        // { name, w, layer, marker, normalIcon }
  const byId = {};             // ISO numeric code (ccn3) -> country entry
  const labelLayer = L.layerGroup().addTo(map);

  function labelIcon(name, extraClass) {
    return L.divIcon({
      className: 'country-label ' + (extraClass || ''),
      html: '<span>' + name + '</span>',
      iconSize: [0, 0]
    });
  }

  const worldLayer = L.geoJSON(WORLD_GEOJSON, {
    style: landStyle,
    onEachFeature: function (feature, layer) {
      const p = feature.properties;
      const entry = {
        name: p.name,
        w: p.w,
        picked: false,
        layer: layer,
        normalIcon: labelIcon(p.name),
        marker: L.marker([p.lat, p.lng], {
          icon: labelIcon(p.name),
          interactive: false,
          keyboard: false
        })
      };
      countries.push(entry);
      if (feature.id !== undefined) byId[feature.id] = entry;
      layer.bindTooltip(p.name, { sticky: true });
    }
  }).addTo(map);

  // Show a country name only when its shape is big enough for the text at this zoom
  function updateLabels() {
    const z = map.getZoom();
    countries.forEach(c => {
      const widthPx = (c.w / 360) * 256 * Math.pow(2, z);
      const fits = widthPx > c.name.length * 5.6 + 8;
      const visible = c.picked || fits;
      if (visible && !labelLayer.hasLayer(c.marker)) labelLayer.addLayer(c.marker);
      if (!visible && labelLayer.hasLayer(c.marker)) labelLayer.removeLayer(c.marker);
    });
  }
  map.on('zoomend', updateLabels);
  updateLabels();

  function resetHighlights() {
    countries.forEach(c => {
      c.picked = false;
      c.layer.setStyle(landStyle);
      c.marker.setIcon(c.normalIcon);
    });
  }

  function highlight(entry, idx) {
    entry.picked = true;
    entry.layer.setStyle({
      color: COLORS[idx].stroke,
      weight: 1.8,
      fillColor: COLORS[idx].fill,
      fillOpacity: 1
    });
    entry.layer.bringToFront();
    entry.marker.setIcon(labelIcon(entry.name, 'picked picked' + idx));
  }

  // ---------- Search ----------
  const markerGroup = L.layerGroup().addTo(map);
  const pickedLayers = [];

  ['countryInput1', 'countryInput2'].forEach(id =>
    document.getElementById(id).addEventListener('keydown', e => {
      if (e.key === 'Enter') window.searchCountries();
    })
  );

  window.searchCountries = function () {
    const c1 = document.getElementById('countryInput1').value.trim();
    const c2 = document.getElementById('countryInput2').value.trim();

    if (!c1) return alert('Please enter at least one country name.');

    document.getElementById('countryInfo').innerHTML = '';
    document.getElementById('notice').textContent = '';
    markerGroup.clearLayers();
    pickedLayers.length = 0;
    resetHighlights();
    updateLabels();

    fetchCountry(c1, 0);
    if (c2) fetchCountry(c2, 1);
  };

  // ---------- Data: live REST Countries API first, built-in data as a fallback ----------
  const normText = t => String(t).toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

  function fetchFromApi(name) {
    const base = 'https://restcountries.com/v3.1/name/';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const get = url => fetch(url, { signal: ctrl.signal });

    return get(base + encodeURIComponent(name) + '?fullText=true')
      .then(res => {
        if (res.ok) return res.json();
        return get(base + encodeURIComponent(name)).then(r => {
          if (!r.ok) throw new Error('API status ' + r.status);
          return r.json();
        });
      })
      .then(data => {
        if (!Array.isArray(data) || data.length === 0) throw new Error('Not found');
        const lower = name.toLowerCase();
        const exact = data.find(item => item.name &&
          ((item.name.common && item.name.common.toLowerCase() === lower) ||
           (item.name.official && item.name.official.toLowerCase() === lower)));
        return exact || data[0];
      })
      .finally(() => clearTimeout(timer));
  }

  function findLocal(name) {
    const q = normText(name);
    if (!q) return null;
    let hit = COUNTRIES_DATA.find(c =>
      [c.name.common, c.name.official, c.cca2, c.cca3, ...(c.alt || [])].some(n => normText(n) === q));
    if (!hit && q.length >= 3) {
      hit = COUNTRIES_DATA.find(c => normText(c.name.common).startsWith(q)) ||
            COUNTRIES_DATA.find(c => normText(c.name.common).includes(q));
    }
    if (!hit) return null;
    return Object.assign({}, hit, {
      population: hit.population,
      flags: { png: hit.flagFile }
    });
  }

  function fetchCountry(name, idx) {
    if (!name) return;

    fetchFromApi(name)
      .then(country => renderCountry(country, idx))
      .catch(err => {
        console.warn('REST Countries API failed, using built-in data:', err);
        const local = findLocal(name);
        if (local) {
          // only say "not reachable" for real connection/server problems, not for a plain 404
          const notFound = /404|Not found/.test(err.message);
          document.getElementById('notice').textContent = notFound
            ? ''
            : 'Live API not reachable - showing built-in country data.';
          renderCountry(local, idx);
        } else {
          alert('Country not found. Check spelling or try the full official name (e.g. "United States of America").');
        }
      });
  }

  function renderCountry(country, idx) {
    const info = document.getElementById('countryInfo');
    const card = document.createElement('div');
    card.className = 'country-card';
    card.style.order = idx;                                   // keep search order
    card.style.borderTop = '5px solid ' + COLORS[idx].stroke; // same colour as on the map

    const commonName = country?.name?.common ?? 'Unknown';
    const capital = Array.isArray(country?.capital)
      ? country.capital.join(', ')
      : (country?.capital ?? 'N/A');
    const population = country?.population
      ? country.population.toLocaleString('en-IN')
      : 'N/A';
    const currencies = country?.currencies
      ? Object.keys(country.currencies).join(', ')
      : 'N/A';
    const languages = country?.languages
      ? Object.values(country.languages).join(', ')
      : 'N/A';
    const flag = country?.flags?.png ?? '';

    card.innerHTML = `
      <h3 style="margin:0 0 6px">${commonName}</h3>
      <p style="margin:4px 0"><strong>Capital:</strong> ${capital}</p>
      <p style="margin:4px 0"><strong>Population:</strong> ${population}</p>
      <p style="margin:4px 0"><strong>Currency:</strong> ${currencies}</p>
      <p style="margin:4px 0"><strong>Languages:</strong> ${languages}</p>
      ${flag ? `<img src="${flag}" alt="Flag of ${commonName}">` : ''}
    `;

    info.appendChild(card);

    // Highlight the country on the world map in its own colour
    const entry = country.ccn3 ? byId[country.ccn3] : null;
    if (entry) {
      highlight(entry, idx);
      pickedLayers.push(entry.layer);
    }

    // Marker on the capital
    if (Array.isArray(country.latlng) && country.latlng.length >= 2) {
      const lat = country.latlng[0];
      const lng = country.latlng[1];

      const marker = L.marker([lat, lng])
        .addTo(markerGroup)
        .bindPopup(`<b>${commonName}</b><br>${capital}`, { autoClose: false, closeOnClick: false });
      marker.openPopup();

      if (!entry) map.setView([lat, lng], 4);
    }

    // Zoom so that every searched country is visible
    if (pickedLayers.length) {
      const bounds = L.featureGroup(pickedLayers).getBounds();
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 5 });
    }
    updateLabels();
  }
};
