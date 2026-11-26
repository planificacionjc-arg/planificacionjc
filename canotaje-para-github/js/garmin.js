/* garmin.js — Lee en el navegador los archivos de actividad que se exportan de Garmin Connect (.fit, .tcx, .gpx).
   Devuelve un resumen: { sport, start, seconds, meters, avgKmh, avgHr, maxHr, avgCad, hr:[...], kmh:[...] } */
const ActivityFile = (() => {
  const FIT_EPOCH = 631065600; // 31/12/1989 en segundos Unix
  const SPORTS = { 1: "Carrera", 2: "Ciclismo", 5: "Natación", 15: "Remo", 19: "Canotaje", 23: "Navegación" };
  const bad = m => { const e = new Error(m); e.userMessage = m; return e; };
  const round1 = v => Math.round(v * 10) / 10;

  function down(arr, n = 80) {
    if (arr.length <= n) return arr.map(v => (v == null ? null : round1(v)));
    return Array.from({ length: n }, (_, i) => {
      const a = Math.floor(i * arr.length / n), b = Math.max(a + 1, Math.floor((i + 1) * arr.length / n));
      const s = arr.slice(a, b).filter(x => x != null);
      return s.length ? round1(s.reduce((x, y) => x + y, 0) / s.length) : null;
    });
  }
  const mean = a => { const s = a.filter(x => x != null && x > 0); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : 0; };

  /* r: { sport, start(ms), seconds?, meters?, avgHr?, maxHr?, avgCad?, pts:[{t(ms), d(m), hr, cad}] } */
  function finish(r, name) {
    const pts = r.pts.filter(p => p.t);
    const seconds = r.seconds || (pts.length > 1 ? (pts[pts.length - 1].t - pts[0].t) / 1000 : 0);
    const meters = r.meters || (pts.length ? Math.max(0, ...pts.map(p => p.d || 0)) : 0);
    if (!(seconds > 0)) throw bad("El archivo no tiene datos de una actividad.");
    const kmh = pts.map((p, i) => { const q = pts[Math.max(0, i - 5)], dt = (p.t - q.t) / 1000; return dt > 0 && p.d != null && q.d != null ? Math.max(0, (p.d - q.d) / dt * 3.6) : null; });
    const hrs = pts.map(p => p.hr);
    return {
      name, sport: r.sport || "Actividad", start: new Date(r.start || (pts[0] && pts[0].t) || Date.now()).toISOString(),
      seconds: Math.round(seconds), meters: Math.round(meters), avgKmh: round1(meters / seconds * 3.6),
      avgHr: Math.round(r.avgHr || mean(hrs)), maxHr: Math.round(r.maxHr || Math.max(0, ...hrs.filter(Boolean))),
      avgCad: Math.round(r.avgCad || mean(pts.map(p => p.cad))), hr: down(hrs), kmh: down(kmh)
    };
  }

  /* ---------- Protección contra archivos maliciosos (evita que el navegador se trabe) ---------- */
  const MAX_PTS = 100000;
  /* En un XML válido no puede haber dos "<" seguidos sin un ">" en el medio (salvo comentarios/CDATA, raros). */
  function sane(text) {
    let open = false, bad_ = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c === 60) { if (open && ++bad_ > 50) throw bad("El archivo está mal formado."); open = true; }
      else if (c === 62) open = false;
    }
  }
  /* Devuelve [{attrs, body}] de cada <tag ...>cuerpo</tag>, recorriendo el texto UNA sola vez (tiempo lineal). */
  function blocks(text, low, tagName) {
    const open = "<" + tagName, close = "</" + tagName + ">", out = [];
    let i = 0;
    while (true) {
      const a = low.indexOf(open, i); if (a < 0) break;
      const nx = low.charCodeAt(a + open.length);
      if (!(nx === 62 || nx === 32 || nx === 9 || nx === 10 || nx === 13)) { i = a + open.length; continue; }
      const gt = low.indexOf(">", a); if (gt < 0) break;
      const b = low.indexOf(close, gt); if (b < 0) break;
      out.push({ attrs: text.slice(a + open.length, gt), body: text.slice(gt + 1, b), whole: text.slice(a, b + close.length) });
      if (out.length > MAX_PTS) throw bad("El archivo tiene demasiados puntos.");
      i = b + close.length;
    }
    return out;
  }

  /* ---------- TCX ---------- */
  const tag = (s, t) => { const m = new RegExp("<(?:\\w+:)?" + t + "[^>]*>([^<]*)<", "i").exec(s); return m ? m[1].trim() : null; };
  function tcx(text, name) {
    sane(text); const low = text.toLowerCase();
    const sport = (/<Activity[^>]*Sport="([^"]+)"/i.exec(text) || [])[1];
    const SP = { Running: "Carrera", Biking: "Ciclismo", Other: "Actividad" };
    const laps = blocks(text, low, "lap").map(m => m.whole);
    const pts = blocks(text, low, "trackpoint").map(m => {
      const b = m.body, hrBlock = (/<HeartRateBpm[^>]*>([\s\S]*?)<\/HeartRateBpm>/i.exec(b) || [])[1];
      return { t: Date.parse(tag(b, "Time")), d: parseFloat(tag(b, "DistanceMeters")), hr: hrBlock ? parseFloat(tag(hrBlock, "Value")) : null, cad: parseFloat(tag(b, "Cadence")) || null };
    }).filter(p => !isNaN(p.t)).map(p => ({ ...p, d: isNaN(p.d) ? null : p.d }));
    if (!pts.length) throw bad("No encontré puntos de la actividad en el archivo TCX.");
    const lapSecs = laps.reduce((s, l) => s + (parseFloat(tag(l.split(/<Track>/i)[0], "TotalTimeSeconds")) || 0), 0);
    const lapMeters = laps.reduce((s, l) => s + (parseFloat(tag(l.split(/<Track>/i)[0], "DistanceMeters")) || 0), 0);
    const start = Date.parse((/<Lap[^>]*StartTime="([^"]+)"/i.exec(text) || [])[1]) || pts[0].t;
    return finish({ sport: SP[sport] || sport, start, seconds: lapSecs, meters: lapMeters, pts }, name);
  }

  /* ---------- GPX ---------- */
  function gpx(text, name) {
    const hav = (a, b) => { const R = 6371000, r = x => x * Math.PI / 180, dLa = r(b.lat - a.lat), dLo = r(b.lon - a.lon);
      const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
    let dist = 0, prev = null;
    sane(text);
    const pts = blocks(text, text.toLowerCase(), "trkpt").map(m => {
      const lat = parseFloat((/lat="([^"]+)"/.exec(m.attrs) || [])[1]), lon = parseFloat((/lon="([^"]+)"/.exec(m.attrs) || [])[1]);
      const p = { lat, lon };
      if (prev && !isNaN(lat) && !isNaN(lon)) dist += hav(prev, p);
      prev = p;
      return { t: Date.parse(tag(m.body, "time")), d: dist, hr: parseFloat(tag(m.body, "hr")) || null, cad: parseFloat(tag(m.body, "cad")) || null };
    }).filter(p => !isNaN(p.t));
    if (!pts.length) throw bad("No encontré puntos de la actividad en el archivo GPX.");
    const type = (/<type>([^<]+)<\/type>/i.exec(text) || [])[1];
    const GS = { kayaking: "Canotaje", canoeing: "Canotaje", paddling: "Canotaje", running: "Carrera", cycling: "Ciclismo", biking: "Ciclismo", swimming: "Natación", rowing: "Remo" };
    return finish({ sport: GS[String(type || "").toLowerCase()] || type || "Actividad", start: pts[0].t, pts }, name);
  }

  /* ---------- FIT (formato original de Garmin) ---------- */
  function fit(buf, name) {
    const v = new DataView(buf), size = v.getUint8(0);
    if (buf.byteLength < 14 || String.fromCharCode(v.getUint8(8), v.getUint8(9), v.getUint8(10), v.getUint8(11)) !== ".FIT") throw bad("El archivo no es un FIT válido.");
    const end = Math.min(buf.byteLength, size + v.getUint32(4, true)), defs = {}, pts = [];
    let sess = null, pos = size;
    const read = (type, off, len, le) => {
      const t = type & 0x1f;
      switch (t) {
        case 1: return v.getInt8(off);
        case 3: return len >= 2 ? v.getInt16(off, le) : null;
        case 5: return len >= 4 ? v.getInt32(off, le) : null;
        case 4: return len >= 2 ? (v.getUint16(off, le) === 0xffff ? null : v.getUint16(off, le)) : null;
        case 6: return len >= 4 ? (v.getUint32(off, le) === 0xffffffff ? null : v.getUint32(off, le)) : null;
        case 0: case 2: case 10: case 13: { const x = v.getUint8(off); return x === 0xff ? null : x; }
        case 8: return len >= 4 ? v.getFloat32(off, le) : null;
        default: return null;
      }
    };
    while (pos < end) {
      const hd = v.getUint8(pos++);
      if (hd & 0x80) { // encabezado con tiempo comprimido
        const d = defs[(hd >> 5) & 3]; if (!d) break; pos = msg(d, pos); continue;
      }
      const local = hd & 0x0f;
      if (hd & 0x40) { // definición
        pos++; const le = v.getUint8(pos++) === 0, num = v.getUint16(pos, le); pos += 2;
        const nf = v.getUint8(pos++), fields = [];
        for (let i = 0; i < nf; i++) { fields.push({ id: v.getUint8(pos), len: v.getUint8(pos + 1), type: v.getUint8(pos + 2) }); pos += 3; }
        let dev = 0;
        if (hd & 0x20) { const nd = v.getUint8(pos++); for (let i = 0; i < nd; i++) dev += v.getUint8(pos + 1 + i * 3); pos += nd * 3; }
        defs[local] = { le, num, fields, dev };
      } else { const d = defs[local]; if (!d) break; pos = msg(d, pos); }
    }
    function msg(d, p) {
      const o = {};
      for (const f of d.fields) { o[f.id] = read(f.type, p, f.len, d.le); p += f.len; }
      p += d.dev;
      if (d.num === 20) pts.push({ t: o[253] != null ? (o[253] + FIT_EPOCH) * 1000 : null, d: o[5] != null ? o[5] / 100 : null, hr: o[3], cad: o[4] });
      else if (d.num === 18) sess = o;
      return p;
    }
    if (!pts.length && !sess) throw bad("El archivo FIT no tiene datos de actividad.");
    const s = sess || {};
    return finish({
      sport: SPORTS[s[5]], start: s[2] != null ? (s[2] + FIT_EPOCH) * 1000 : null,
      seconds: (s[8] || s[7] || 0) / 1000, meters: (s[9] || 0) / 100, avgHr: s[16], maxHr: s[17], avgCad: s[18], pts
    }, name);
  }

  async function parse(file) {
    const n = file.name || "actividad", ext = n.split(".").pop().toLowerCase();
    if (file.size > 15 * 1024 * 1024) throw bad("El archivo es demasiado grande (máximo 15 MB).");
    if (ext === "fit") return fit(await file.arrayBuffer(), n);
    if (ext === "tcx") return tcx(await file.text(), n);
    if (ext === "gpx") return gpx(await file.text(), n);
    throw bad(ext === "zip" ? "Descomprimí el archivo .zip y subí el .fit que trae adentro." : "Formato no compatible. Subí un archivo .fit, .tcx o .gpx.");
  }
  return { parse, _fit: fit, _tcx: tcx, _gpx: gpx };
})();
