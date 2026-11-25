/* 活断層マップの画面。data/faults.json の断層を GeoJSON の線にして、
   MapLibre GL JS で OpenFreeMap の地図に重ねる。線か一覧を押すと吹き出しを出す */
(function () {
  'use strict';
  var STYLE = 'https://tiles.openfreemap.org/styles/positron';
  var $ = function (id) {
    return document.getElementById(id);
  };
  var D = null,
    map = null,
    popup = null,
    groupColor = {},
    on = {};

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function fail(msg) {
    $('status').textContent = msg;
    $('status').hidden = false;
  }
  function byId(id) {
    return D.faults.filter(function (f) {
      return f.id === id;
    })[0];
  }

  function geojson() {
    return {
      type: 'FeatureCollection',
      features: D.faults.map(function (f) {
        return {
          type: 'Feature',
          properties: { id: f.id, group: f.group, color: groupColor[f.group] },
          geometry: { type: 'LineString', coordinates: f.line }
        };
      })
    };
  }

  /* 選んだ断層を目立たせ、吹き出しと一覧の印を合わせる */
  function select(id, lngLat, fly) {
    var f = byId(id);
    if (!f) return;
    if (popup) popup.remove();
    map.setFilter('fault-selected', ['==', ['get', 'id'], id]);
    if (fly) {
      var b = f.line.reduce(function (bb, c) {
        return bb.extend(c);
      }, new maplibregl.LngLatBounds(f.line[0], f.line[0]));
      map.fitBounds(b, { padding: 80, maxZoom: 9.5, duration: 900 });
    }
    var box = el('div', 'pop');
    box.append(el('h3', '', f.name), el('p', 'area', f.area));
    if (f.quake) box.appendChild(el('p', 'q', f.quake));
    box.appendChild(el('p', '', f.text));
    popup = new maplibregl.Popup({ maxWidth: '300px', focusAfterOpen: false })
      .setLngLat(lngLat || f.line[Math.floor(f.line.length / 2)])
      .setDOMContent(box)
      .addTo(map);
    popup.on('close', function () {
      map.setFilter('fault-selected', ['==', ['get', 'id'], '']);
      mark('');
    });
    mark(id);
  }
  function mark(id) {
    document.querySelectorAll('.item').forEach(function (b) {
      b.setAttribute('aria-current', String(b.dataset.id === id));
    });
  }

  /* 種類での絞り込み */
  function applyFilter() {
    var groups = D.groups
      .filter(function (g) {
        return on[g.id];
      })
      .map(function (g) {
        return g.id;
      });
    var f = ['in', ['get', 'group'], ['literal', groups]];
    ['fault-casing', 'fault-line', 'fault-hit'].forEach(function (l) {
      if (map.getLayer(l)) map.setFilter(l, f);
    });
    document.querySelectorAll('.item').forEach(function (b) {
      b.parentNode.hidden = !on[b.dataset.group];
    });
  }

  function renderSide() {
    var fb = $('filters');
    D.groups.forEach(function (g) {
      on[g.id] = true;
      var b = el('button', 'chip');
      b.type = 'button';
      b.style.setProperty('--c', g.color);
      b.setAttribute('aria-pressed', 'true');
      b.append(el('span', 'swatch'), document.createTextNode(g.name));
      b.addEventListener('click', function () {
        on[g.id] = !on[g.id];
        b.setAttribute('aria-pressed', String(on[g.id]));
        applyFilter();
      });
      fb.appendChild(b);
    });

    var list = $('list');
    D.faults.forEach(function (f) {
      var b = el('button', 'item');
      b.type = 'button';
      b.dataset.id = f.id;
      b.dataset.group = f.group;
      b.style.setProperty('--c', groupColor[f.group]);
      b.append(el('b', '', f.name), el('small', '', f.area));
      if (f.quake) b.appendChild(el('small', 'q', f.quake));
      b.addEventListener('click', function () {
        if (!map || !map.getLayer('fault-line')) return;
        select(f.id, null, true);
        if (innerWidth < 900) $('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      var li = el('li');
      li.appendChild(b);
      list.appendChild(li);
    });

    $('note').textContent = D.note;
    D.links.forEach(function (l) {
      var a = el('a', '', l.name);
      a.href = l.url;
      a.target = '_blank';
      a.rel = 'noopener';
      var li = el('li');
      li.appendChild(a);
      $('links').appendChild(li);
    });
  }

  function initMap() {
    if (!window.maplibregl) {
      fail('地図の部品(MapLibre GL JS)を読み込めませんでした。インターネットにつながっているか確かめてください。');
      return;
    }
    map = new maplibregl.Map({
      container: 'map',
      style: STYLE,
      center: [136.8, 35.6],
      zoom: innerWidth < 600 ? 4.1 : 4.8,
      minZoom: 3.5,
      maxZoom: 14,
      cooperativeGestures: innerWidth < 900
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.on('error', function (e) {
      if (!map.isStyleLoaded()) fail('地図(OpenFreeMap)を読み込めませんでした。時間をおいて開き直してください。');
      console.warn(e && e.error);
    });
    map.on('load', function () {
      $('status').hidden = true;
      map.addSource('faults', { type: 'geojson', data: geojson() });
      map.addLayer({
        id: 'fault-casing',
        type: 'line',
        source: 'faults',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 5, 10, 10] }
      });
      map.addLayer({
        id: 'fault-selected',
        type: 'line',
        source: 'faults',
        filter: ['==', ['get', 'id'], ''],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-opacity': 0.3,
          'line-width': ['interpolate', ['linear'], ['zoom'], 4, 14, 10, 24]
        }
      });
      map.addLayer({
        id: 'fault-line',
        type: 'line',
        source: 'faults',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 4, 3, 10, 6]
        }
      });
      /* 指でも押しやすいように、見えない太い線で押せる範囲を広げる */
      map.addLayer({
        id: 'fault-hit',
        type: 'line',
        source: 'faults',
        paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 22 }
      });
      map.on('click', 'fault-hit', function (e) {
        select(e.features[0].properties.id, e.lngLat, false);
      });
      map.on('mouseenter', 'fault-hit', function () {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'fault-hit', function () {
        map.getCanvas().style.cursor = '';
      });
      applyFilter();
    });
  }

  fetch('data/faults.json')
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (data) {
      D = data;
      D.groups.forEach(function (g) {
        groupColor[g.id] = g.color;
      });
      $('intro').textContent = D.intro;
      renderSide();
      initMap();
    })
    .catch(function () {
      fail('データ(data/faults.json)を読み込めませんでした。https で配信したページで開いてください。');
    });
})();
