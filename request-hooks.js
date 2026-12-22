// Mehrere Bausteine an dem einen onBeforeRequest-Hook einer Sitzung: Electron erlaubt pro Sitzung nur EINEN Listener, ein zweiter
// ersetzt den ersten. Hier melden sich die Bausteine (z.B. "thumbnails", "adblock") mit Namen an; ein gemeinsamer Listener ruft sie
// der Reihe nach auf. Jeder Baustein antwortet wie ein normaler Listener: {} = "nichts zu tun" (der nächste ist dran),
// {redirectURL} oder {cancel: true} = endgültig.
const ORDER = ['thumbnails', 'adblock'];  // übrige Namen kommen danach, in der Reihenfolge der Anmeldung
const bySession = new WeakMap();          // Sitzung -> Map(Name -> Handler)

function orderedHandlers(map) {
  const names = [...map.keys()].sort((a, b) => {
    const ia = ORDER.indexOf(a), ib = ORDER.indexOf(b);
    return (ia < 0 ? ORDER.length : ia) - (ib < 0 ? ORDER.length : ib);
  });
  return names.map((n) => map.get(n));
}

function combinedListener(map) {
  return (details, callback) => {
    const list = orderedHandlers(map);
    let i = 0;
    const next = () => {
      if (i >= list.length) { callback({}); return; }
      const handler = list[i++];
      let answered = false;
      const reply = (response) => {
        if (answered) return;
        answered = true;
        if (response && (response.cancel || response.redirectURL)) callback(response);
        else next();
      };
      try {
        handler(details, reply);
      } catch (err) {
        reply({}); // ein fehlerhafter Baustein darf die Anfrage nicht blockieren
      }
    };
    next();
  };
}

function setBeforeRequest(targetSession, name, handler) {
  let map = bySession.get(targetSession);
  if (!map) {
    map = new Map();
    bySession.set(targetSession, map);
    targetSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, combinedListener(map));
  }
  map.set(name, handler);
}

module.exports = { setBeforeRequest, combinedListener };
