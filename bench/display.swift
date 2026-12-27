// display <width> <height>: switch the main display to that mode
import CoreGraphics
import Foundation

let display = CGMainDisplayID()
let modes = CGDisplayCopyAllDisplayModes(display, nil) as! [CGDisplayMode]
let wanted = CommandLine.arguments.dropFirst().compactMap { Int($0) }

guard let mode = modes.first(where: { [$0.width, $0.height] == wanted }) else {
    fatalError("No such mode: \(wanted)")
}

var config: CGDisplayConfigRef?
CGBeginDisplayConfiguration(&config)
CGConfigureDisplayWithDisplayMode(config, display, mode, nil)
let error = CGCompleteDisplayConfiguration(config, .forSession)

print("set", mode.width, mode.height, error.rawValue)
sleep(3)
