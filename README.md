# Rolli

Die aktive Entwicklung findet in `rolli/` statt. Ich setze die Grundlagen des Projekts hier Schritt für Schritt selbst auf, damit ich den Aufbau und die einzelnen Entscheidungen nachvollziehen kann. Die bisherige Implementierung liegt als Hardware-Prototyp im Geschwisterordner [`prototype/`](../prototype/) und dient als Referenz für die Geräteanbindung und die bisherigen Hardwaretests.

## Neues Projekt lokal starten

Im Ordner `rolli/` ausführen:

```sh
npm ci
npm run dev
```

## Oberfläche

Der Einstieg liegt in [RolliApp.tsx](src/RolliApp.tsx). Die App verwendet React, Tailwind und lokal eingebundenes Roboto. Die Farben und gemeinsamen Styles stehen in [index.css](src/index.css).

- Auf der [Startseite](src/screens/Home.tsx) kannst du die FTP antippen und ändern. **Workout** öffnet den [Generator](src/screens/WorkoutSelector.tsx). Tagesform und Dauer bestimmen die Vorschau. Die Intervallpläne stehen in [workouts.ts](src/workouts.ts).
- Mit **Workout öffnen** und ▶ startest du das [Training](src/screens/WorkoutScreen.tsx). Ohne verbundenes Gerät läuft eine gekennzeichnete Demo. In der iOS-App kommen die Messwerte von [Rolle und Pulsgurt](src/ble/README.md). Über **HFmax** kannst du deine maximale Herzfrequenz für die Pulszonen hinterlegen. Die Demo nutzt 190 bpm.
- **INTERVAL** zählt die Restzeit des aktuellen Intervalls herunter. **TOTAL** zeigt die bisherige Trainingszeit.
- Im [Diagramm](src/screens/WorkoutChart.tsx) zeigt die weiße Linie die aktuelle Zeit. Die Flächen zeigen die Sollleistung. Orange steht für gemessene Watt auf der linken Achse. Rot steht für den Puls und Rosa für die Trittfrequenz auf der rechten Achse. Halte den Finger auf den bisherigen Verlauf und ziehe ihn, um Einzelwerte abzulesen.
- [ride.ts](src/ride.ts) verarbeitet pro Trainingssekunde einen Messpunkt. Nach drei Sekunden ohne frisches Signal bleibt die betreffende Kurve unterbrochen. Fehlende Werte zählen für den Durchschnitt nicht mit. Plus und Minus ändern die Sollleistung ab der aktuellen Position in Fünf-Prozent-Schritten. Die App sendet dabei keine ERG-Befehle.
- Beim Verlassen speichert Rolli bis zu 30 Zusammenfassungen samt Trainingsplan lokal. **Wiederholen** verwendet den Plan mit der aktuellen FTP. Die Messkurven bleiben bis zum Verlassen des Trainings sichtbar.

Zum Testen im Browser **Workout → Frisch → 20 Min. → Workout öffnen → ▶** wählen. Mit **⏭** kannst du zum nächsten Intervall springen. Die Logik prüfst du mit `npm test`, die Oberfläche mit `npm run lint` und `npm run build`. Für iOS im Ordner `rolli/` zuerst `npm run ios:sync` und dann `npm run ios:open` ausführen.

## Hardware-Prototyp · Phase 1

Die folgenden Start- und Testschritte sowie die Ergebnisse der Hardware-Abnahme beziehen sich auf `prototype/`. Die genannten Quellpfade sind relativ zu diesem Ordner.

Der Hardware-Prototyp verbindet einen FTMS-Trainer und optional einen separaten Bluetooth-Pulssensor. Er zeigt Ist-Leistung, bestätigte Soll-Leistung, Trittfrequenz und Puls. `src/ble/` enthält die Geräteanbindung, `src/main.tsx` den Testscreen.

### Start auf iPhone oder iPad

Voraussetzungen sind Node.js 22.18 oder neuer, Xcode 26 oder neuer und ein iPhone oder iPad mit iOS/iPadOS 15 oder neuer.

```sh
npm ci
npm test
npm run ios:sync
npm run ios:open
```

Im Xcode-Target **App** unter **Signing & Capabilities** dein Team auswählen, das gekoppelte Gerät als Ziel einstellen und mit **Run** starten. Beim ersten Bluetooth-Zugriff den Zugriff auf dem Gerät erlauben. Nach Änderungen an der Oberfläche oder Bluetooth-Logik erneut `npm run ios:sync` ausführen. `npm run dev` zeigt den Screen im Browser als Vorschau.

### Test an der Rolle

1. MyWhoosh und andere Trainer-Apps vollständig schließen. Den Suito‑T durch kurzes Treten wecken und bei Bedarf den Firmwarestand in Elite Upgrado nachsehen.
2. Unter **Geräte** den Trainer suchen und verbinden. Falls die gefilterte Suche leer bleibt, **Alle BLE-Geräte suchen** probieren. Beim Treten Ist-Watt und Trittfrequenz prüfen. Im Bluetooth-Protokoll stehen erkannte GATT-Dienste, FTMS-Steuerfähigkeit und der gemeldete Leistungsbereich.
3. **Steuerung freigeben** antippen und die FTMS-Bestätigung abwarten. Bei gleichmäßigem Treten die beiden passenden Sollwerte nacheinander antippen. Standard sind 100 und 130 W. Unter **Sollwerte anpassen** lassen sich beide Werte ändern. Für jeden Wechsel FTMS-Bestätigung und spürbare Widerstandsänderung getrennt prüfen. Anschließend **Stopp** antippen und Antwort sowie Verhalten der Rolle dokumentieren.
4. An der fēnix **Herzfrequenz senden** starten und warten, bis die Uhr einen Pulswert anzeigt. Danach den Pulssensor in der App suchen und verbinden. Bleibt die Anzeige leer, den Hinweis im Pulsfeld und die Einträge zu `2A37` im **Bluetooth-Protokoll** festhalten. Die Übertragung an der Uhr beenden und kontrollieren, dass die Trainerverbindung bestehen bleibt.
5. Die Bluetooth-Verbindung zur Rolle absichtlich unterbrechen, etwa durch Ausschalten der Rolle. **Verbindung verloren** sowie das Leeren der Trainerwerte prüfen. Nach dem Wiederverbinden das Bluetooth-Protokoll prüfen. Erst ein neuer Tipp auf **Steuerung freigeben** sendet die Steueranfrage. Erst ein anschließender Tipp auf einen Sollwert sendet wieder einen Leistungsbefehl.

### Hardware-Abnahme

| Prüfpunkt | Ergebnis |
| --- | --- |
| Datum, iPhone/iPad und Systemversion | 08.12.2026 · auf dem iPhone getestet |
| Trainer und Firmware | Suito‑T · Firmware offen |
| Erkannt und verbunden, plausible Watt und Trittfrequenz | Auf echter Hardware bestätigt |
| ERG-Sollwerte | Auf echter Hardware einstellbar · Werte, FTMS-Ergebnis-Codes und Widerstandsänderung im Detail noch offen |
| Stopp, FTMS-Ergebniscode und beobachtetes Verhalten | Offen |
| Trainerabbruch sichtbar, erneute Freigabe und Sollwertwahl erforderlich | Offen |
| fēnix-Modell, Live-Puls und Verhalten bei Pulsabbruch | fēnix 7 auf dem iPhone gefunden und verbunden. Beim ersten Versuch zeigte nur die Uhr einen Pulswert. Live-Puls beim erneuten Test in der App bestätigt. Verhalten bei Pulsabbruch noch offen. |
| Zweiter Trainer, falls separat vorhanden | Offen |

Phase 2 beginnt nach bestätigter ERG-Steuerung am Trainer. Die Pulsmessung kann separat geprüft werden.

Wenn die fēnix 7 einen Puls anzeigt und die App weiterhin **Verbunden, keine Pulsdaten** meldet, lässt sich die BLE-Übertragung separat mit der Aktivität **Virtuelles Laufen** auf der Uhr prüfen. Garmin dokumentiert diesen Modus auch für die Übertragung der Herzfrequenz an Drittanbieter-Apps. [Garmin-Handbuch zur fēnix 7](https://www8.garmin.com/manuals/webhelp/GUID-C001C335-A8EC-4A41-AB0E-BAC434259F92/EN-AU/GUID-9F45EF2C-D6D5-4583-B4C6-A386743B650A.html)

Die Paketformate und Ergebnis-Codes folgen den Spezifikationen für [Fitness Machine Service](https://www.bluetooth.com/specifications/specs/fitness-machine-service-1-0-1/) und [Heart Rate Service](https://www.bluetooth.com/specifications/specs/heart-rate-service-1-0/). Die iOS-Anbindung nutzt das [Capacitor BLE-Plugin](https://github.com/capacitor-community/bluetooth-le).
