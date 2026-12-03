import UIKit
import Capacitor

/// The app's root view controller. It exists to register BLOQ's local Game Center and Store plugins,
/// which are not npm packages and so is not picked up by `cap sync`.
class BloqBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(GameCenterPlugin())
        bridge?.registerPluginInstance(StorePlugin())
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
}
