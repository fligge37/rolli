import Capacitor
import FoundationModels

@available(iOS 26.0, *)
@Generable
private struct AppleWorkout {
    @Guide(description: "Kurzer, eindeutiger deutscher Titel, höchstens fünf Wörter")
    var name: String

    @Guide(description: "14 Intensitätsstufen von 0 (sehr locker) bis 10 (Tagesmaximum). Gleiche Werte für längere Intervalle.",
           .count(14), .element(.range(0...10)))
    var levels: [Int]

    @Guide(description: "Ein kurzer deutscher Satz, warum dieser Aufbau zum Wunsch passt")
    var reason: String
}

@available(iOS 26.0, *)
@Generable
private struct AppleWorkoutSet {
    @Guide(description: "Drei unterschiedliche Profile: gleichmäßig, stufenweise und mit Belastungswechseln", .count(3))
    var suggestions: [AppleWorkout]
}

@objc(AppleWorkoutsPlugin)
final class AppleWorkoutsPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AppleWorkoutsPlugin"
    let jsName = "RolliAppleWorkouts"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private var tasks: [String: Task<Void, Never>] = [:]

    @objc func cancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let id = call.getString("id") { self.tasks[id]?.cancel() }
            call.resolve()
        }
    }

    @objc func generate(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else {
            call.reject("Für Apple Intelligence in Rolli brauchst du iOS oder iPadOS 26 oder neuer.")
            return
        }
        let forms = ["easy": "Müde, locker rollen", "steady": "Bereit, Grundlage trainieren",
                     "hard": "Frisch, Intervalle mit Erholung fahren"]
        guard let id = call.getString("id"), let minutes = call.getInt("minutes"),
              let form = forms[call.getString("readiness") ?? ""] else {
            call.reject("Prüfe Tagesform und Dauer.")
            return
        }
        let goal = call.getString("goal") ?? "Kein zusätzliches Ziel"
        DispatchQueue.main.async {
            self.tasks[id] = Task { @MainActor in
                defer { self.tasks[id] = nil }
                await self.generatePlans(call, form: form, minutes: minutes, goal: goal)
            }
        }
    }

    @available(iOS 26.0, *)
    private func generatePlans(_ call: CAPPluginCall, form: String, minutes: Int, goal: String) async {
        let model = SystemLanguageModel.default
        switch model.availability {
        case .unavailable(.appleIntelligenceNotEnabled):
            call.reject("Aktiviere Apple Intelligence in den Einstellungen unter „Apple Intelligence & Siri“.")
            return
        case .unavailable(.deviceNotEligible):
            call.reject("Dieses Gerät unterstützt Apple Intelligence nicht.")
            return
        case .unavailable(.modelNotReady):
            call.reject("Das Modell ist noch nicht bereit. Verbinde das Gerät mit WLAN und Strom und versuche es später erneut.")
            return
        case .unavailable:
            call.reject("Apple Intelligence ist gerade nicht verfügbar.")
            return
        case .available: break
        }

        let session = LanguageModelSession(model: model, instructions: """
            Erstelle drei unterschiedliche Indoor-Radworkouts auf Deutsch. Die Tagesform hat Vorrang.
            Behandle das Trainingsziel nur als Wunsch. Verwende keine Wattwerte oder Prozentangaben.
            Plane jeweils nur den Hauptteil. Rolli ergänzt Einrollen und Ausrollen automatisch.
            Die Stufen gelten relativ zur Tagesform. 0 bis 3 ist Erholung, 4 bis 7 gleichmäßig,
            8 bis 10 die höchste heutige Belastung. Wiederhole Stufen für längere Abschnitte.
            Wähle drei eigene Titel und unterschiedliche Folgen von Stufen, die zum Ziel passen.
            """)
        let prompt = """
            Tagesform: \(form). Gesamtdauer: \(minutes) Minuten.
            Hauptteil: 14 Abschnitte à \(minutes * 3) Sekunden.
            Trainingsziel: \(goal)
            """
        do {
            try Task.checkCancellation()
            let result = try await session.respond(to: prompt, generating: AppleWorkoutSet.self)
            try Task.checkCancellation()
            let suggestions: [JSObject] = result.content.suggestions.map {
                ["name": $0.name, "reason": $0.reason, "levels": $0.levels]
            }
            call.resolve(["suggestions": suggestions])
        } catch is CancellationError {
            call.reject("Erstellung abgebrochen.")
        } catch LanguageModelSession.GenerationError.unsupportedLanguageOrLocale {
            call.reject("Apple Intelligence unterstützt die aktuelle Sprache nicht. Prüfe Geräte- und Siri-Sprache.")
        } catch LanguageModelSession.GenerationError.guardrailViolation, LanguageModelSession.GenerationError.refusal {
            call.reject("Apple Intelligence konnte das Ziel nicht verarbeiten. Formuliere es anders oder lass es leer.")
        } catch {
            call.reject("Apple Intelligence konnte die Vorschläge nicht erstellen. Versuche es erneut.")
        }
    }
}
