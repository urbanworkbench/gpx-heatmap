(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var MAX_FILES = 10;
  var EXPORT_WIDTH = 1600;
  var MIN_OPACITY = 0.22;

  var PALETTES = [
    { id: 'revy', name: 'Teal & gold', gradient: { 0.15: '#1e4a45', 0.38: '#4fa898', 0.58: '#e3a842', 0.8: '#e2725b', 1: '#ffd79a' } },
    { id: 'magma', name: 'Magma', gradient: { 0.12: '#1b0c41', 0.34: '#5a1769', 0.54: '#b5367a', 0.72: '#f37b5e', 0.9: '#fec287', 1: '#fcfdbf' } },
    { id: 'viridis', name: 'Viridis', gradient: { 0.1: '#440154', 0.3: '#3f4788', 0.5: '#26828e', 0.7: '#35b779', 0.9: '#b5de2b', 1: '#fde725' } },
    { id: 'heat', name: 'Classic heat', gradient: { 0.2: '#0000d0', 0.42: '#00c8ff', 0.56: '#4dff3a', 0.72: '#ffe600', 0.88: '#ff7a00', 1: '#ff1a1a' } }
  ];
  var PALETTE_IDS = {};
  PALETTES.forEach(function (p) { PALETTE_IDS[p.id] = p; });

  var BASEMAPS = {
    dark: {
      name: 'dark canvas',
      base: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      labels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      maxNative: 16,
      bg: '#0b1512',
      attribution: 'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a> &middot; Source: Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      credit: 'Tiles \u00a9 Esri, HERE, Garmin, \u00a9 OpenStreetMap contributors'
    },
    light: {
      name: 'light canvas',
      base: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      labels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      maxNative: 16,
      bg: '#ece9e2',
      attribution: 'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a> &middot; Source: Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      credit: 'Tiles \u00a9 Esri, HERE, Garmin, \u00a9 OpenStreetMap contributors'
    },
    streets: {
      name: 'streets',
      base: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      maxNative: 19,
      bg: '#e8e3d9',
      attribution: 'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a>',
      credit: 'Tiles \u00a9 Esri, HERE, Garmin, USGS, \u00a9 OpenStreetMap contributors'
    },
    satellite: {
      name: 'satellite',
      base: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      maxNative: 19,
      bg: '#000000',
      attribution: 'Imagery &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics',
      credit: 'Imagery \u00a9 Esri, Maxar, Earthstar Geographics'
    },
    none: {
      name: 'transparent background',
      maxNative: 19,
      bg: null,
      credit: ''
    }
  };

  var files = [];
  var heatPoints = [];
  var map = null;
  var heatLayer = null;
  var tileLayers = [];
  var paletteId = 'revy';
  var basemapId = 'dark';
  var toastTimer = null;
  var tileCache = {};
  var locationOn = {};
  var locSignature = '';

  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  function one(n) { return Number(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toast(message, kind) {
    var el = $('tlToast');
    el.textContent = message;
    el.className = 'tl-toast' + (kind ? ' is-' + kind : '');
    el.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.hidden = true; }, 7000);
  }

  /* GPX parsing ----------------------------------------------------------- */

  function childText(el, tag) {
    var node = el.getElementsByTagName(tag)[0];
    return node && node.textContent ? node.textContent.trim() : '';
  }

  function readPoints(nodes) {
    var pts = [];
    for (var i = 0; i < nodes.length; i++) {
      var lat = parseFloat(nodes[i].getAttribute('lat'));
      var lon = parseFloat(nodes[i].getAttribute('lon'));
      if (isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) pts.push([lat, lon]);
    }
    return pts;
  }

  function dateFromTime(text) {
    var m = /^(\d{4}-\d{2}-\d{2})/.exec(text || '');
    return m ? m[1] : null;
  }

  // eBird Assistant writes the checklist into the track description, e.g.
  // "https://ebird.org/checklist/S420382937 eBird Checklist - 27 Dec 2026 - Revelstoke Greenbelt - 5 species".
  function locationFromDesc(desc) {
    if (!desc) return null;
    var m = /eBird Checklist\s+-\s+(.+)$/i.exec(desc);
    if (!m) return null;
    var parts = m[1].split(/\s+-\s+/);
    // the tail is the species count, e.g. "5 species" or "13 species (+1 other taxa)"
    if (parts.length >= 2 && /^\d+\s+species/i.test(parts[parts.length - 1])) parts.pop();
    if (parts.length < 2) return null;
    return parts.slice(1).join(' - ').trim() || null;
  }

  function parseGpx(text) {
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('not a readable GPX file');
    var tracks = [];
    var trks = doc.getElementsByTagName('trk');
    for (var i = 0; i < trks.length; i++) {
      var trk = trks[i];
      var points = readPoints(trk.getElementsByTagName('trkpt'));
      if (!points.length) continue;
      var name = childText(trk, 'name');
      tracks.push({
        id: name || null,
        date: dateFromTime(childText(trk, 'time')),
        location: locationFromDesc(childText(trk, 'desc')),
        points: points
      });
    }
    if (!tracks.length) {
      var routes = readPoints(doc.getElementsByTagName('rtept'));
      var marks = readPoints(doc.getElementsByTagName('wpt'));
      if (routes.length) tracks.push({ id: null, date: null, points: routes });
      if (marks.length) tracks.push({ id: null, date: null, points: marks });
    }
    if (!tracks.length) throw new Error('no track points found');
    return tracks;
  }

  function haversine(a, b) {
    var R = 6371008.8;
    var rad = Math.PI / 180;
    var dLat = (b[0] - a[0]) * rad;
    var dLon = (b[1] - a[1]) * rad;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function trackDistanceKm(points) {
    var d = 0;
    for (var i = 1; i < points.length; i++) d += haversine(points[i - 1], points[i]);
    return d / 1000;
  }

  /* File handling --------------------------------------------------------- */

  function addFile(name, text) {
    var tracks = parseGpx(text);
    var pointCount = 0;
    var distanceKm = 0;
    tracks.forEach(function (t) {
      t.distanceKm = trackDistanceKm(t.points);
      pointCount += t.points.length;
      distanceKm += t.distanceKm;
    });
    var entry = { name: name, tracks: tracks, pointCount: pointCount, distanceKm: distanceKm };
    for (var i = 0; i < files.length; i++) {
      if (files[i].name === name) { files[i] = entry; return; }
    }
    files.push(entry);
  }

  function reportRead(added, failed, skipped) {
    if (added) {
      render();
      fitTracks();
    }
    var bits = [];
    if (added) {
      var t = totals();
      bits.push('Combined ' + files.length + ' of ' + MAX_FILES + ' ' + (files.length === 1 ? 'file' : 'files') + ': ' +
        fmt(t.tracks) + ' tracks, ' + fmt(t.points) + ' points, ' + one(t.km) + ' km.');
    }
    if (failed.length) bits.push('Could not read ' + failed.join(', ') + '.');
    if (skipped.length) {
      bits.push(skipped.join(', ') + (skipped.length === 1 ? ' was' : ' were') + ' left out: up to ' + MAX_FILES +
        ' GPX files can be combined at once. Remove one to make room.');
    }
    if (bits.length) toast(bits.join(' '), failed.length ? 'error' : 'ok');
  }

  function readFiles(fileList) {
    var incoming = Array.prototype.slice.call(fileList || []);
    if (!incoming.length) return;
    var accepted = [];
    var skipped = [];
    var newNames = [];
    incoming.forEach(function (file) {
      var known = false;
      for (var i = 0; i < files.length && !known; i++) if (files[i].name === file.name) known = true;
      for (var j = 0; j < newNames.length && !known; j++) if (newNames[j] === file.name) known = true;
      if (!known) {
        if (files.length + newNames.length >= MAX_FILES) { skipped.push(file.name); return; }
        newNames.push(file.name);
      }
      accepted.push(file);
    });
    var failed = [];
    var added = 0;
    var remaining = accepted.length;
    if (!remaining) {
      reportRead(0, failed, skipped);
      return;
    }
    accepted.forEach(function (file) {
      var reader = new FileReader();
      reader.onload = function () {
        try {
          addFile(file.name, String(reader.result));
          added += 1;
        } catch (err) {
          failed.push(file.name + ' (' + (err && err.message ? err.message : 'unknown error') + ')');
        }
        remaining -= 1;
        if (remaining === 0) reportRead(added, failed, skipped);
      };
      reader.onerror = function () {
        failed.push(file.name + ' (could not open)');
        remaining -= 1;
        if (remaining === 0) reportRead(added, failed, skipped);
      };
      reader.readAsText(file);
    });
  }

  function removeFile(index) {
    files.splice(index, 1);
    render();
  }

  function clearAll() {
    files = [];
    render();
  }

  /* Map and style --------------------------------------------------------- */

  function currentPalette() { return PALETTE_IDS[paletteId] || PALETTES[0]; }

  function cssGradient(gradient) {
    var stops = Object.keys(gradient)
      .sort(function (a, b) { return Number(a) - Number(b); })
      .map(function (k) { return gradient[k] + ' ' + Math.round(Number(k) * 100) + '%'; });
    return 'linear-gradient(90deg, ' + stops.join(', ') + ')';
  }

  function initMap() {
    map = L.map('tlMap', { scrollWheelZoom: true, zoomControl: true, minZoom: 2, maxZoom: 19 });
    map.attributionControl.setPrefix(false);
    if (!map.getPane('labels')) {
      var pane = map.createPane('labels');
      pane.style.zIndex = '250';
      pane.style.pointerEvents = 'none';
    }
    L.control.scale({ imperial: false }).addTo(map);
    map.setView([50.9869, -118.2075], 13);
    map.on('moveend zoomend resize', updateExportNote);
  }

  function setBasemap(id) {
    if (!BASEMAPS[id]) id = 'dark';
    basemapId = id;
    tileLayers.forEach(function (layer) { map.removeLayer(layer); });
    tileLayers = [];
    var bm = BASEMAPS[basemapId];
    if (bm.base) {
      tileLayers.push(L.tileLayer(bm.base, {
        maxNativeZoom: bm.maxNative, maxZoom: 19, attribution: bm.attribution
      }).addTo(map));
      if (bm.labels) {
        tileLayers.push(L.tileLayer(bm.labels, {
          pane: 'labels', maxNativeZoom: bm.maxNative, maxZoom: 19
        }).addTo(map));
      }
    }
    $('tlBasemap').value = basemapId;
    updateExportNote();
  }

  function buildPalettes() {
    $('tlPalettes').innerHTML = PALETTES.map(function (p) {
      return '<button class="tl-pal" type="button" data-palette="' + p.id + '" aria-pressed="' + (p.id === paletteId ? 'true' : 'false') + '">' +
        '<span class="tl-pal-bar" style="background:' + cssGradient(p.gradient) + '"></span>' +
        '<span>' + escapeHtml(p.name) + '</span></button>';
    }).join('');
  }

  function setPalette(id) {
    if (!PALETTE_IDS[id]) return;
    paletteId = id;
    var buttons = $('tlPalettes').querySelectorAll('.tl-pal');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-pressed', buttons[i].getAttribute('data-palette') === paletteId ? 'true' : 'false');
    }
    if (heatLayer) heatLayer.setOptions(heatOptions());
    updateExportNote();
  }

  /* Locations filter ------------------------------------------------------ */

  function trackKey(t) { return t.location || ''; }

  function locationInventory() {
    var inv = {};
    files.forEach(function (f) {
      f.tracks.forEach(function (t) {
        var key = trackKey(t);
        var row = inv[key] || (inv[key] = { key: key, name: t.location || null, tracks: 0, points: 0 });
        row.tracks += 1;
        row.points += t.points.length;
      });
    });
    return inv;
  }

  // Group tracks by the location name in the GPX and show one checkbox per
  // place, all on by default, dropping places whose files are gone.
  function syncLocations() {
    var inv = locationInventory();
    var keys = Object.keys(inv);
    var named = keys.some(function (k) { return k !== ''; });
    Object.keys(locationOn).forEach(function (k) { if (!inv[k]) delete locationOn[k]; });
    keys.forEach(function (k) { if (locationOn[k] === undefined) locationOn[k] = true; });

    $('tlLocPanel').hidden = !named;
    var sig = named ? keys.slice().sort().map(function (k) {
      return k + ':' + inv[k].tracks + ':' + inv[k].points;
    }).join('|') : '';
    if (sig !== locSignature) {
      locSignature = sig;
      renderLocations(inv);
    }
    if (named) {
      var total = keys.length;
      var on = keys.filter(function (k) { return locationOn[k] !== false; }).length;
      $('tlLocNote').textContent = on === total
        ? 'All ' + fmt(total) + ' ' + (total === 1 ? 'location' : 'locations') + ' included.'
        : 'Including ' + fmt(on) + ' of ' + fmt(total) + ' locations.';
    }
  }

  function renderLocations(inv) {
    var rows = Object.keys(inv).map(function (k) { return inv[k]; });
    rows.sort(function (a, b) {
      if (a.key === '') return 1;
      if (b.key === '') return -1;
      if (a.tracks !== b.tracks) return b.tracks - a.tracks;
      return a.name.localeCompare(b.name);
    });
    $('tlLocs').innerHTML = rows.map(function (r) {
      var label = r.name || 'Unnamed tracks';
      return '<label class="tl-loc" data-name="' + escapeHtml(label.toLowerCase()) + '">' +
        '<input type="checkbox" data-loc="' + escapeHtml(r.key) + '"' + (locationOn[r.key] === false ? '' : ' checked') + '>' +
        '<span class="tl-loc-name" title="' + escapeHtml(label) + '">' + escapeHtml(label) + '</span>' +
        '<span class="tl-loc-meta" title="' + fmt(r.tracks) + ' ' + (r.tracks === 1 ? 'track' : 'tracks') + ', ' + fmt(r.points) + ' points">' +
        fmt(r.tracks) + (r.tracks === 1 ? ' track' : ' tracks') + '</span>' +
        '</label>';
    }).join('');
    filterLocations();
  }

  function filterLocations() {
    var q = $('tlLocSearch').value.trim().toLowerCase();
    var rows = $('tlLocs').querySelectorAll('.tl-loc');
    for (var i = 0; i < rows.length; i++) {
      rows[i].hidden = q !== '' && rows[i].getAttribute('data-name').indexOf(q) === -1;
    }
  }

  function setAllLocations(on) {
    var q = $('tlLocSearch').value.trim().toLowerCase();
    var rows = $('tlLocs').querySelectorAll('.tl-loc');
    for (var i = 0; i < rows.length; i++) {
      if (q !== '' && rows[i].getAttribute('data-name').indexOf(q) === -1) continue;
      var box = rows[i].querySelector('input');
      if (!box) continue;
      box.checked = on;
      locationOn[box.getAttribute('data-loc')] = on;
    }
    render();
    fitTracks();
  }

  /* Heat preview ---------------------------------------------------------- */

  function heatOptions() {
    return {
      radius: Number($('tlRadius').value),
      blur: Number($('tlBlur').value),
      max: Number($('tlMax').value),
      minOpacity: MIN_OPACITY,
      gradient: currentPalette().gradient
    };
  }

  function totals() {
    var tracks = 0, points = 0, km = 0, first = null, last = null;
    files.forEach(function (f) {
      f.tracks.forEach(function (t) {
        if (locationOn[trackKey(t)] === false) return;
        tracks += 1;
        points += t.points.length;
        km += t.distanceKm;
        if (!t.date) return;
        if (!first || t.date < first) first = t.date;
        if (!last || t.date > last) last = t.date;
      });
    });
    return { tracks: tracks, points: points, km: km, first: first, last: last };
  }

  function fitTracks() {
    if (!heatPoints.length) return;
    // Fit to the middle of the cloud: a few outlier points would otherwise
    // zoom out past the paths.
    var lats = [], lons = [];
    for (var i = 0; i < heatPoints.length; i++) {
      lats.push(heatPoints[i][0]);
      lons.push(heatPoints[i][1]);
    }
    lats.sort(function (a, b) { return a - b; });
    lons.sort(function (a, b) { return a - b; });
    var lo = Math.floor(lats.length * 0.02);
    var hi = Math.max(lo, Math.ceil(lats.length * 0.98) - 1);
    map.fitBounds([[lats[lo], lons[lo]], [lats[hi], lons[hi]]], { padding: [24, 24], maxZoom: 17 });
  }

  function drawHeat() {
    if (!heatPoints.length) {
      if (heatLayer) { map.removeLayer(heatLayer); heatLayer = null; }
      return;
    }
    if (heatLayer) {
      heatLayer.setLatLngs(heatPoints);
      heatLayer.setOptions(heatOptions());
    } else {
      heatLayer = L.heatLayer(heatPoints, heatOptions()).addTo(map);
    }
  }

  function render() {
    syncLocations();
    heatPoints = [];
    files.forEach(function (f) {
      f.tracks.forEach(function (t) {
        if (locationOn[trackKey(t)] === false) return;
        t.points.forEach(function (p) { heatPoints.push([p[0], p[1], 1]); });
      });
    });
    var has = heatPoints.length > 0;
    $('tlEmpty').hidden = has;
    $('tlEmpty').textContent = files.length && !has ? 'Tick a location to see its tracks.' : 'Drop GPX files to draw their heat map.';
    $('tlDownload').disabled = !has;
    $('tlClear').disabled = !has;
    $('tlFit').disabled = !has;

    $('tlFiles').innerHTML = files.length
      ? '<div class="tl-files-count">' + files.length + ' of ' + MAX_FILES + ' GPX files combined</div>' +
        files.map(function (f, i) {
          return '<div class="tl-file">' +
            '<span class="tl-file-name" title="' + escapeHtml(f.name) + '">' + escapeHtml(f.name) + '</span>' +
            '<span class="tl-file-meta">' + fmt(f.pointCount) + ' pts</span>' +
            '<button class="tl-file-x" type="button" data-file="' + i + '" aria-label="Remove ' + escapeHtml(f.name) + '">&times;</button>' +
            '</div>';
        }).join('')
      : '';

    var t = totals();
    if (has) {
      var dateLabel = t.first ? (t.first === t.last ? t.first : t.first + ' to ' + t.last) : 'no dates';
      $('tlStats').innerHTML = [
        ['Tracks', fmt(t.tracks)],
        ['Points', fmt(t.points)],
        ['Distance', one(t.km) + ' km'],
        ['Dates', dateLabel]
      ].map(function (s) {
        return '<div class="tl-stat"><strong>' + escapeHtml(s[1]) + '</strong><span>' + escapeHtml(s[0]) + '</span></div>';
      }).join('');
    } else {
      $('tlStats').innerHTML = '';
    }
    drawHeat();
    updateExportNote();
  }

  /* PNG export ------------------------------------------------------------ */

  function exportView() {
    var view = map.getSize();
    var zView = map.getZoom();
    var bm = BASEMAPS[basemapId];
    var zTile = Math.min(zView, bm.maxNative);
    var bounds = map.getBounds();
    var nw = map.project(bounds.getNorthWest(), zTile);
    var se = map.project(bounds.getSouthEast(), zTile);
    var baseFactor = Math.pow(2, zView - zTile);
    var factor = baseFactor * (EXPORT_WIDTH / Math.max(1, view.x));
    var width = EXPORT_WIDTH;
    var height = Math.max(1, Math.round((se.y - nw.y) * factor));
    if (height > EXPORT_WIDTH) {
      factor *= EXPORT_WIDTH / height;
      width = Math.max(1, Math.round((se.x - nw.x) * factor));
      height = EXPORT_WIDTH;
    }
    return {
      width: width, height: height, factor: factor, scale: factor / baseFactor,
      zTile: zTile, nw: nw, se: se, bm: bm
    };
  }

  function updateExportNote() {
    if (!map) return;
    if (!heatPoints.length) {
      $('tlExportNote').textContent = files.length ? 'No locations selected.' : 'Drop GPX files to get started.';
      return;
    }
    var v = exportView();
    $('tlExportNote').textContent = 'Saves a ' + v.width + ' \u00d7 ' + v.height + ' px PNG of the view above, over the ' +
      v.bm.name + ', in the ' + currentPalette().name.toLowerCase() + ' colours.';
  }

  function loadTile(url) {
    if (!tileCache[url]) {
      tileCache[url] = new Promise(function (resolve) {
        var img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = function () { resolve(img); };
        img.onerror = function () { resolve(null); };
        img.src = url;
      });
    }
    return tileCache[url];
  }

  function gradientLut(gradient) {
    var c = document.createElement('canvas');
    c.width = 1;
    c.height = 256;
    var ctx = c.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, 256);
    Object.keys(gradient).forEach(function (k) { g.addColorStop(Number(k), gradient[k]); });
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1, 256);
    return ctx.getImageData(0, 0, 1, 256).data;
  }

  // Draws the heat layer onto a canvas the way Leaflet.heat does: points are
  // first merged into grid cells of half the stamp radius, each cell drawn as
  // one weighted stamp, then the alpha field is coloured through the palette.
  function paintHeat(canvas, pts, opts, lut) {
    var W = canvas.width, H = canvas.height;
    var ctx = canvas.getContext('2d');
    var r = Math.max(1, opts.radius);
    var blur = Math.max(0, opts.blur);
    var rr = r + blur;
    var cellSize = rr / 2;
    var sprite = document.createElement('canvas');
    sprite.width = sprite.height = Math.ceil(2 * rr);
    var sctx = sprite.getContext('2d');
    sctx.shadowOffsetX = 200;
    sctx.shadowOffsetY = 200;
    sctx.shadowBlur = blur;
    sctx.shadowColor = '#000';
    sctx.beginPath();
    sctx.arc(rr - 200, rr - 200, r, 0, Math.PI * 2, true);
    sctx.closePath();
    sctx.fill();
    var cells = [];
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      if (p[0] < -rr || p[0] > W + rr || p[1] < -rr || p[1] > H + rr) continue;
      var cx = Math.floor(p[0] / cellSize) + 2;
      var cy = Math.floor(p[1] / cellSize) + 2;
      var row = cells[cy] || (cells[cy] = []);
      var cell = row[cx];
      if (cell) {
        cell[0] = (cell[0] * cell[2] + p[0] * p[2]) / (cell[2] + p[2]);
        cell[1] = (cell[1] * cell[2] + p[1] * p[2]) / (cell[2] + p[2]);
        cell[2] += p[2];
      } else {
        row[cx] = [p[0], p[1], p[2]];
      }
    }
    for (var gy = 0; gy < cells.length; gy++) {
      var rowData = cells[gy];
      if (!rowData) continue;
      for (var gx = 0; gx < rowData.length; gx++) {
        var c = rowData[gx];
        if (!c) continue;
        ctx.globalAlpha = Math.max(Math.min(c[2], opts.max) / opts.max, opts.minOpacity);
        ctx.drawImage(sprite, Math.round(c[0]) - rr, Math.round(c[1]) - rr);
      }
    }
    ctx.globalAlpha = 1;
    var img = ctx.getImageData(0, 0, W, H);
    var d = img.data;
    for (var j = 3; j < d.length; j += 4) {
      var a = d[j];
      if (!a) continue;
      var idx = a * 4;
      d[j - 3] = lut[idx];
      d[j - 2] = lut[idx + 1];
      d[j - 1] = lut[idx + 2];
    }
    ctx.putImageData(img, 0, 0);
  }

  function drawCredit(ctx, text, width, height) {
    var fs = Math.max(11, Math.round(width / 100));
    ctx.font = '500 ' + fs + 'px "Avenir Next", "Helvetica Neue", Arial, sans-serif';
    var pad = Math.round(fs * 0.5);
    var tw = ctx.measureText(text).width;
    var boxW = tw + pad * 2;
    var boxH = fs + pad * 2;
    var x = width - boxW - Math.round(fs * 0.4);
    var y = height - boxH - Math.round(fs * 0.4);
    ctx.fillStyle = 'rgba(7, 16, 13, 0.55)';
    ctx.fillRect(x, y, boxW, boxH);
    ctx.fillStyle = 'rgba(244, 239, 228, 0.92)';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + pad, y + boxH / 2 + 1);
  }

  function fileName() {
    var base = files.length ? files[0].name.replace(/\.gpx$/i, '') : 'tracks';
    base = base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'tracks';
    return base + '-heatmap.png';
  }

  function saveBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function renderPng() {
    return new Promise(function (resolve, reject) {
      var v = exportView();
      var canvas = document.createElement('canvas');
      canvas.width = v.width;
      canvas.height = v.height;
      var ctx = canvas.getContext('2d');
      if (v.bm.bg) {
        ctx.fillStyle = v.bm.bg;
        ctx.fillRect(0, 0, v.width, v.height);
      }
      ctx.imageSmoothingEnabled = true;

      function collect(template) {
        var tiles = [];
        var minX = Math.floor(v.nw.x / 256), maxX = Math.floor(v.se.x / 256);
        var minY = Math.floor(v.nw.y / 256), maxY = Math.floor(v.se.y / 256);
        for (var tx = minX; tx <= maxX; tx++) {
          for (var ty = minY; ty <= maxY; ty++) {
            tiles.push({
              url: template.replace('{z}', v.zTile).replace('{x}', tx).replace('{y}', ty),
              x: (tx * 256 - v.nw.x) * v.factor,
              y: (ty * 256 - v.nw.y) * v.factor
            });
          }
        }
        return tiles;
      }

      var chain = Promise.resolve();
      [v.bm.base, v.bm.labels].forEach(function (template) {
        if (!template) return;
        chain = chain.then(function () {
          var tiles = collect(template);
          return Promise.all(tiles.map(function (t) {
            return loadTile(t.url).then(function (img) { return { img: img, x: t.x, y: t.y }; });
          })).then(function (loaded) {
            var size = 256 * v.factor + 1;
            loaded.forEach(function (t) {
              if (t.img) ctx.drawImage(t.img, t.x, t.y, size, size);
            });
          });
        });
      });

      chain.then(function () {
        var heat = document.createElement('canvas');
        heat.width = v.width;
        heat.height = v.height;
        // Leaflet.heat scales each point's weight by zoom relative to the map's
        // maxZoom; match it so the export looks like the preview.
        var weight = 1 / Math.pow(2, Math.max(0, Math.min(map.options.maxZoom - map.getZoom(), 12)));
        var pts = new Array(heatPoints.length);
        for (var i = 0; i < heatPoints.length; i++) {
          var hp = heatPoints[i];
          var proj = map.project([hp[0], hp[1]], v.zTile);
          pts[i] = [(proj.x - v.nw.x) * v.factor, (proj.y - v.nw.y) * v.factor, weight];
        }
        var blurValue = Number($('tlBlur').value);
        var opts = {
          radius: Math.max(1, Number($('tlRadius').value) * v.scale),
          // Leaflet.heat treats blur 0 as 15 px; keep the export matching.
          blur: Math.max(1, (blurValue || 15) * v.scale),
          max: Number($('tlMax').value),
          minOpacity: MIN_OPACITY
        };
        paintHeat(heat, pts, opts, gradientLut(currentPalette().gradient));
        ctx.drawImage(heat, 0, 0);
        if (v.bm.credit) drawCredit(ctx, v.bm.credit, v.width, v.height);
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error('the browser returned an empty image'));
        }, 'image/png');
      }).catch(reject);
    });
  }

  function exportPng() {
    if (!heatPoints.length) return;
    var btn = $('tlDownload');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = 'Rendering\u2026';
    var name = fileName();
    renderPng().then(function (blob) {
      saveBlob(blob, name);
      toast('Saved ' + name + '.', 'ok');
    }, function (err) {
      toast('Could not make the image: ' + (err && err.message ? err.message : 'unknown error') + '.', 'error');
    }).then(function () {
      btn.textContent = 'Download PNG';
      btn.disabled = !heatPoints.length;
    });
  }

  /* Wiring ---------------------------------------------------------------- */

  function wireDrop(el) {
    ['dragenter', 'dragover'].forEach(function (type) {
      el.addEventListener(type, function (e) {
        e.preventDefault();
        if (el.classList) el.classList.add('is-over');
      });
    });
    ['dragleave', 'dragend'].forEach(function (type) {
      el.addEventListener(type, function () { if (el.classList) el.classList.remove('is-over'); });
    });
    el.addEventListener('drop', function (e) {
      e.preventDefault();
      if (el.classList) el.classList.remove('is-over');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) readFiles(e.dataTransfer.files);
    });
  }

  function updateOutputs() {
    $('tlRadiusOut').textContent = $('tlRadius').value;
    $('tlBlurOut').textContent = $('tlBlur').value;
    $('tlMaxOut').textContent = $('tlMax').value;
  }

  function init() {
    initMap();
    buildPalettes();
    setBasemap('dark');
    updateOutputs();

    var input = $('tlFile');
    var drop = $('tlDrop');
    drop.addEventListener('click', function () { input.click(); });
    drop.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    input.addEventListener('change', function () {
      readFiles(input.files);
      input.value = '';
    });
    wireDrop(drop);
    wireDrop($('tlMap'));
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('drop', function (e) { e.preventDefault(); });

    $('tlFiles').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.tl-file-x') : null;
      if (btn) removeFile(Number(btn.getAttribute('data-file')));
    });

    $('tlLocs').addEventListener('change', function (e) {
      var box = e.target;
      if (!box || box.getAttribute('data-loc') === null) return;
      locationOn[box.getAttribute('data-loc')] = box.checked;
      render();
      fitTracks();
    });
    $('tlLocSearch').addEventListener('input', filterLocations);
    $('tlLocAll').addEventListener('click', function () { setAllLocations(true); });
    $('tlLocNone').addEventListener('click', function () { setAllLocations(false); });

    $('tlPalettes').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.tl-pal') : null;
      if (btn) setPalette(btn.getAttribute('data-palette'));
    });

    $('tlBasemap').addEventListener('change', function () {
      setBasemap($('tlBasemap').value);
    });

    ['tlRadius', 'tlBlur', 'tlMax'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        updateOutputs();
        if (heatLayer) heatLayer.setOptions(heatOptions());
      });
    });

    $('tlFit').addEventListener('click', fitTracks);
    $('tlClear').addEventListener('click', clearAll);
    $('tlDownload').addEventListener('click', exportPng);

    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
