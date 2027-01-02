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

- Auf der [Startseite](src/screens/Home.tsx) kannst du FTP und **Gewicht** antippen und ändern. Rolli speichert das Gewicht lokal in kg (Standard 75 kg, z. B. 72,5). **Workout** öffnet den [Generator](src/screens/WorkoutSelector.tsx). Tagesform und Dauer bestimmen die Vorschau. Die Intervallpläne stehen in [workouts.ts](src/workouts.ts).
- Mit **Workout öffnen** und ▶ startest du das [Training](src/screens/WorkoutScreen.tsx). Ohne verbundenes Gerät läuft eine gekennzeichnete Demo. In der iOS-App kommen die Messwerte von [Rolle und Pulsgurt](src/ble/README.md). Über **HFmax** kannst du deine maximale Herzfrequenz für die Pulszonen hinterlegen. Die Demo nutzt 190 bpm.
- **INTERVAL** zählt die Restzeit des aktuellen Intervalls herunter. **TOTAL** zeigt die bisherige Trainingszeit.
- **KILOMETER** zeigt die geschätzte Distanz auf einer flachen, windstillen Strecke. [rideMetrics.ts](src/rideMetrics.ts) berechnet Beschleunigung und Ausrollen aus den gemessenen Watt, Körpergewicht, 8 kg Fahrradgewicht, Luft- und Rollwiderstand sowie Antriebsverlusten.
- Ziehe vor dem Start oder während des Trainings mit dem Finger über das **Diagramm**. Über dem Profil siehst du die Zeit und die geplante Leistung in Watt für diese Stelle. Die Anzeige berücksichtigt die FTP und die dort eingestellte Intensität. Für aufgezeichnete Zeitpunkte siehst du wie bisher die Messwerte.
- **KCAL** schätzt pro Kilojoule geleisteter Arbeit eine Kilokalorie. Ohne Wattwerte bleiben beide Kacheln leer. Bei Messlücken oder Pausen bleiben die Summen erhalten. Ein Intervallsprung erhöht sie nicht. Zum Prüfen ergibt eine Stunde bei konstant 200 W und 75 kg rund 33,8 km und 720 kcal.
- **WATT**, **HR** und **RPM** zeigen oben den jeweils neuesten Sekundenwert. Intervall- und Gesamtdurchschnitte sowie FIT-Export verwenden ebenfalls die ungeglätteten Messwerte.
- Nur im [Diagramm](src/screens/WorkoutChart.tsx) zeigen die drei Kurven und die Werte beim Antippen den [gleitenden Durchschnitt der letzten drei Sekunden](src/recording.ts). Die weiße Linie zeigt die aktuelle Zeit. Die Flächen zeigen die Sollleistung. Orange steht für gemessene Watt auf der linken Achse. Rot steht für den Puls und Rosa für die Trittfrequenz auf der rechten Achse. Halte den Finger auf den bisherigen Verlauf und ziehe ihn, um die Werte abzulesen.
- [ride.ts](src/ride.ts) verarbeitet pro Trainingssekunde einen Messpunkt. Nach drei Sekunden ohne frisches Signal bleibt die betreffende Kurve unterbrochen. Fehlende Werte zählen für den Durchschnitt nicht mit. Plus und Minus ändern die Sollleistung ab der aktuellen Position in Fünf-Prozent-Schritten.

## Drei Workout-Vorschläge mit Apple Intelligence

1. Auf dem iPhone 15 Pro oder iPad Air M3 mindestens iOS bzw. iPadOS 26 installieren. Unter **Einstellungen → Apple Intelligence & Siri** Apple Intelligence aktivieren und den Modelldownload abwarten.
2. Im Ordner `rolli/` mit `npm run ios:sync` die App aktualisieren und sie über Xcode auf dem Gerät starten.
3. **Workout** öffnen, Tagesform und Dauer wählen. Als optionales Ziel zum Beispiel „Längere Anstiege fahren“ eingeben und **3 KI-Vorschläge erstellen** antippen.
4. Eine der drei Karten über **Workout öffnen** auswählen und vor dem Start das Profil prüfen. Erst ▶ startet die Einheit.
5. Mit ■ kommst du vor dem Start zur gleichen Stelle in der Auswahl zurück. Auch wenn du auf der Startseite die FTP änderst und wieder **Workout** öffnest, bleiben die drei Profile erhalten. Rolli berechnet die Wattwerte mit der aktuellen FTP.

Die Auswahl bleibt für die laufende App-Sitzung erhalten. Änderst du Tagesform, Dauer oder Trainingsziel, wechselt Rolli wie bei **Lokales Workout anzeigen** zur lokalen Vorschau.

Die Vorschläge entstehen ausschließlich auf dem Gerät und funktionieren nach dem Modelldownload offline. Im Browser und bei fehlender Modellverfügbarkeit bleibt das lokale Workout nutzbar.

[getWorkoutSuggestions](src/workoutSuggestions.ts) übergibt Tagesform, Dauer und Ziel an [AppleWorkoutsPlugin.swift](ios/App/App/AppleWorkoutsPlugin.swift). Das Plugin erzeugt mit Apples [Foundation Models](https://developer.apple.com/documentation/foundationmodels/) drei Vorschläge mit Titel, Begründung und je 14 Intensitätsstufen von 0 bis 10.

[suggestionPlan.ts](src/suggestionPlan.ts) prüft die Profile und rechnet die Stufen auf den Bereich von 40 % FTP bis zur Obergrenze der gewählten Tagesform um. Für Müde, Bereit und Frisch liegen die Obergrenzen bei 62, 80 und 100 % FTP. Jeder Block dauert 5 % der Gesamtzeit. Rolli ergänzt 20 % Einrollen und 10 % Ausrollen und prüft die Wattwerte gegen den bekannten Leistungsbereich der Rolle.

## ERG auf der Rolle

1. In der iOS-App zuerst die Rolle verbinden und die FTP prüfen. Bei einer kompatiblen FTMS-Rolle ist **ERG beim Start an** voreingestellt. Antippen schaltet ERG für den nächsten Start oder das Fortsetzen um.
2. Erst ▶ fordert die Steuerung an. Die Statuszeile zeigt die von der Rolle bestätigte Leistung. Der Trainingsplan steuert Rampen, Intervallwechsel, Überspringen und ±. Die Rolle kann in ganzen Watt oder größeren Schritten regeln.
3. Pause, Stopp und das reguläre Ende lösen einen FTMS-Stopp aus. Während des Trainings bleibt das iPhone wach. Wenn die App in den Hintergrund wechselt, versucht sie zu pausieren. Für den Hardwaretest im Vordergrund bleiben.
4. Bei einer Ablehnung oder einem Verbindungsverlust kann die Aufzeichnung ohne ERG weiterlaufen. Bei fehlender Stoppbestätigung die Rolle prüfen. Falls „Rolle neu verbinden“ erscheint, zuerst exportieren und dann auf der Startseite neu verbinden. Die App startet die Rolle nach einem Abbruch nicht selbstständig neu.

Die Anbindung steht in [erg.ts](src/ble/erg.ts). Hinweise zur Schnittstelle stehen in der [Bluetooth-Dokumentation](src/ble/README.md).

## Unterbrochene Workouts

Rolli speichert den ersten Messpunkt und danach alle fünf Sekunden einen lokalen Zwischenstand in IndexedDB. Pause, Wechsel in den Hintergrund, Intervallsprung, Änderungen an Intensität oder ERG und das Trainingsende lösen ebenfalls eine Sicherung aus. Ein harter Abbruch kann die Messwerte seit der letzten erfolgreichen Sicherung kosten. Beim Wechsel in den Hintergrund kann das System einen laufenden Schreibvorgang unterbrechen.

Nach einem Neustart erscheint die gesicherte Fahrt auf der Startseite. Verbinde dort zuerst deine Geräte. **Fortsetzen** öffnet die Fahrt pausiert mit den bisherigen Einstellungen. Erst ▶ startet die Aufzeichnung und gegebenenfalls die ERG-Steuerung. Die Unterbrechung zählt als Pause. **Zum Abschluss** führt direkt zu Export und Speichern. **Verwerfen** löscht den Zwischenstand nach Rückfrage.

Zum Testen eine Demo starten, die Intensität ändern, kurz warten und die Seite neu laden. Die Fahrt wieder öffnen, mit ▶ fortsetzen und mit ■ beenden. Nach dem Speichern und einem weiteren Neuladen sollte die Fahrt nur noch im Verlauf erscheinen.

## Export und Wiederholen

Nach dem letzten Intervall oder über ■ kannst du **FIT exportieren** wählen. Im Browser wird die Datei heruntergeladen. Auf dem iPhone öffnet sich der Teilen-Dialog. Die Datei enthält Indoor-Radfahren, Startzeit, aktive Zeit, Pausen und die verfügbaren Messwerte für Watt, Puls und Trittfrequenz. Bei vorhandenen Wattwerten enthält sie auch die berechnete Strecke, Geschwindigkeit und Kalorien. Das Körpergewicht wird nicht exportiert. Demo-Dateien sind im Namen gekennzeichnet.

Direkter FIT-Export, späterer Export aus dem Verlauf und Strava verwenden dieselben ungeglätteten Sekundenwerte. Rolli übernimmt pro Sekunde den jeweils letzten Sensorwert, sofern er jünger als drei Sekunden ist. Das ist kein Mitschnitt jedes Bluetooth-Pakets. Der gleitende Durchschnitt wird ausschließlich für das Diagramm gebildet. Im FIT-Format bleiben halbe U/min über `fractionalCadence` erhalten. Negative Leistung bleibt lokal gespeichert und wird im vorzeichenlosen FIT-Leistungsfeld ausgelassen. Echte Nullwerte werden übertragen.

Die Datei kannst du auf den Webseiten von [Garmin Connect](https://connect.garmin.com/app/import-data), [Suunto](https://fit.suunto.com/) und [Strava](https://www.strava.com/upload/select) importieren. **FIT exportieren** funktioniert unabhängig von der Strava-Verbindung und löst selbst keinen Upload aus. Für neue Fahrten kannst du unter **Vergangene Workouts** die Fahrt öffnen und erneut **FIT exportieren** wählen.

### Strava auf dem iPhone oder iPad

1. Melde dich auf [strava.com/settings/api](https://www.strava.com/settings/api) an und registriere deine eigene App. Trage bei **Authorization Callback Domain** nur `localhost` ein. Bei Bedarf kannst du das [App-Icon](ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png) verwenden. [Strava](https://developers.strava.com/docs/getting-started/) setzt für die Registrierung ein Abo voraus und lässt bei neuen Apps zunächst nur das eigene Konto zu.
2. Rolli über Xcode auf dem Gerät starten. Zum Einrichten reicht eine kurze Demo ohne Sensoren. Nach ■ auf **Strava einrichten** tippen. Gib die **Client ID** und das **Client Secret** im nativen Dialog ein und erlaube den Upload von Aktivitäten. Die Demo wird dabei nicht gesendet. Du kannst die Einrichtung auch beim ersten echten Upload erledigen.
3. Am Ende einer echten Fahrt **Auf Strava hochladen** wählen. Prüfe den Kontonamen und bestätige mit **Hochladen**. Rolli übermittelt die FIT-Datei einschließlich der aufgezeichneten Messwerte direkt an Strava. Die Sichtbarkeit richtet sich nach deinen Strava-Einstellungen. Warte auf **Auf Strava gespeichert**. Falls **Strava-Status prüfen** erscheint, fragt Rolli den laufenden Upload erneut ab.
4. Über **FIT exportieren** kannst du dieselbe Fahrt zusätzlich für Garmin sichern. Wer nur Suunto nutzt, wählt einfach **FIT exportieren** und lässt Strava aus. Bei unklarer Rückmeldung vor einem erneuten Versuch erst auf Strava prüfen, ob die Fahrt schon vorhanden ist.

**Verbindung entfernen** geht über **Strava einrichten** bei einer Demo oder den Bestätigungsdialog einer echten Fahrt. Wähle **Zugang vom Gerät entfernen**. Damit löschst du die lokalen Zugangsdaten. Die Freigabe bei Strava kannst du separat unter [Meine Apps](https://www.strava.com/settings/apps) widerrufen.

Der Einstieg für beide Wege liegt in [export.ts](src/export.ts). [StravaPlugin.swift](ios/App/App/StravaPlugin.swift) speichert die App-Zugangsdaten und Tokens im lokalen iOS-Schlüsselbund des entsperrten Geräts. [StravaAPI.swift](ios/App/App/StravaAPI.swift) nutzt [OAuth mit activity:write](https://developers.strava.com/docs/authentication/) und den [FIT-Upload](https://developers.strava.com/docs/uploads/). Die Rückleitung über `de.floriangeiger.rolli://localhost/strava` erfolgt über die iOS-Anmeldesitzung. Es muss kein Server auf dem Mac laufen. Die Zugangsdaten gehören weder in die WebView noch in die Projektdateien. Für die private Nutzung richtest du jedes Gerät einzeln ein. Wer dein entsperrtes Gerät nutzt, kann Uploads für dein Konto bestätigen. Für eine öffentliche App mit gemeinsamem Client Secret müsste die Architektur angepasst werden.

`npm test` prüft unter anderem die getrennten Exportwege. Den nativen API-Test mit simulierten Antworten kannst du auf dem Mac lokal ausführen.

```sh
swiftc ios/App/App/StravaAPI.swift test/StravaAPITest.swift -o "$TMPDIR/rolli-strava-test"
"$TMPDIR/rolli-strava-test"
```

### Vergangene Workouts

Wenn du nach dem Training zur Übersicht zurückkehrst, legt Rolli die Fahrt unter **Vergangene Workouts** ab. Die Kachel zeigt Datum, aktive Zeit und bei vorhandenen Wattwerten auch Durchschnittsleistung, Kilometer und kcal. Jede Wiederholung erhält einen eigenen Eintrag. Demos sind gekennzeichnet.

Tippe die Kachel an, um die [Rückschau](src/screens/WorkoutReview.tsx) mit dem damaligen Diagramm zu öffnen. **TOTAL** zeigt aktive Zeit und Plandauer. **INTERVALLE** zeigt, in wie vielen der geplanten Intervalle Rolli mindestens eine Sekunde aufgezeichnet hat. **Wiederholen** öffnet den ursprünglichen Plan mit aktueller FTP und aktuellem Gewicht. Erst ▶ startet die neue Einheit.

Der [Verlauf](src/history.ts) umfasst bis zu 30 Einträge auf diesem Gerät. [storage.ts](src/storage.ts) verwaltet die IndexedDB-Datenbank `rolli.charts` (Version 2). Beim Abschluss speichert eine Transaktion die Zusammenfassungen in `history`, legt die Rohdaten mit Startzeit und aktiven Zeitabschnitten in `charts` ab und entfernt den zugehörigen Zwischenstand aus `drafts`. Beim Entfernen der ältesten Fahrt entfallen auch ihre Rohdaten. Sichere wichtige FIT-Dateien daher zusätzlich außerhalb der App.

Beim ersten Speichern übernimmt Rolli den bisherigen Verlauf aus `rolli.rides`, `rolli.plans` oder `rolli.history`. Ältere Diagramme und Pläne bleiben sichtbar. Für sie ist kein vollständiger FIT-Export möglich, weil die ungeglätteten Sekundenwerte und Zeitabschnitte fehlen.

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
