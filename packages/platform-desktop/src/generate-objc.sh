#!/bin/sh
# Regenerates MacOSBinding.sb, beside it, the binding of the messages the
# macOS services send to AppKit, Foundation and UserNotifications, with `sable bindgen --objc`.
#
#     packages/platform-desktop/src/generate-objc.sh
#
# Runs on macOS, over the SDK `xcrun --show-sdk-path` names; SABLE names the
# sable to run.
#
# --bind names the messages one by one, so that nothing else of the
# frameworks' classes is bound; AppKit.h brings every header of it and Foundation,
# and CFCGTypes.h is named besides for CGRect and CGPoint, whose names come
# only from a header that is named. A message is sent through
# Sable.Interop's ObjCRuntime, which opens libobjc as the program runs, and
# MacOSFrameworks opens the frameworks: nothing links with either, and the
# binding compiles on every system. --internal keeps the declarations the
# module's own. `sable fix` takes out the types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
frameworks=$(xcrun --show-sdk-path)/System/Library/Frameworks

messages="+[NSString stringWithUTF8String:]"
messages="$messages,+[NSUserDefaults standardUserDefaults],-[NSUserDefaults persistentDomainForName:]"
messages="$messages,+[NSProcessInfo processInfo],-[NSProcessInfo thermalState],-[NSProcessInfo isLowPowerModeEnabled]"
messages="$messages,+[NSColorSpace sRGBColorSpace],-[NSColor colorUsingColorSpace:]"
for component in red green blue alpha; do
    messages="$messages,-[NSColor ${component}Component]"
done
for color in controlAccent alternateSelectedControlText windowBackground label link control controlText \
    separator textBackground text selectedContentBackground disabledControlText; do
    messages="$messages,+[NSColor ${color}Color]"
done

# MacOSMenu's and the application hidden (DesktopPlatform.hideApplication).
messages="$messages,+[NSApplication sharedApplication],-[NSApplication mainMenu],-[NSApplication hide:]"
messages="$messages,-[NSApplication unhide:],-[NSApplication isHidden],-[NSMenu numberOfItems]"
messages="$messages,-[NSMenu itemAtIndex:],-[NSMenuItem submenu],-[NSMenuItem action],-[NSMenuItem setKeyEquivalent:]"
messages="$messages,-[NSNumber boolValue],-[NSDictionary objectForKey:]"

# MacOSMenuBar's: the menus an application gives.
messages="$messages,-[NSApplication setMainMenu:],-[NSApplication windowsMenu],-[NSApplication setWindowsMenu:]"
messages="$messages,-[NSApplication helpMenu],-[NSApplication setHelpMenu:],-[NSApplication currentEvent]"
messages="$messages,-[NSMenu initWithTitle:],-[NSMenu addItem:],-[NSMenu setAutoenablesItems:]"
messages="$messages,-[NSMenuItem initWithTitle:action:keyEquivalent:],+[NSMenuItem separatorItem],-[NSMenuItem setSubmenu:]"
messages="$messages,-[NSMenuItem setKeyEquivalentModifierMask:],-[NSMenuItem setTarget:],-[NSMenuItem setTag:],-[NSMenuItem tag]"
messages="$messages,-[NSMenuItem setEnabled:],-[NSMenuItem setState:],-[NSEvent type],-[NSEvent keyCode]"

# MacOSTitleBar's: a title bar the application draws in.
messages="$messages,-[NSResponder nextResponder],-[NSResponder setNextResponder:],-[NSView frame],-[NSView superview]"
messages="$messages,-[NSView convertRect:toView:],-[NSWindow frame],-[NSWindow styleMask],-[NSWindow setStyleMask:]"
messages="$messages,-[NSWindow contentView],-[NSWindow contentLayoutRect],-[NSWindow toolbar],-[NSWindow setToolbar:]"
messages="$messages,-[NSWindow setToolbarStyle:],-[NSWindow setTitleVisibility:],-[NSWindow setTitlebarAppearsTransparent:]"
messages="$messages,-[NSWindow setMovable:],-[NSWindow standardWindowButton:],-[NSWindow performWindowDragWithEvent:]"
messages="$messages,-[NSWindow performZoom:],-[NSWindow performMiniaturize:],-[NSToolbar setVisible:]"
messages="$messages,-[NSEvent clickCount],-[NSEvent locationInWindow],-[NSUserDefaults stringForKey:],-[NSString UTF8String]"

# MacOSFiles': the Trash, the Finder and the recent items.
messages="$messages,+[NSURL fileURLWithPath:],-[NSURL path],+[NSFileManager defaultManager]"
messages="$messages,-[NSFileManager trashItemAtURL:resultingItemURL:error:],-[NSError code],-[NSError localizedDescription]"
messages="$messages,+[NSWorkspace sharedWorkspace],-[NSWorkspace activateFileViewerSelectingURLs:]"
messages="$messages,+[NSDocumentController sharedDocumentController],-[NSDocumentController noteNewRecentDocumentURL:]"
messages="$messages,-[NSDocumentController clearRecentDocuments:],-[NSDocumentController recentDocumentURLs]"
messages="$messages,-[NSApplication delegate],-[NSMutableArray addObject:],-[NSArray count],-[NSArray objectAtIndex:]"

# What was copied, left on the pasteboard as the program quits (MacOSPasteboard).
messages="$messages,+[NSPasteboard generalPasteboard],-[NSPasteboard changeCount],-[NSPasteboard types]"
messages="$messages,-[NSPasteboard dataForType:],-[NSPasteboard clearContents],-[NSPasteboard setData:forType:]"

# A window's own appearance (DesktopWindow.colorScheme).
messages="$messages,+[NSAppearance appearanceNamed:],-[NSWindow setAppearance:],-[NSWindow appearance],-[NSAppearance name]"

# A window that takes no drops (MacOSDropTarget).
messages="$messages,-[NSWindow registerForDraggedTypes:],-[NSWindow unregisterDraggedTypes]"

# The application's, which its colors are read in (MacOSApplicationAppearance).
messages="$messages,-[NSApplication effectiveAppearance],-[NSApplication setAppearance:]"
messages="$messages,+[NSAppearance currentAppearance],+[NSAppearance setCurrentAppearance:]"

# MacOSNotificationCenter's. The two messages that take a completion block are
# not bound (Sable has no blocks): MacOSBlock makes the block, and they are sent
# by hand.
messages="$messages,+[NSBundle mainBundle],-[NSBundle bundleIdentifier],-[NSBundle bundlePath]"
messages="$messages,+[UNUserNotificationCenter currentNotificationCenter],-[UNUserNotificationCenter delegate]"
messages="$messages,-[UNUserNotificationCenter setDelegate:],-[UNMutableNotificationContent setTitle:]"
messages="$messages,-[UNMutableNotificationContent setBody:]"
messages="$messages,+[UNNotificationRequest requestWithIdentifier:content:trigger:],-[UNNotificationRequest identifier]"
messages="$messages,-[UNNotificationResponse notification],-[UNNotificationResponse actionIdentifier]"
messages="$messages,-[UNNotification request],-[UNUserNotificationCenter removePendingNotificationRequestsWithIdentifiers:]"
messages="$messages,-[UNUserNotificationCenter removeDeliveredNotificationsWithIdentifiers:]"
messages="$messages,+[UNNotificationSound defaultSound]"
messages="$messages,-[UNMutableNotificationContent setSound:]"

"$sable" bindgen --objc "$frameworks/CoreFoundation.framework/Headers/CFCGTypes.h" \
    "$frameworks/AppKit.framework/Headers/AppKit.h" \
    "$frameworks/UserNotifications.framework/Headers/UserNotifications.h" \
    --bind "$messages" --internal --module Platform.Desktop -o "$here/MacOSBinding.sb"
"$sable" fix "$here/MacOSBinding.sb"
exec "$sable" fmt "$here/MacOSBinding.sb"
