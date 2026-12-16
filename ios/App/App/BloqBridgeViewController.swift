import UIKit
import Capacitor

/// The app's root view controller. It exists to register BLOQ's local Game Center, Store and Tracking plugins,
/// which are not npm packages and so is not picked up by `cap sync`.
class BloqBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(GameCenterPlugin())
        bridge?.registerPluginInstance(StorePlugin())
        bridge?.registerPluginInstance(TrackingPlugin())
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
}
