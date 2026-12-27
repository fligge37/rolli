# Bluetooth in deiner Oberfläche

Importiere `bluetooth` aus `./ble`, wenn deine Komponente direkt unter `src/` liegt. Die gemeinsame Instanz verwaltet die Verbindungen und Messwerte für eine FTMS-Rolle (`trainer`) und einen BLE-Pulssensor mit Heart Rate Service (`heart`). Die erste Suche oder Verbindung initialisiert Bluetooth.

```tsx
import { useSyncExternalStore } from 'react';
import { bluetooth, validPower } from './ble';

// In deiner Komponente
const state = useSyncExternalStore(bluetooth.subscribe, bluetooth.getSnapshot);
const watts = state.bike?.values.watts;
const cadence = state.bike?.values.cadence;
const bpm = state.heartRate?.status === 'live' ? state.heartRate.value : undefined;
const canSetPower = (watts: number) =>
  state.control === 'ready' && !state.busy && validPower(watts, state.range);
```

Außerhalb von React liefert `bluetooth.getSnapshot()` den aktuellen Zustand. `bluetooth.subscribe(listener)` meldet Änderungen und gibt eine Funktion zum Abmelden zurück. Behandle den Zustand als schreibgeschützt.

## Aktionen für deine Bedienelemente

| Aktion | Aufruf | Zustand für die UI |
| --- | --- | --- |
| Rolle suchen | `bluetooth.scan('trainer')` | `state.scan` liefert `role`, `devices`, `active` und ggf. `error`. |
| Pulsgurt suchen | `bluetooth.scan('heart')` | Verwende die Geräte aus `state.scan.devices` für die gewählte Rolle. |
| Ohne Dienstfilter suchen | `bluetooth.scan(role, true)` | Hilft, wenn ein Gerät seinen Dienst bei der Suche nicht ankündigt. Bei der Verbindung wird der Dienst geprüft. |
| Suche beenden | `bluetooth.stopScan()` | Treffer bleiben sichtbar. `stopScan(true)` leert sie. Die Suche endet nach zehn Sekunden automatisch. |
| Rolle verbinden | `bluetooth.connect('trainer', device)` | Übergib das ausgewählte Gerät aus der Suche. `state.trainer` liefert `status`, `device` und ggf. `message`. |
| Pulsgurt verbinden | `bluetooth.connect('heart', device)` | `state.heart` hat dieselbe Struktur. Die Verbindung beendet die laufende Suche. |
| Rolle trennen | `bluetooth.disconnect('trainer')` | Verfügbar bei `state.trainer.status === 'connected'`. Die Trainerwerte werden beim Trennen geleert. |
| Pulsgurt trennen | `bluetooth.disconnect('heart')` | Verfügbar bei `state.heart.status === 'connected'`. Der Pulswert wird geleert. |
| Steuerung anfordern | `bluetooth.enableControl()` | Sobald die Rolle verbunden ist und `state.control === 'locked'` gilt. `ready` zeigt die bestätigte Freigabe. |
| Sollleistung setzen | `bluetooth.setPower(120)` | Bei freigegebener Steuerung, gültigem Sollwert und freiem Control Point. `state.target` enthält den zuletzt bestätigten Sollwert in Watt. |
| Training stoppen | `bluetooth.stop()` | Sendet den FTMS-Stoppbefehl bei freigegebener Steuerung. Nach Bestätigung wird der Sollwert geleert. |

Die asynchronen Aufrufe melden den Ausgang über den Zustand. Beobachte bei der Verbindung `state.trainer` bzw. `state.heart` und bei Trainerbefehlen `state.busy`, `state.feedback` und `state.target`. Aufrufe mit fehlenden Voraussetzungen senden keinen Befehl. Bei `state.control === 'reconnect'` trennst du die Rolle und verbindest sie erneut. Eine neue Verbindung erfordert eine neue Steuerfreigabe. Die Sollleistung wird erst durch einen erneuten Aufruf von `setPower` gesetzt.

## Live-Daten anzeigen

- `state.bike?.values.watts` ist die gemessene Leistung in Watt. `state.bike?.values.cadence` ist die Trittfrequenz in U/min. Die Rolle kann einzelne Werte auslassen. `state.bike?.at` ist der Empfangszeitpunkt in Millisekunden seit Unix-Epoche.
- `state.heartRate` enthält den Empfangszeitpunkt `at` und den Status `waiting`, `live`, `no-contact`, `no-value` oder `invalid`. Bei `live` enthält `value` den Puls in Schlägen pro Minute. `waiting` beginnt mit dem Abonnieren der Pulsmessung.
- `state.range` enthält den gemeldeten Leistungsbereich mit `min`, `max` und `step` in Watt, sofern die Rolle ihn bereitstellt. `validPower` prüft Ganzzahl, Grenzen und Schrittweite.
- `state.log` enthält die letzten bis zu 100 Meldungen zur Geräteverbindung und zu Trainerbefehlen. Bei unerwartetem Verbindungsabbruch wechselt das betroffene Gerät auf `lost` und seine Messwerte werden geleert.

Für den Hardwaretest auf iPhone oder iPad im Projektordner `npm run ios:sync` und `npm run ios:open` aufrufen. In Xcode auf dem Gerät starten und beim ersten Zugriff die Bluetooth-Berechtigung erteilen.

## ERG während eines Workouts

[WorkoutScreen.tsx](../screens/WorkoutScreen.tsx) erzeugt pro Training eine Instanz von [Erg](erg.ts). Der zweite Konstruktorparameter erhält Warnungen für die Statuszeile.

- `erg.start(watts)` nur bei bewusstem Start oder Fortsetzen aufrufen. Bei gesperrter Steuerung fordert die Instanz zuerst die Freigabe an.
- `erg.update(watts)` bei Änderungen von Sollleistung, Steuerfreigabe, Verbindung und bestätigtem Ziel aufrufen. Ein laufender Befehl wird abgewartet. Danach zählt das neueste Ziel. Die Schrittweite der Rolle wird berücksichtigt. Außerhalb des unterstützten Bereichs endet ERG mit einem Hinweis.
- `await erg.stop()` verwirft vorgemerkte Ziele und wartet auf den Stopp einer angesteuerten Rolle. Ohne neue Startaktion werden keine weiteren Wattwerte gesendet. Während ERG aktiv ist, keine parallelen manuellen Befehle an den Control Point senden.

Bei Verlust der Steuerung oder Verbindungsabbruch wird kein Sollwert automatisch erneut gesendet. Die simulierten Abläufe stehen in [erg.test.mjs](../../test/erg.test.mjs).
