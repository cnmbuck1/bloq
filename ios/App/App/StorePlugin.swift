// BLOQ in-app purchases (Build 16): one non-consumable, "Remove Ads", through StoreKit 2. NOT YET VERIFIED ON A DEVICE.
//
// Registered by BloqBridgeViewController (it is not an npm package). No server: StoreKit 2 signs and verifies every
// transaction on the device, and Transaction.currentEntitlements is the source of truth for "owns Remove Ads".
// Needed in App Store Connect: a Non-Consumable in-app purchase whose Product ID matches REMOVE_ADS_PRODUCT in
// src/platform/store.ts. Until it exists (and is "Ready to Submit" or approved), getProduct returns nothing and the
// game hides the price.

import Capacitor
import StoreKit

@objc(StorePlugin)
public class StorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StorePlugin"
    public let jsName = "Store"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProduct", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entitlements", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
    ]

    private var updates: Task<Void, Never>?

    override public func load() {
        // Purchases that finish outside the app's own purchase call (Ask to Buy approval, a purchase made on another
        // device, a refund) arrive here. Finish them and tell the game.
        updates = Task.detached { [weak self] in
            for await result in Transaction.updates {
                guard case .verified(let tx) = result else { continue }
                await tx.finish()
                self?.notifyListeners("entitlementsChanged", data: ["productId": tx.productID, "revoked": tx.revocationDate != nil])
            }
        }
    }

    deinit { updates?.cancel() }

    @objc func getProduct(_ call: CAPPluginCall) {
        guard let id = call.getString("productId") else { call.reject("productId is required"); return }
        Task {
            do {
                guard let p = try await Product.products(for: [id]).first else { call.resolve(["found": false]); return }
                call.resolve(["found": true, "id": p.id, "title": p.displayName, "description": p.description, "price": p.displayPrice])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("productId") else { call.reject("productId is required"); return }
        Task {
            do {
                guard let p = try await Product.products(for: [id]).first else { call.resolve(["state": "unavailable"]); return }
                let result = try await p.purchase()
                switch result {
                case .success(let verification):
                    guard case .verified(let tx) = verification else { call.resolve(["state": "unverified"]); return }
                    await tx.finish()
                    call.resolve(["state": "purchased", "productId": tx.productID])
                case .pending:
                    call.resolve(["state": "pending"])
                case .userCancelled:
                    call.resolve(["state": "cancelled"])
                @unknown default:
                    call.resolve(["state": "unknown"])
                }
            } catch {
                call.resolve(["state": "failed", "error": error.localizedDescription])
            }
        }
    }

    /// Product ids the player currently owns (verified, not refunded).
    @objc func entitlements(_ call: CAPPluginCall) {
        Task { call.resolve(["owned": await StorePlugin.owned()]) }
    }

    /// "Restore Purchases": asks the App Store to sync (may show an Apple ID sign-in), then reports what is owned.
    @objc func restore(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
                call.resolve(["owned": await StorePlugin.owned()])
            } catch {
                call.resolve(["owned": await StorePlugin.owned(), "error": error.localizedDescription])
            }
        }
    }

    private static func owned() async -> [String] {
        var ids: [String] = []
        for await result in Transaction.currentEntitlements {
            if case .verified(let tx) = result, tx.revocationDate == nil { ids.append(tx.productID) }
        }
        return ids
    }
}
