#!/bin/sh
# Regenerates MacOSBinding.sb, beside it, the binding of the messages the
# macOS services send to AppKit, Foundation and UserNotifications, with `sable bindgen --objc`.
#
#     packages/platform-desktop/src/generate-objc.sh
#     packages/platform-desktop/src/generate-objc.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# Runs on macOS, over the SDK `xcrun --show-sdk-path` names; SABLE names the
# sable to run.
#
# --bind names the messages one by one, so that nothing else of the
# frameworks' classes is bound; AppKit.h brings every header of it and Foundation,
# and CFCGTypes.h and NSRange.h are named besides for CGRect, CGPoint and
# NSRange, whose names come only from a header that is named. A message is sent through
# Sable.Interop's ObjCRuntime, which opens libobjc as the program runs, and
# MacOSFrameworks opens the frameworks: nothing links with either, and the
# binding compiles on every system. --internal keeps the declarations the
# module's own. `sable fix` takes out the types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/platform-desktop/src/generate-objc.sh packages/platform-desktop/src/MacOSBinding.sb
fi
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

# What was copied, left on the pasteboard as the program quits, and files there (MacOSPasteboard).
messages="$messages,+[NSPasteboard generalPasteboard],-[NSPasteboard changeCount],-[NSPasteboard types]"
messages="$messages,-[NSPasteboard dataForType:],-[NSPasteboard clearContents],-[NSPasteboard setData:forType:]"
messages="$messages,-[NSPasteboard pasteboardItems],-[NSPasteboard writeObjects:],-[NSPasteboardItem types]"
messages="$messages,-[NSPasteboardItem dataForType:],-[NSPasteboardItem setData:forType:],-[NSPasteboardItem stringForType:]"
messages="$messages,+[NSURL URLWithString:]"

# A window's own appearance (DesktopWindow.colorScheme).
messages="$messages,+[NSAppearance appearanceNamed:],-[NSWindow setAppearance:],-[NSWindow appearance],-[NSAppearance name]"

# A window that takes no drops (MacOSDropTarget).
messages="$messages,-[NSWindow registerForDraggedTypes:],-[NSWindow unregisterDraggedTypes]"

# The application's, which its colors are read in (MacOSApplicationAppearance).
messages="$messages,-[NSApplication effectiveAppearance],-[NSApplication setAppearance:]"
messages="$messages,+[NSAppearance currentAppearance],+[NSAppearance setCurrentAppearance:]"

# The spelling checker (MacOSSpellChecker).
messages="$messages,+[NSSpellChecker sharedSpellChecker],+[NSSpellChecker uniqueSpellDocumentTag]"
messages="$messages,-[NSSpellChecker checkSpellingOfString:startingAt:language:wrap:inSpellDocumentWithTag:wordCount:]"
messages="$messages,-[NSSpellChecker guessesForWordRange:inString:language:inSpellDocumentWithTag:]"
messages="$messages,-[NSSpellChecker availableLanguages],-[NSSpellChecker learnWord:]"
messages="$messages,-[NSSpellChecker ignoreWord:inSpellDocumentWithTag:],-[NSSpellChecker closeSpellDocumentWithTag:]"

"$sable" bindgen --objc "$frameworks/CoreFoundation.framework/Headers/CFCGTypes.h" \
    "$frameworks/Foundation.framework/Headers/NSRange.h" \
    "$frameworks/AppKit.framework/Headers/AppKit.h" \
    --bind "$messages" --internal --module Platform.Desktop -o "$here/MacOSBinding.sb"
"$sable" fix "$here/MacOSBinding.sb"
exec "$sable" fmt "$here/MacOSBinding.sb"
