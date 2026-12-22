// YouTube TV (youtube.com/tv) bestellt für Vorschaubilder winzige Dateien (hqdefault.jpg mit sqp-Zuschnitt: 320x180 Pixel). Auf dem
// Bildschirm werden sie größer angezeigt und wirken dadurch unscharf. Dieser Baustein tauscht die Anfrage gegen die öffentliche,
// ungeschnittene Variante "hq720.jpg" (1280x720) aus; Kanalbilder (…=s88-c-k…) werden größer angefordert (=s240).
// Nur in der YouTube-TV-Ansicht. Die große Variante gibt es nicht für jedes Video: vor dem Tausch fragt ein kurzer HEAD-Aufruf nach
// (Ergebnis wird gemerkt); fehlt sie oder dauert die Antwort zu lange, bleibt es beim Original.
const VIDEO_HOST = /^i\d*\.ytimg\.com$/i;
const VIDEO_PATH = /^\/vi\/([A-Za-z0-9_-]{11})\/(?:default|mqdefault|hqdefault)\.jpg$/;
const AVATAR_HOST = /^(?:yt3\.ggpht\.com|yt3\.googleusercontent\.com)$/i;
const AVATAR_SIZE = /=s(\d{1,4})(-[A-Za-z0-9-]*)?$/;
const AVATAR_TARGET = 240;

// Gibt { url, check } zurück, wenn die Anfrage getauscht werden soll (check: erst prüfen, ob die neue Adresse existiert), sonst null.
// protocols: nur für Tests änderbar.
function upgradeUrl(rawUrl, { protocols = ['https:'] } = {}) {
  let u;
  try { u = new URL(rawUrl); } catch (err) { return null; }
  if (!protocols.includes(u.protocol)) return null;

  if (VIDEO_HOST.test(u.hostname)) {
    const m = VIDEO_PATH.exec(u.pathname);
    if (m && u.search.includes('sqp=')) { // nur die zugeschnittenen (signierten) Varianten
      return { url: `${u.protocol}//${u.host}/vi/${m[1]}/hq720.jpg`, check: true };
    }
    return null;
  }
  if (AVATAR_HOST.test(u.hostname) && !u.search) {
    const m = AVATAR_SIZE.exec(u.pathname + u.hash);
    if (m && Number(m[1]) < AVATAR_TARGET) {
      return { url: `${u.protocol}//${u.host}${u.pathname.replace(AVATAR_SIZE, `=s${AVATAR_TARGET}${m[2] || ''}`)}`, check: false };
    }
  }
  return null;
}

// existsImpl(url) -> Promise<true|false|null> (null: unklar, z.B. Zeitüberschreitung; wird nicht gemerkt)
function createThumbnailHandler({ isTvContents, existsImpl, protocols, log = () => {}, cacheSize = 4000 }) {
  const known = new Map();    // neue Adresse -> true/false (dauerhaft bekannt)
  const pending = new Map();  // neue Adresse -> laufende Prüfung

  function exists(url) {
    if (known.has(url)) return Promise.resolve(known.get(url));
    if (pending.has(url)) return pending.get(url);
    const p = Promise.resolve().then(() => existsImpl(url)).catch(() => null).then((ok) => {
      pending.delete(url);
      if (ok === true || ok === false) {
        if (known.size >= cacheSize) known.delete(known.keys().next().value);
        known.set(url, ok);
      }
      return ok;
    });
    pending.set(url, p);
    return p;
  }

  return function onBeforeRequest(details, callback) {
    if (!details || details.resourceType !== 'image' || !isTvContents(details.webContentsId)) { callback({}); return; }
    const up = upgradeUrl(details.url, { protocols });
    if (!up) { callback({}); return; }
    if (!up.check) { callback({ redirectURL: up.url }); return; }
    exists(up.url).then((ok) => {
      if (ok === true) callback({ redirectURL: up.url });
      else { if (ok === false) log(`Vorschaubild ohne große Variante: ${up.url}`); callback({}); }
    });
  };
}

// Prüfung per HEAD über Electrons Netzwerk (net.fetch). timeoutMs: danach "unklar" (null).
function createHeadCheck(net, { timeoutMs = 2000 } = {}) {
  return async function headCheck(url) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await net.fetch(url, { method: 'HEAD', signal: ctrl.signal });
      if (res.status === 200) return true;
      if (res.status === 404 || res.status === 403) return false;
      return null;
    } catch (err) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}

module.exports = { upgradeUrl, createThumbnailHandler, createHeadCheck };
