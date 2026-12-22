// Gibt App-Ansichten nach außen als normalen Google Chrome aus (Browser-Kennung, Client-Hints in den Anfragen und navigator.userAgentData).
//
// Warum: Electron meldet sich als "Chromium" ohne die Marke "Google Chrome", schickt keine Sec-CH-UA-Kopfzeilen mit und sagt auf Linux
// "Windows" in der Kennung, aber "Linux" als Plattform. Google erkennt daran einen eingebetteten Browser und lehnt die Anmeldung ab
// ("Dieser Browser oder diese App ist unter Umständen nicht sicher"). Echtes Chrome liefert alle diese Angaben stimmig.
//
// Technik: Emulation.setUserAgentOverride über die Debug-Schnittstelle. Anders als webContents.setUserAgent kann sie auch die
// Client-Hints (userAgentMetadata) setzen; sie gilt dann sowohl für die Kopfzeilen als auch für navigator.userAgentData, in jedem Frame
// und nach jedem Seitenwechsel. Das Kommando liest nichts von der Seite und macht sie nicht als "automatisiert" erkennbar.
const os = require('os');

// Platzhaltermarke, die Chromium je Version festlegt (bei Chromium 152: "Not?A_Brand" / 24)
const GREASE_BRAND = { brand: 'Not?A_Brand', version: '24' };

function kernelVersion(release = os.release()) {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(release || ''));
  return m ? `${m[1]}.${m[2]}.${m[3] || '0'}` : '6.0.0';
}

function buildChromeIdentity({ platform = process.platform, chromeVersion = process.versions.chrome, arch = process.arch, release = os.release() } = {}) {
  const full = /^\d+(\.\d+){3}$/.test(String(chromeVersion)) ? String(chromeVersion) : '131.0.0.0';
  const major = full.split('.')[0];
  const reduced = `${major}.0.0.0`; // Chrome reduziert die Version in der Kennung (User-Agent-Reduzierung)

  let os_;
  if (platform === 'win32') {
    os_ = { ua: 'Windows NT 10.0; Win64; x64', navPlatform: 'Win32', platform: 'Windows', platformVersion: '10.0.0', architecture: 'x86', bitness: '64' };
  } else if (platform === 'darwin') {
    os_ = { ua: 'Macintosh; Intel Mac OS X 10_15_7', navPlatform: 'MacIntel', platform: 'macOS', platformVersion: '15.0.0', architecture: arch === 'arm64' ? 'arm' : 'x86', bitness: '64' };
  } else {
    os_ = { ua: 'X11; Linux x86_64', navPlatform: 'Linux x86_64', platform: 'Linux', platformVersion: kernelVersion(release), architecture: arch === 'arm64' ? 'arm' : 'x86', bitness: '64' };
  }

  return {
    userAgent: `Mozilla/5.0 (${os_.ua}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${reduced} Safari/537.36`,
    platform: os_.navPlatform,
    userAgentMetadata: {
      brands: [GREASE_BRAND, { brand: 'Chromium', version: major }, { brand: 'Google Chrome', version: major }],
      fullVersionList: [
        { brand: GREASE_BRAND.brand, version: `${GREASE_BRAND.version}.0.0.0` },
        { brand: 'Chromium', version: full },
        { brand: 'Google Chrome', version: full }
      ],
      fullVersion: full,
      platform: os_.platform,
      platformVersion: os_.platformVersion,
      architecture: os_.architecture,
      model: '',
      mobile: false,
      bitness: os_.bitness,
      wow64: false
    }
  };
}

// Setzt die Identität für ein webContents. Gibt true zurück, wenn die Debug-Schnittstelle sie angenommen hat; sonst bleibt es bei der
// einfachen Kennung (webContents.setUserAgent), die der Aufrufer ohnehin gesetzt hat.
function applyChromeIdentity(wc, { identity = buildChromeIdentity(), log = () => {} } = {}) {
  let attachedByUs = false;
  const send = () => wc.debugger.sendCommand('Emulation.setUserAgentOverride', {
    userAgent: identity.userAgent,
    platform: identity.platform,
    userAgentMetadata: identity.userAgentMetadata
  });
  try {
    if (wc.isDestroyed()) return Promise.resolve(false);
    if (!wc.debugger.isAttached()) { wc.debugger.attach('1.3'); attachedByUs = true; }
  } catch (err) {
    log('Chrome-Identität: Debug-Schnittstelle nicht verfügbar:', err && err.message);
    return Promise.resolve(false);
  }
  // Wird die Verbindung von außen gelöst, einmal neu aufbauen
  let reattached = false;
  wc.debugger.on('detach', () => {
    if (reattached || wc.isDestroyed()) return;
    reattached = true;
    try { wc.debugger.attach('1.3'); send().catch(() => {}); } catch (err) { /* belegt */ }
  });
  // Fremde iFrames (anderer Ursprung) laufen in eigenen Prozessen und bekommen den Override nicht automatisch: sie werden
  // über Target.setAutoAttach einzeln eingebunden. Ohne Warten auf den Debugger (waitForDebuggerOnStart: false) - ein Fehler hier
  // kann eine Seite nie blockieren, im schlechtesten Fall sieht ein iFrame beim allerersten Skript noch die einfache Kennung.
  const overrideParams = { userAgent: identity.userAgent, platform: identity.platform, userAgentMetadata: identity.userAgentMetadata };
  const autoAttach = (sessionId) => {
    const args = ['Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }];
    return (sessionId ? wc.debugger.sendCommand(...args, sessionId) : wc.debugger.sendCommand(...args)).catch(() => {});
  };
  wc.debugger.on('message', (event, method, params, sessionId) => {
    if (method !== 'Target.attachedToTarget' || !params || !params.sessionId) return;
    const type = params.targetInfo && params.targetInfo.type;
    if (type !== 'iframe' && type !== 'page') return; // Worker brauchen es nicht (sie erben die Kennung der Seite)
    const child = params.sessionId;
    wc.debugger.sendCommand('Emulation.setUserAgentOverride', overrideParams, child).catch(() => {});
    autoAttach(child); // verschachtelte iFrames
  });
  return send().then(() => { autoAttach(); return true; }).catch((err) => {
    log('Chrome-Identität konnte nicht gesetzt werden:', err && err.message);
    if (attachedByUs) { try { wc.debugger.detach(); } catch (e) { /* weg */ } }
    return false;
  });
}

module.exports = { buildChromeIdentity, applyChromeIdentity };
