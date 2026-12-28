#!/bin/sh
# Regenerates UIKitBinding.sb, beside it, the binding of the messages the
# backend sends to UIKit, Foundation and QuartzCore, with `sable bindgen
# --objc`, and CoreGraphicsBinding.sb, of the few C functions of Core Graphics
# that make an image of pixels.
#
#     packages/platform-ios/src/generate.sh
#     packages/platform-ios/src/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# Runs on macOS with Xcode, over the SDK `xcrun --sdk iphonesimulator` names
# (iOS 27.2's when last run); SABLE names the sable to run.
#
# --bind names the messages one by one, so that nothing else of the
# frameworks' classes is bound; CFCGTypes.h is named for CGRect and CGPoint,
# whose names come only from a header that is named. The four messages that
# take a block, bindgen does not bind: they are UIKitBlocks.sb's. A message is
# sent through Sable.Interop's ObjCRuntime, which opens libobjc as the program
# runs, and UIKitFrameworks opens the frameworks: nothing links with either, and the
# bindings compile on every system. --internal keeps the declarations the
# module's own. `sable fix` takes out the types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/platform-ios/src/generate.sh packages/platform-ios/src/UIKitBinding.sb packages/platform-ios/src/CoreGraphicsBinding.sb
fi
sable=${SABLE:-sable}
sdk=$(xcrun --sdk iphonesimulator --show-sdk-path)
frameworks=$sdk/System/Library/Frameworks
target=--target=arm64-apple-ios17.0-simulator

messages="+[NSString stringWithUTF8String:],-[NSString UTF8String]"

# The device, the screen, power and the thermal state.
messages="$messages,+[UIDevice currentDevice],-[UIDevice model],-[UIDevice systemName],-[UIDevice systemVersion]"
messages="$messages,-[UIDevice setBatteryMonitoringEnabled:],-[UIDevice batteryLevel],-[UIDevice batteryState]"
messages="$messages,+[UIScreen mainScreen],-[UIScreen bounds],-[UIScreen scale],-[UIScreen maximumFramesPerSecond]"
messages="$messages,+[NSProcessInfo processInfo],-[NSProcessInfo thermalState],-[NSProcessInfo isLowPowerModeEnabled]"

# Files.
messages="$messages,+[NSBundle mainBundle],-[NSBundle bundlePath],-[NSBundle objectForInfoDictionaryKey:]"
messages="$messages,+[NSFileManager defaultManager],-[NSFileManager URLsForDirectory:inDomains:],-[NSFileManager temporaryDirectory],-[NSURL path]"

# The clipboard and URLs.
messages="$messages,+[UIPasteboard generalPasteboard],-[UIPasteboard hasStrings],-[UIPasteboard string],-[UIPasteboard setString:],-[UIPasteboard setItems:]"
messages="$messages,+[NSURL URLWithString:],+[UIApplication sharedApplication],-[UIApplication isIdleTimerDisabled],-[UIApplication setIdleTimerDisabled:]"
messages="$messages,+[NSDictionary dictionary],+[NSArray array],+[NSData dataWithBytes:length:],-[NSArray count],-[NSArray objectAtIndex:],-[NSDictionary objectForKey:]"

# The scene, the window and the view.
messages="$messages,-[UISceneConfiguration initWithName:sessionRole:],-[UISceneConfiguration setDelegateClass:],-[UISceneSession role]"
messages="$messages,-[UIWindow initWithWindowScene:],-[UIWindow setWindowScene:],-[UIWindow setRootViewController:],-[UIWindow makeKeyAndVisible]"
messages="$messages,-[UIViewController setView:],-[UIViewController setNeedsStatusBarAppearanceUpdate],-[UIViewController setNeedsUpdateOfHomeIndicatorAutoHidden]"
messages="$messages,-[UIViewController setNeedsUpdateOfScreenEdgesDeferringSystemGestures],-[UIViewController setNeedsUpdateOfSupportedInterfaceOrientations]"
messages="$messages,-[UIView initWithFrame:],-[UIView setMultipleTouchEnabled:],-[UIView setOpaque:],-[UIView setBackgroundColor:],-[UIView bounds],-[UIView layer]"
messages="$messages,-[UIView window],-[UIView setContentScaleFactor:],-[UIView safeAreaLayoutGuide],-[UILayoutGuide layoutFrame],-[UIView traitCollection]"
messages="$messages,-[UIView convertRect:fromCoordinateSpace:],-[UIScreen coordinateSpace],-[UITraitCollection userInterfaceStyle]"
messages="$messages,+[UIColor blackColor],-[UIResponder becomeFirstResponder],-[UIResponder resignFirstResponder]"
messages="$messages,-[CAMetalLayer setDrawableSize:],-[CALayer setContentsScale:],-[CALayer addSublayer:],-[CALayer setFrame:],-[CALayer setContents:],-[CALayer setContentsRect:]"
messages="$messages,+[CATransaction begin],+[CATransaction setDisableActions:],+[CATransaction commit]"

# The frame loop.
messages="$messages,+[CADisplayLink displayLinkWithTarget:selector:],-[CADisplayLink addToRunLoop:forMode:],-[CADisplayLink setPaused:]"
messages="$messages,+[NSRunLoop mainRunLoop]"
messages="$messages,-[NSObject performSelector:withObject:afterDelay:],-[NSObject performSelectorOnMainThread:withObject:waitUntilDone:]"
messages="$messages,+[NSObject cancelPreviousPerformRequestsWithTarget:]"

# Touches, keys and the keyboard.
messages="$messages,-[NSSet allObjects],-[UITouch locationInView:],-[UITouch force],-[UITouch maximumPossibleForce],-[UITouch timestamp]"
messages="$messages,-[UIPress key],-[UIPress timestamp],-[NSProcessInfo systemUptime],-[UIKey keyCode],-[UIKey modifierFlags],-[UIKey characters]"
messages="$messages,+[NSNotificationCenter defaultCenter],-[NSNotificationCenter addObserver:selector:name:object:],-[NSNotification userInfo],-[NSValue CGRectValue]"

messages="$messages,-[UIResponder reloadInputViews],-[UIResponder isFirstResponder],-[UIViewController presentedViewController]"

# A message box.
messages="$messages,-[CADisplayLink setPreferredFramesPerSecond:]"
messages="$messages,-[UIPasteboard hasImages]"
messages="$messages,-[UIPasteboard image]"
messages="$messages,-[UIPasteboard dataForPasteboardType:]"
messages="$messages,-[UIPasteboard setData:forPasteboardType:]"
messages="$messages,-[NSData bytes]"
messages="$messages,-[NSData length]"
messages="$messages,-[UIWindow windowScene]"
messages="$messages,-[UIWindowScene screen]"
messages="$messages,-[UITraitCollection displayScale]"
messages="$messages,-[UIScreen nativeScale]"
messages="$messages,-[UIApplication preferredContentSizeCategory]"
messages="$messages,-[UIEvent coalescedTouchesForTouch:]"

# Files the person picks.
messages="$messages,-[UIDocumentPickerViewController initForOpeningContentTypes:asCopy:],-[UIDocumentPickerViewController initForExportingURLs:asCopy:]"
messages="$messages,-[UIDocumentPickerViewController setDelegate:],-[UIDocumentPickerViewController setAllowsMultipleSelection:],-[UIDocumentPickerViewController setDirectoryURL:]"
messages="$messages,+[UTType typeWithFilenameExtension:],+[UTType typeWithIdentifier:],-[NSArray arrayByAddingObject:]"
messages="$messages,+[NSURL fileURLWithPath:isDirectory:],-[NSURL startAccessingSecurityScopedResource],-[NSURL stopAccessingSecurityScopedResource]"

# What the system opens the application with.
messages="$messages,-[UISceneConnectionOptions URLContexts],-[UISceneConnectionOptions userActivities],-[UIOpenURLContext URL],-[NSUserActivity webpageURL]"
messages="$messages,-[NSURL isFileURL],-[NSURL absoluteString]"

# Gamepads.
messages="$messages,+[GCController controllers],-[GCController extendedGamepad],-[GCController vendorName],-[GCController productCategory],-[GCController playerIndex]"
messages="$messages,-[GCExtendedGamepad leftThumbstick],-[GCExtendedGamepad rightThumbstick],-[GCExtendedGamepad dpad],-[GCExtendedGamepad leftTrigger],-[GCExtendedGamepad rightTrigger]"
messages="$messages,-[GCExtendedGamepad buttonA],-[GCExtendedGamepad buttonB],-[GCExtendedGamepad buttonX],-[GCExtendedGamepad buttonY],-[GCExtendedGamepad leftShoulder],-[GCExtendedGamepad rightShoulder]"
messages="$messages,-[GCExtendedGamepad leftThumbstickButton],-[GCExtendedGamepad rightThumbstickButton],-[GCExtendedGamepad buttonMenu],-[GCExtendedGamepad buttonOptions],-[GCExtendedGamepad buttonHome]"
messages="$messages,-[GCControllerDirectionPad xAxis],-[GCControllerDirectionPad yAxis],-[GCControllerDirectionPad up],-[GCControllerDirectionPad down],-[GCControllerDirectionPad left],-[GCControllerDirectionPad right]"
messages="$messages,-[GCControllerAxisInput value],-[GCControllerButtonInput value],-[GCControllerButtonInput isPressed]"

# A mouse or a trackpad.
messages="$messages,-[UITouch type],-[UIEvent buttonMask],-[UIGestureRecognizer initWithTarget:action:],-[UIGestureRecognizer locationInView:]"
messages="$messages,-[UIGestureRecognizer setAllowedTouchTypes:],-[UIView addGestureRecognizer:],-[UIPanGestureRecognizer setAllowedScrollTypesMask:]"
messages="$messages,-[UIPanGestureRecognizer translationInView:],-[UIPanGestureRecognizer setTranslation:inView:]"
messages="$messages,+[UIAlertController alertControllerWithTitle:message:preferredStyle:],-[UIAlertController addAction:],-[UIAlertController setPreferredAction:]"

"$sable" bindgen --objc "$frameworks/CoreFoundation.framework/Headers/CFCGTypes.h" \
    "$frameworks/UIKit.framework/Headers/UIKit.h" \
    "$frameworks/QuartzCore.framework/Headers/QuartzCore.h" \
    "$frameworks/GameController.framework/Headers/GameController.h" \
    "$frameworks/UniformTypeIdentifiers.framework/Headers/UniformTypeIdentifiers.h" \
    --bind "$messages" --internal --module Platform.iOS -o "$here/UIKitBinding.sb" \
    -- "$target" -isysroot "$sdk"
"$sable" bindgen "$frameworks/CoreGraphics.framework/Headers/CGColorSpace.h" \
    "$frameworks/CoreGraphics.framework/Headers/CGDataProvider.h" "$frameworks/CoreGraphics.framework/Headers/CGImage.h" \
    --dynamic CoreGraphicsLibrary --internal --module Platform.iOS -o "$here/CoreGraphicsBinding.sb" \
    -- "$target" -isysroot "$sdk"
# Core Graphics' own CGPoint, CGSize and CGRect are UIKitBinding.sb's too, and
# one module declares them once.
for type in CGPoint CGSize CGRect; do
    sed -i.orig "/^struct $type {\$/,/^}\$/d" "$here/CoreGraphicsBinding.sb"
done
rm -f "$here/CoreGraphicsBinding.sb.orig"
"$sable" fix "$here/UIKitBinding.sb" "$here/CoreGraphicsBinding.sb"
exec "$sable" fmt "$here/UIKitBinding.sb" "$here/CoreGraphicsBinding.sb"
