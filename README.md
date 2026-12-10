# Atom

Medialauncher im tvOS-Stil für Fernseher und Heimkino-PC: Kachel-Oberfläche, Bedienung mit Controller oder Handy-Fernbedienung, Web-Apps (Netflix, YouTube & Co.) und lokale Programme in einem Kiosk-Fenster.

> **Beta** - frühe Version für den privaten Test. Windows ist das Hauptziel der Entwicklung, getestet wird derzeit unter Fedora (KDE Plasma).

## Pakete (Linux, Fedora)

Gebaut wird über GitHub Actions: *Actions → Linux-Pakete → Run workflow*. Nach dem Lauf liegen die Pakete unten unter *Artifacts* (`atom-linux`):

| Datei | Verwendung |
| --- | --- |
| `Atom-<Version>.rpm` | installieren: `sudo dnf install ./Atom-<Version>.rpm`, danach im Anwendungsmenü oder mit `atom` |
| `Atom-<Version>.AppImage` | ohne Installation: `chmod +x Atom-<Version>.AppImage && ./Atom-<Version>.AppImage` (braucht auf Fedora ggf. `sudo dnf install fuse-libs`) |

DRM (Widevine): Unter Linux ist keine Signierung nötig. Das Widevine-Modul lädt das Programm beim ersten Start selbst herunter (Internet nötig).
Ein Windows-Paket (Installer + portable) ist vorbereitet (`npm run dist:win`), im Workflow aber noch nicht aktiv. Es bräuchte zusätzlich die Signierung mit castLabs EVS.

## Aus dem Quellcode starten

Voraussetzung: Node.js 22.

```
npm install
npm start
```

Das Programm nutzt die [castLabs-Variante von Electron](https://github.com/castlabs/electron-releases) (Widevine-Unterstützung), sie wird über `npm install` mitgeladen.

## Pakete selbst bauen

```
npm run dist:linux   # Linux: AppImage + RPM (auf Linux ausführen, für das RPM wird das Paket "rpm-build" gebraucht)
npm run dist:win     # Windows: Installer + portable (auf Windows ausführen)
```

Die Ergebnisse liegen in `dist/`. Der Workflow (`.github/workflows/release.yml`) baut die Linux-Pakete; bei einem Tag `v*` legt er sie zusätzlich als Vorabversion in den Releases ab.

## Signierung (Widevine / EVS)

Nur für Windows und macOS nötig: Das Paket muss mit castLabs EVS VMP-signiert werden. Das ist in dieser Version noch nicht eingebaut.
