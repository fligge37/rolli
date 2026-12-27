import UIKit
import Capacitor

final class RolliViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(WorkoutPlugin())
        bridge?.registerPluginInstance(StravaPlugin())
        bridge?.registerPluginInstance(AppleWorkoutsPlugin())
    }
}

@objc(WorkoutPlugin)
final class WorkoutPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "WorkoutPlugin"
    let jsName = "Workout"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareFit", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepAwake", returnType: CAPPluginReturnPromise)
    ]

    private let folder = FileManager.default.temporaryDirectory.appendingPathComponent("RolliFIT", isDirectory: true)

    override func load() {
        // Clean up any interrupted share from a previous launch.
        try? FileManager.default.removeItem(at: folder)
    }

    @objc func keepAwake(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = call.getBool("active") ?? false
            call.resolve()
        }
    }

    @objc func shareFit(_ call: CAPPluginCall) {
        guard let encoded = call.getString("data"), let data = Data(base64Encoded: encoded),
              let name = call.getString("name"), name.hasSuffix(".fit"),
              name == (name as NSString).lastPathComponent else {
            call.reject("Ungültige FIT-Datei.")
            return
        }
        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController, controller.presentedViewController == nil else {
                call.reject("Teilen ist gerade nicht verfügbar.")
                return
            }
            let file = self.folder.appendingPathComponent(name)
            do {
                try FileManager.default.createDirectory(at: self.folder, withIntermediateDirectories: true)
                try data.write(to: file, options: [.atomic, .completeFileProtection])
            } catch {
                call.reject("FIT-Datei konnte nicht erstellt werden.", nil, error)
                return
            }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            if let popover = sheet.popoverPresentationController {
                let bounds = controller.view.bounds
                popover.sourceView = controller.view
                popover.sourceRect = CGRect(x: bounds.midX, y: bounds.midY, width: 1, height: 1)
                popover.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { _, completed, _, error in
                try? FileManager.default.removeItem(at: file)
                if let error = error {
                    call.reject("Teilen fehlgeschlagen.", nil, error)
                } else {
                    call.resolve(["completed": completed])
                }
            }
            controller.present(sheet, animated: true)
        }
    }
}
