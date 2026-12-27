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
- [ride.ts](src/ride.ts) verarbeitet pro Trainingssekunde einen Messpunkt. Nach drei Sekunden ohne frisches Signal bleibt die betreffende Kurve unterbrochen. Fehlende Werte zählen für den Durchschnitt nicht mit. Plus und Minus ändern die Sollleistung ab der aktuellen Position in Fünf-Prozent-Schritten.

## Drei Workout-Vorschläge mit OpenAI

### Privat auf iPhone und iPad

1. Im Ordner `rolli/` mit `npm run ios:sync` die App aktualisieren und über Xcode auf dem Gerät starten. Für den direkten Zugriff `VITE_WORKOUT_API_URL` weglassen.
2. **Workout** öffnen, Tagesform und Dauer wählen und bei Bedarf ein Trainingsziel ergänzen. **3 KI-Vorschläge erstellen** antippen.
3. Beim ersten Mal den vollständigen [OpenAI-API-Schlüssel](https://platform.openai.com/api-keys) eingeben und **Speichern und anfragen** wählen. Das pro Gerät einmal wiederholen. Die native App benötigt dafür weder eine `.env.local` noch einen laufenden Mac oder Rolli-Server.
4. Eine der drei Karten über **Workout öffnen** auswählen. Erst ▶ startet die Einheit. Nach der Auswahl läuft das Training offline.

Unter **API-Schlüssel verwalten** kannst du den Schlüssel ersetzen oder von diesem Gerät entfernen. Entfernen widerruft ihn nicht bei OpenAI. Die [native Erweiterung](ios/App/App/OpenAIPlugin.swift) speichert den Schlüssel im lokalen iOS-Schlüsselbund und sendet Anfragen direkt an OpenAI. Der Schlüssel gelangt weder in JavaScript noch in die App-Dateien. Die Geräte synchronisieren ihn nicht miteinander.

Der direkte Zugriff ist für die private Nutzung auf eigenen Geräten gedacht. Wer dein entsperrtes Gerät nutzt, kann damit kostenpflichtige Anfragen auslösen. Für eine Veröffentlichung empfiehlt [OpenAI einen eigenen Server](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety).

### Im Browser auf dem Mac

In `rolli/.env.local` neben `package.json` die Zeile `OPENAI_API_KEY=dein-schluessel` eintragen. Die Datei ist in Git ignoriert. Für den Schlüssel niemals das Präfix `VITE_` verwenden. `npm run dev` neu starten und die lokale Adresse im Browser öffnen. Vite stellt die API bei `dev` und `preview` auf demselben Rechner bereit.

### Ablauf und Schnittstelle

- [WorkoutSelector.tsx](src/screens/WorkoutSelector.tsx) ruft [getWorkoutSuggestions](src/workoutSuggestions.ts) auf. Eine Anfrage liefert drei Einträge mit `workout` und `reason`. Nur das gewählte `workout` geht an den Player. Bei einem Fehler bleibt das lokale Workout verfügbar.
- [openai.ts](src/openai.ts) enthält den gemeinsamen Prompt und das JSON-Schema für [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses). Rolli verwendet `gpt-5.4-mini` mit `store: false`. Tagesform, Dauer und das optionale Ziel (maximal 300 Zeichen) gehen an OpenAI. FTP, Trainerdaten und Verlauf bleiben in der App.
- [suggestionPlan.ts](src/suggestionPlan.ts) prüft drei unterschiedliche Profile mit je 14 FTP-Prozentwerten. Jeder Block dauert 5 % der Gesamtzeit. Rolli ergänzt 20 % Einrollen und 10 % Ausrollen. Die Obergrenzen für Müde, Bereit und Frisch liegen bei 62, 80 und 100 % FTP. Die App prüft die Wattwerte gegen den bekannten Leistungsbereich der Rolle.
- Mit `npm test` lassen sich die Anfragewege, Validierung und Übergabe an den Player ohne API-Schlüssel prüfen. Zum Gerätetest einen Schlüssel speichern, einen Vorschlag öffnen, die App neu starten und erneut Vorschläge anfordern. Nach dem Entfernen muss die nächste Anfrage wieder die Schlüsseleingabe öffnen.

### Optionaler eigener Server

`npm run api` startet den [Node-Server](server/start.ts) auf `127.0.0.1:8787`. `POST /api/workout-suggestions` erwartet JSON wie `{"readiness":"steady","minutes":45,"goal":"Ausdauer"}`. Der Server hat keine Benutzeranmeldung. Nur hinter einem zugriffsgeschützten HTTPS-Proxy betreiben. Bei einer statischen Web-App den Pfad unter derselben Domain an den Node-Server weiterleiten und den ursprünglichen Host-Header beibehalten.

Um den eigenen Server auch in der iOS-App zu verwenden, vor `npm run ios:sync` die vollständige Adresse als `VITE_WORKOUT_API_URL=https://dein-server.example/api/workout-suggestions` in `.env.local` setzen. Dann verwendet die App den Server und blendet die lokale Schlüsselverwaltung aus.

## ERG auf der Rolle

1. In der iOS-App zuerst die Rolle verbinden und die FTP prüfen. Bei einer kompatiblen FTMS-Rolle ist **ERG beim Start an** voreingestellt. Antippen schaltet ERG für den nächsten Start oder das Fortsetzen um.
2. Erst ▶ fordert die Steuerung an. Die Statuszeile zeigt die von der Rolle bestätigte Leistung. Der Trainingsplan steuert Rampen, Intervallwechsel, Überspringen und ±. Die Rolle kann in ganzen Watt oder größeren Schritten regeln.
3. Pause, Stopp und das reguläre Ende lösen einen FTMS-Stopp aus. Während des Trainings bleibt das iPhone wach. Wenn die App in den Hintergrund wechselt, versucht sie zu pausieren. Für den Hardwaretest im Vordergrund bleiben.
4. Bei einer Ablehnung oder einem Verbindungsverlust kann die Aufzeichnung ohne ERG weiterlaufen. Bei fehlender Stoppbestätigung die Rolle prüfen. Falls „Rolle neu verbinden“ erscheint, zuerst exportieren und dann auf der Startseite neu verbinden. Die App startet die Rolle nach einem Abbruch nicht selbstständig neu.

Die Anbindung steht in [erg.ts](src/ble/erg.ts). Hinweise zur Schnittstelle stehen in der [Bluetooth-Dokumentation](src/ble/README.md).

## Export und Wiederholen

Nach dem letzten Intervall oder über ■ kannst du **FIT exportieren** wählen. Im Browser wird die Datei heruntergeladen. Auf dem iPhone öffnet sich der Teilen-Dialog. Die Datei enthält Indoor-Radfahren, Startzeit, aktive Zeit, Pausen und die verfügbaren Messwerte für Watt, Puls und Trittfrequenz. Demo-Dateien sind im Namen gekennzeichnet.

- [Strava](https://www.strava.com/upload/select) nimmt die FIT-Datei über „Aktivität hochladen“ im Web an.
- [Garmin Connect](https://connect.garmin.com/modern/import-data) nimmt sie über „Daten importieren“ im Web an.
- [Suunto](https://www.suunto.com/Support/faq-articles/suunto-app/what-files-can-i-import-to-the-suunto-app/) benötigt für Trainingsdateien einen Partnerdienst. Auf iOS kannst du die Datei in RunGap öffnen und die Aktivität über „Share“ an dein verbundenes Suunto-Konto senden. Laut [RunGap](https://rungap.zendesk.com/hc/en-us/articles/360019914514-Using-Suunto-App-with-RunGap) ist dafür das kostenpflichtige „Swag Bag“ nötig. [RunGap unterstützt auch Strava und Garmin Connect](https://rungap.zendesk.com/hc/en-us/articles/25622936522130-Supported-Services).

Rolli hat keine Kontoverknüpfung und lädt nichts automatisch hoch. Bei abgebrochenem Teilen kannst du es erneut versuchen. Prüfe den Export vor der Rückkehr zur Übersicht. Danach ist ein erneuter Export dieser Fahrt aus Rolli nicht mehr möglich. Die iOS-App löscht ihre temporäre Kopie nach dem Teilen. Selbst gespeicherte Dateien bleiben am gewählten Ziel.

Für **Wiederholen** merkt sich Rolli unter `rolli.plans` bis zu 30 unterschiedliche Pläne, jeweils mit Intervallen und Dauer. Wiederholen verwendet deine aktuelle FTP. Alte Einträge unter `rolli.history` bleiben unberührt und liefern beim Umstieg die bisherigen Pläne. Neue Fahrten speichern keine Messwerte oder Zusammenfassungen im Verlauf.

[recording.ts](src/recording.ts) erfasst die Zeit unabhängig von übersprungenen Intervallen. [fit.ts](src/fit.ts) erzeugt die Aktivitätsdatei mit dem Garmin FIT SDK. [export.ts](src/export.ts) startet den Download oder übergibt die Datei an das [iOS-Plugin](ios/App/App/WorkoutPlugin.swift).

## Testen

Im Browser **Workout → Frisch → 20 Min. → Workout öffnen → ▶** wählen. Mit **⏭** kannst du zum nächsten Intervall springen. Mit ■ vorzeitig stoppen, die Demo exportieren, zur Übersicht zurückkehren, neu laden und den Plan wiederholen. Die Tests unter `npm test` simulieren eine FTMS-Rolle und lesen die erzeugten Dateien mit dem FIT SDK ein. Für die Oberfläche `npm run lint` und `npm run build` verwenden. Für iOS im Ordner `rolli/` zuerst `npm run ios:sync` und dann `npm run ios:open` ausführen.

Auf dem iPhone mit dem Suito-T noch prüfen, ob bestätigte Sollwerte und Widerstand bei ±, Intervallwechsel, Pause und Ende zusammenpassen. Anschließend den iOS-Export und den Import beim gewünschten Dienst testen.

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
