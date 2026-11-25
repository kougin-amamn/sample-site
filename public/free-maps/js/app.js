/* 無料で使える地図くらべの画面。data/maps.json の地図を、
   Leaflet(地理院タイル・OpenStreetMap)、MapLibre GL JS(OpenFreeMap)、iframe(Google マップ)で表示する。
   見ている場所(緯度・経度・ズーム)は view に持ち、地図を切り替えても引き継ぐ。
   ズームは Leaflet の値でそろえ、MapLibre ではタイルの大きさの違いで 1 小さくする */
(function () {
  'use strict';
  var $ = function (id) {
    return document.getElementById(id);
  };
  var D = null,
    view = null,
    cur = { provider: null, layer: null },
    leaflet = null,
    tileLayer = null,
    ml = null,
    mlStyle = '';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function providerById(id) {
    return D.providers.filter(function (p) {
      return p.id === id;
    })[0];
  }
  function showError(msg) {
    $('mapError').textContent = msg;
    $('mapError').hidden = !msg;
  }

  /* いま表示している地図から、見ている場所を view に写す */
  function saveView() {
    if (cur.provider && cur.provider.engine === 'leaflet' && leaflet) {
      var c = leaflet.getCenter();
      view = { lat: c.lat, lng: c.lng, zoom: leaflet.getZoom() };
    } else if (cur.provider && cur.provider.engine === 'maplibre' && ml) {
      var m = ml.getCenter();
      view = { lat: m.lat, lng: m.lng, zoom: ml.getZoom() + 1 };
    }
  }

  function showLeaflet(p, layer) {
    if (!window.L) return showError('地図の部品(Leaflet)を読み込めませんでした。');
    $('leafletMap').hidden = false;
    if (!leaflet) {
      leaflet = L.map('leafletMap', { zoomControl: true }).setView([view.lat, view.lng], Math.round(view.zoom));
      L.control.scale({ imperial: false }).addTo(leaflet);
    } else {
      leaflet.invalidateSize();
      leaflet.setView([view.lat, view.lng], Math.round(view.zoom), { animate: false });
    }
    if (tileLayer) leaflet.removeLayer(tileLayer);
    tileLayer = L.tileLayer(layer.url, {
      attribution: p.attribution,
      minZoom: layer.minZoom,
      maxZoom: 18,
      maxNativeZoom: layer.maxNativeZoom
    }).addTo(leaflet);
    leaflet.setMinZoom(layer.minZoom);
  }

  function showMapLibre(layer) {
    if (!window.maplibregl) return showError('地図の部品(MapLibre GL JS)を読み込めませんでした。');
    $('maplibreMap').hidden = false;
    var center = [view.lng, view.lat],
      zoom = Math.max(0, view.zoom - 1);
    if (!ml) {
      ml = new maplibregl.Map({
        container: 'maplibreMap',
        style: layer.url,
        center: center,
        zoom: zoom,
        maxZoom: 18,
        cooperativeGestures: innerWidth < 900
      });
      ml.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
      ml.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
      ml.on('error', function () {
        if (!ml.isStyleLoaded()) showError('地図(OpenFreeMap)を読み込めませんでした。');
      });
    } else {
      ml.resize();
      ml.jumpTo({ center: center, zoom: zoom });
      if (mlStyle !== layer.url) ml.setStyle(layer.url);
    }
    mlStyle = layer.url;
    /* Liberty は建物が立体なので、少し傾けて見せる */
    ml.easeTo({ pitch: layer.id === 'liberty' && zoom >= 13 ? 50 : 0, duration: 0 });
  }

  function showFrame(layer) {
    var f = $('frameMap');
    f.hidden = false;
    f.src = layer.url
      .replace('{lat}', view.lat.toFixed(5))
      .replace('{lng}', view.lng.toFixed(5))
      .replace('{zoom}', Math.round(view.zoom));
  }

  function show(providerId, layerId) {
    saveView();
    var p = providerById(providerId),
      layer =
        p.layers.filter(function (l) {
          return l.id === layerId;
        })[0] || p.layers[0];
    cur = { provider: p, layer: layer };
    showError('');
    ['leafletMap', 'maplibreMap', 'frameMap'].forEach(function (id) {
      $(id).hidden = true;
    });
    if (p.engine === 'leaflet') showLeaflet(p, layer);
    else if (p.engine === 'maplibre') showMapLibre(layer);
    else showFrame(layer);

    document.querySelectorAll('.tab').forEach(function (t) {
      t.setAttribute('aria-selected', String(t.dataset.id === p.id));
    });
    var box = $('layers');
    box.textContent = '';
    p.layers.forEach(function (l) {
      var b = el('button', 'btn', l.name);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(l.id === layer.id));
      b.addEventListener('click', function () {
        show(p.id, l.id);
      });
      box.appendChild(b);
    });
    box.hidden = p.layers.length < 2;
    $('layerDesc').textContent = p.name + ' / ' + layer.name + ':' + layer.desc;
  }

  function goTo(pl) {
    view = { lat: pl.lat, lng: pl.lng, zoom: pl.zoom };
    var e = cur.provider.engine;
    if (e === 'leaflet') leaflet.setView([pl.lat, pl.lng], pl.zoom);
    else if (e === 'maplibre' && ml) ml.flyTo({ center: [pl.lng, pl.lat], zoom: pl.zoom - 1 });
    else showFrame(cur.layer);
  }

  function render() {
    D.providers.forEach(function (p) {
      var t = el('button', 'tab', p.name);
      t.type = 'button';
      t.setAttribute('role', 'tab');
      t.dataset.id = p.id;
      t.addEventListener('click', function () {
        show(p.id);
      });
      $('tabs').appendChild(t);

      var tr = el('tr');
      tr.append(el('th', '', p.name), el('td', '', p.lib), el('td', '', p.key), el('td', '', p.terms), el('td', '', p.good));
      $('compare').appendChild(tr);
    });
    D.places.forEach(function (pl) {
      var b = el('button', 'btn', pl.name);
      b.type = 'button';
      b.addEventListener('click', function () {
        goTo(pl);
      });
      $('places').appendChild(b);
    });
    $('note').textContent = D.note;
  }

  fetch('data/maps.json')
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (data) {
      D = data;
      var p0 = D.places[0];
      view = { lat: p0.lat, lng: p0.lng, zoom: p0.zoom };
      $('intro').textContent = D.intro;
      render();
      $('app').hidden = false;
      $('status').hidden = true;
      show(D.providers[0].id);
    })
    .catch(function () {
      $('status').textContent = 'データ(data/maps.json)を読み込めませんでした。https で配信したページで開いてください。';
    });
})();
