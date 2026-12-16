// BLOQ's App Tracking Transparency prompt (1.0.1, after App Review could not find the prompt on 1.0 (115)).
//
// Registered by BloqBridgeViewController. The ads layer (src/platform/ads.ts) asks for tracking here, before the
// Google Mobile Ads SDK is started or any ad is loaded.
//
// Why not the AdMob plugin's own requestTrackingAuthorization: it calls Apple's API from a background thread and
// resolves without the answer. Since iOS 17.4 Apple's request also returns "not determined" straight away, without
// showing anything, when the app isn't fully active (still launching, a system sheet on screen, iPad windowing).
// This plugin always asks on the main thread, only once the app is active, and asks again on the next activation if
// iOS skipped the prompt, so the prompt reliably shows on iPhone and on iPad.

import AppTrackingTransparency
import Capacitor
import UIKit

@objc(TrackingPlugin)
public class TrackingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TrackingPlugin"
    public let jsName = "Tracking"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
    ]

    private var pending: [CAPPluginCall] = []
    private var observer: NSObjectProtocol?
    private var attempts = 0

    @objc public func status(_ call: CAPPluginCall) {
        call.resolve(["status": Self.name(ATTrackingManager.trackingAuthorizationStatus)])
    }

    /// Shows Apple's prompt if the player hasn't answered it yet, and resolves with the answer.
    @objc public func request(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard ATTrackingManager.trackingAuthorizationStatus == .notDetermined else {
                call.resolve(["status": Self.name(ATTrackingManager.trackingAuthorizationStatus)])
                return
            }
            self.pending.append(call)
            if self.pending.count == 1 { self.attempts = 0; self.askWhenActive() }
        }
    }

    private func askWhenActive() {
        if UIApplication.shared.applicationState == .active {
            // A short beat after becoming active, so the prompt isn't dropped while the window is still settling.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.ask() }
            return
        }
        guard observer == nil else { return }
        observer = NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { [weak self] _ in
            guard let self else { return }
            if let o = self.observer { NotificationCenter.default.removeObserver(o) }
            self.observer = nil
            self.askWhenActive()
        }
    }

    private func ask() {
        guard UIApplication.shared.applicationState == .active else { askWhenActive(); return }
        attempts += 1
        ATTrackingManager.requestTrackingAuthorization { status in
            DispatchQueue.main.async {
                // iOS answered without showing the prompt (the app lost focus at that moment): try once more on the
                // next activation instead of giving up for good.
                if status == .notDetermined && self.attempts < 3 {
                    if self.observer == nil { self.waitForNextActivation() }
                    return
                }
                self.finish(status)
            }
        }
    }

    private func waitForNextActivation() {
        observer = NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { [weak self] _ in
            guard let self else { return }
            if let o = self.observer { NotificationCenter.default.removeObserver(o) }
            self.observer = nil
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.ask() }
        }
        // If the app is in fact still active, nothing will fire: ask again shortly instead.
        if UIApplication.shared.applicationState == .active {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) {
                guard self.observer != nil else { return }
                if let o = self.observer { NotificationCenter.default.removeObserver(o) }
                self.observer = nil
                self.ask()
            }
        }
    }

    private func finish(_ status: ATTrackingManager.AuthorizationStatus) {
        let calls = pending
        pending = []
        for c in calls { c.resolve(["status": Self.name(status)]) }
    }

    private static func name(_ s: ATTrackingManager.AuthorizationStatus) -> String {
        switch s {
        case .authorized: return "authorized"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "notDetermined"
        @unknown default: return "unknown"
        }
    }
}
