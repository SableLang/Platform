#!/bin/sh
# Regenerates AppKitBinding.sb, beside it, the binding of the messages the
# backend sends to AppKit, Foundation and QuartzCore, with `sable bindgen
# --objc`, CoreGraphicsBinding.sb, of the C functions that move the pointer and
# hold it and switch a display, and PowerSourcesBinding.sb, of those that read
# the battery.
#
#     packages/platform-macos/src/generate.sh
#     packages/platform-macos/src/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# Runs on macOS, over the SDK `xcrun --show-sdk-path` names; SABLE names the
# sable to run.
#
# --bind names the messages one by one, so that nothing else of the
# frameworks' classes is bound; CFCGTypes.h and NSRange.h are named besides for
# CGRect, CGPoint and NSRange, whose names come only from a header that is
# named. A message is sent through Sable.Interop's ObjCRuntime, which opens
# libobjc as the program runs, and AppKitFrameworks opens the frameworks:
# nothing links with either, and the binding compiles on every system.
# --internal keeps the declarations the module's own. `sable fix` takes out the
# types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/platform-macos/src/generate.sh packages/platform-macos/src/AppKitBinding.sb packages/platform-macos/src/CoreGraphicsBinding.sb packages/platform-macos/src/PowerSourcesBinding.sb
fi
sable=${SABLE:-sable}
frameworks=$(xcrun --show-sdk-path)/System/Library/Frameworks

messages="+[NSString stringWithUTF8String:],-[NSString UTF8String],-[NSAttributedString string],+[NSArray array],-[NSArray arrayByAddingObject:]"
messages="$messages,-[NSArray count],-[NSArray objectAtIndex:],-[NSDictionary objectForKey:],-[NSNumber unsignedIntValue]"
messages="$messages,+[NSURL fileURLWithPath:],+[NSURL URLWithString:],-[NSURL path],-[NSURL isFileURL],-[NSURL absoluteString]"
messages="$messages,+[NSDate distantPast],+[NSDate dateWithTimeIntervalSinceNow:],+[NSProcessInfo processInfo],-[NSProcessInfo systemUptime]"
messages="$messages,+[NSData dataWithBytes:length:],-[NSData bytes],-[NSData length]"
messages="$messages,-[NSProcessInfo beginActivityWithOptions:reason:],-[NSProcessInfo endActivity:]"

# The application and its events.
messages="$messages,+[NSApplication sharedApplication],-[NSApplication setActivationPolicy:],-[NSApplication finishLaunching]"
messages="$messages,-[NSApplication setDelegate:],-[NSApplication delegate],-[NSApplication nextEventMatchingMask:untilDate:inMode:dequeue:]"
messages="$messages,-[NSApplication sendEvent:],-[NSApplication postEvent:atStart:],-[NSApplication updateWindows]"
messages="$messages,-[NSApplication activateIgnoringOtherApps:],-[NSApplication isActive],-[NSApplication requestUserAttention:]"
messages="$messages,-[NSApplication setApplicationIconImage:],-[NSApplication keyWindow],-[NSApplication hide:],-[NSApplication unhide:]"
messages="$messages,-[NSApplication effectiveAppearance],-[NSAppearance name],+[NSAppearance appearanceNamed:]"
messages="$messages,+[NSWorkspace sharedWorkspace],-[NSWorkspace openURL:]"

messages="$messages,-[NSEvent type],-[NSEvent window],-[NSEvent timestamp],-[NSEvent modifierFlags],-[NSEvent keyCode],-[NSEvent isARepeat]"
messages="$messages,-[NSEvent characters],-[NSEvent buttonNumber],-[NSEvent clickCount],-[NSEvent locationInWindow]"
messages="$messages,-[NSEvent deltaX],-[NSEvent deltaY],-[NSEvent scrollingDeltaX],-[NSEvent scrollingDeltaY],-[NSEvent hasPreciseScrollingDeltas]"
messages="$messages,+[NSEvent mouseLocation],+[NSEvent pressedMouseButtons]"
messages="$messages,+[NSEvent otherEventWithType:location:modifierFlags:timestamp:windowNumber:context:subtype:data1:data2:]"

messages="$messages,+[NSEvent keyEventWithType:location:modifierFlags:timestamp:windowNumber:context:characters:charactersIgnoringModifiers:isARepeat:keyCode:]"
messages="$messages,+[NSEvent mouseEventWithType:location:modifierFlags:timestamp:windowNumber:context:eventNumber:clickCount:pressure:]"
messages="$messages,-[NSResponder interpretKeyEvents:],-[NSWindow windowNumber],+[NSUserDefaults standardUserDefaults],-[NSUserDefaults registerDefaults:]"
messages="$messages,+[NSDictionary dictionaryWithObject:forKey:],-[NSDictionary count]"

# The menu bar.
messages="$messages,-[NSApplication setMainMenu:],-[NSApplication mainMenu],-[NSApplication windowsMenu],-[NSApplication setWindowsMenu:]"
messages="$messages,-[NSApplication helpMenu],-[NSApplication setHelpMenu:],-[NSApplication currentEvent]"
messages="$messages,-[NSMenu addItem:],-[NSMenu initWithTitle:],-[NSMenu numberOfItems],-[NSMenu itemAtIndex:],-[NSMenu setAutoenablesItems:]"
messages="$messages,-[NSMenuItem initWithTitle:action:keyEquivalent:],-[NSMenuItem setSubmenu:],-[NSMenuItem setKeyEquivalentModifierMask:]"
messages="$messages,+[NSMenuItem separatorItem],-[NSMenuItem setTarget:],-[NSMenuItem setTag:],-[NSMenuItem tag],-[NSMenuItem setEnabled:]"
messages="$messages,-[NSMenuItem setState:],-[NSMenuItem title],-[NSMenuItem submenu],-[NSMenuItem keyEquivalent],-[NSMenuItem keyEquivalentModifierMask],-[NSMenuItem state],-[NSMenuItem isEnabled],-[NSMenu performActionForItemAtIndex:],-[NSEvent charactersByApplyingModifiers:],-[NSApplication isHidden]"

# A title bar the application draws in.
messages="$messages,-[NSView frame],-[NSView superview],-[NSWindow contentLayoutRect],-[NSWindow toolbar],-[NSWindow setToolbar:]"
messages="$messages,-[NSWindow setToolbarStyle:],-[NSWindow setTitleVisibility:],-[NSWindow setTitlebarAppearsTransparent:]"
messages="$messages,-[NSWindow setMovable:],-[NSWindow standardWindowButton:],-[NSWindow performWindowDragWithEvent:]"
messages="$messages,-[NSWindow performZoom:],-[NSWindow performMiniaturize:],-[NSToolbar setVisible:],-[NSUserDefaults stringForKey:]"

# The Trash, the Finder and the recent items.
messages="$messages,+[NSFileManager defaultManager],-[NSFileManager trashItemAtURL:resultingItemURL:error:]"
messages="$messages,-[NSError code],-[NSError localizedDescription],-[NSWorkspace activateFileViewerSelectingURLs:]"
messages="$messages,+[NSDocumentController sharedDocumentController],-[NSDocumentController noteNewRecentDocumentURL:]"
messages="$messages,-[NSDocumentController clearRecentDocuments:],-[NSDocumentController recentDocumentURLs]"

# What the system is set to: its colors, the accessibility settings, its heat
# and power mode.
for color in controlAccentColor alternateSelectedControlTextColor windowBackgroundColor labelColor linkColor controlColor controlTextColor separatorColor \
    textBackgroundColor textColor selectedContentBackgroundColor disabledControlTextColor; do
    messages="$messages,+[NSColor $color]"
done
messages="$messages,-[NSColor colorUsingColorSpace:],-[NSColor redComponent],-[NSColor greenComponent],-[NSColor blueComponent],-[NSColor alphaComponent]"
messages="$messages,+[NSAppearance currentAppearance],+[NSAppearance setCurrentAppearance:],-[NSApplication setAppearance:]"
messages="$messages,-[NSUserDefaults persistentDomainForName:],-[NSNumber boolValue],-[NSNumber intValue]"
messages="$messages,-[NSProcessInfo thermalState],-[NSProcessInfo isLowPowerModeEnabled]"

# The spelling checker.
messages="$messages,+[NSSpellChecker sharedSpellChecker],+[NSSpellChecker uniqueSpellDocumentTag]"
messages="$messages,-[NSSpellChecker checkSpellingOfString:startingAt:language:wrap:inSpellDocumentWithTag:wordCount:]"
messages="$messages,-[NSSpellChecker guessesForWordRange:inString:language:inSpellDocumentWithTag:]"
messages="$messages,-[NSSpellChecker availableLanguages],-[NSSpellChecker learnWord:]"
messages="$messages,-[NSSpellChecker ignoreWord:inSpellDocumentWithTag:],-[NSSpellChecker closeSpellDocumentWithTag:]"

# Windows.
messages="$messages,-[NSWindow initWithContentRect:styleMask:backing:defer:],-[NSWindow setReleasedWhenClosed:],-[NSWindow setDelegate:]"
messages="$messages,-[NSWindow setContentView:],-[NSWindow contentView],-[NSWindow setTitle:],-[NSWindow frame],-[NSWindow setFrame:display:]"
messages="$messages,-[NSWindow contentRectForFrameRect:],-[NSWindow frameRectForContentRect:],-[NSWindow styleMask],-[NSWindow setStyleMask:]"
messages="$messages,-[NSWindow setContentMinSize:],-[NSWindow setContentMaxSize:],-[NSWindow setLevel:],-[NSWindow setAlphaValue:]"
messages="$messages,-[NSWindow alphaValue],-[NSWindow setAppearance:],-[NSWindow makeKeyAndOrderFront:],-[NSWindow orderFront:]"
messages="$messages,-[NSWindow orderOut:],-[NSWindow close],-[NSWindow miniaturize:],-[NSWindow deminiaturize:],-[NSWindow isMiniaturized]"
messages="$messages,-[NSWindow isKeyWindow],-[NSWindow isVisible],-[NSWindow isZoomed],-[NSWindow zoom:],-[NSWindow toggleFullScreen:]"
messages="$messages,-[NSWindow occlusionState],-[NSWindow backingScaleFactor],-[NSWindow screen],-[NSWindow setCollectionBehavior:]"
messages="$messages,-[NSWindow addChildWindow:ordered:],-[NSWindow removeChildWindow:],-[NSWindow makeFirstResponder:],-[NSWindow sendEvent:]"
messages="$messages,-[NSWindow setTabbingMode:],-[NSWindow setAcceptsMouseMovedEvents:],-[NSWindow convertRectToScreen:]"

# The view, its layer and what is drawn in it by the CPU.
messages="$messages,-[NSView initWithFrame:],-[NSView setWantsLayer:],-[NSView layer],-[NSView bounds],-[NSView convertPoint:fromView:]"
messages="$messages,-[NSView convertRect:toView:],-[NSView addTrackingArea:],-[NSTrackingArea initWithRect:options:owner:userInfo:]"
messages="$messages,-[NSView registerForDraggedTypes:],-[NSView unregisterDraggedTypes],-[NSView setLayerContentsRedrawPolicy:]"
messages="$messages,-[NSView inputContext],-[NSTextInputContext discardMarkedText],-[NSTextInputContext invalidateCharacterCoordinates]"
messages="$messages,-[NSTextInputContext handleEvent:],-[CAMetalLayer setDrawableSize:],-[CALayer setContentsScale:],-[CALayer addSublayer:]"
messages="$messages,-[CALayer setFrame:],-[CALayer setContents:],-[CALayer setOpaque:],+[CATransaction begin],+[CATransaction setDisableActions:]"
messages="$messages,+[CATransaction commit],+[CATransaction flush]"
messages="$messages,-[NSBitmapImageRep initWithBitmapDataPlanes:pixelsWide:pixelsHigh:bitsPerSample:samplesPerPixel:hasAlpha:isPlanar:colorSpaceName:bitmapFormat:bytesPerRow:bitsPerPixel:]"
messages="$messages,-[NSBitmapImageRep bitmapData],-[NSBitmapImageRep CGImage],-[NSBitmapImageRep pixelsWide],-[NSBitmapImageRep pixelsHigh]"
messages="$messages,-[NSBitmapImageRep representationUsingType:properties:],+[NSDictionary dictionary]"
messages="$messages,-[NSImage initWithSize:],-[NSImage addRepresentation:]"

messages="$messages,-[NSView setLayer:],-[NSView addCursorRect:cursor:],-[NSWindow invalidateCursorRectsForView:]"
messages="$messages,-[CALayer setContentsGravity:],-[CALayer setHidden:],+[CALayer layer],-[NSBitmapImageRep bitmapImageRepByRetaggingWithColorSpace:]"
messages="$messages,+[NSColorSpace sRGBColorSpace],-[NSBitmapImageRep bitmapImageRepByConvertingToColorSpace:renderingIntent:]"
messages="$messages,-[NSBitmapImageRep bitmapFormat],-[NSBitmapImageRep samplesPerPixel],-[NSBitmapImageRep bitsPerSample],-[NSBitmapImageRep bytesPerRow],-[NSBitmapImageRep isPlanar]"

# Cursors.
for cursor in arrow IBeam crosshair pointingHand resizeLeftRight resizeUpDown operationNotAllowed openHand closedHand; do
    messages="$messages,+[NSCursor ${cursor}Cursor]"
done
messages="$messages,-[NSCursor initWithImage:hotSpot:],-[NSCursor set],+[NSCursor frameResizeCursorFromPosition:inDirections:]"

# Displays.
messages="$messages,+[NSScreen screens],-[NSScreen frame],-[NSScreen visibleFrame],-[NSScreen backingScaleFactor],-[NSScreen localizedName]"
messages="$messages,-[NSScreen deviceDescription],-[NSScreen maximumFramesPerSecond],-[NSScreen maximumExtendedDynamicRangeColorComponentValue]"
messages="$messages,-[NSScreen maximumPotentialExtendedDynamicRangeColorComponentValue]"

# The clipboard and what is dragged in.
messages="$messages,+[NSPasteboard generalPasteboard],-[NSPasteboard changeCount],-[NSPasteboard types],-[NSPasteboard dataForType:]"
messages="$messages,-[NSPasteboard stringForType:],-[NSPasteboard clearContents],-[NSPasteboard writeObjects:],-[NSPasteboard pasteboardItems]"
messages="$messages,-[NSPasteboardItem setData:forType:],-[NSPasteboardItem setString:forType:],-[NSPasteboardItem stringForType:]"
messages="$messages,+[NSBitmapImageRep imageRepWithData:]"

messages="$messages,+[NSPasteboard pasteboardWithUniqueName],-[NSPasteboard releaseGlobally],+[UTType typeWithMIMEType:],-[UTType identifier]"
messages="$messages,-[NSDraggingInfo draggingPasteboard],-[NSDraggingInfo draggingLocation]"

# Pickers and message boxes.
messages="$messages,+[NSOpenPanel openPanel],+[NSSavePanel savePanel],-[NSOpenPanel setCanChooseFiles:],-[NSOpenPanel setCanChooseDirectories:]"
messages="$messages,-[NSOpenPanel setAllowsMultipleSelection:],-[NSOpenPanel URLs],-[NSSavePanel URL],-[NSSavePanel setMessage:]"
messages="$messages,-[NSSavePanel setDirectoryURL:],-[NSSavePanel setNameFieldStringValue:],-[NSSavePanel setAllowedContentTypes:]"
messages="$messages,+[UTType typeWithFilenameExtension:],-[NSSavePanel setCanCreateDirectories:]"
messages="$messages,-[NSAlert setMessageText:],-[NSAlert setInformativeText:],-[NSAlert setAlertStyle:],-[NSAlert addButtonWithTitle:]"
messages="$messages,-[NSButton setKeyEquivalent:],-[NSAlert runModal],-[NSSavePanel runModal],-[NSSavePanel setTitle:]"

# Gamepads, and what shakes them.
messages="$messages,+[GCController controllers],+[GCController setShouldMonitorBackgroundEvents:],+[GCController controllerWithExtendedGamepad]"
messages="$messages,-[GCController extendedGamepad],-[GCController vendorName],-[GCController productCategory],-[GCController playerIndex],-[GCController setPlayerIndex:]"
messages="$messages,-[GCController battery],-[GCController light],-[GCController haptics],-[GCController motion],-[GCController physicalInputProfile],-[GCPhysicalInputProfile buttons]"
messages="$messages,-[GCExtendedGamepad leftThumbstick],-[GCExtendedGamepad rightThumbstick],-[GCExtendedGamepad dpad],-[GCExtendedGamepad leftTrigger],-[GCExtendedGamepad rightTrigger]"
messages="$messages,-[GCExtendedGamepad buttonA],-[GCExtendedGamepad buttonB],-[GCExtendedGamepad buttonX],-[GCExtendedGamepad buttonY],-[GCExtendedGamepad leftShoulder],-[GCExtendedGamepad rightShoulder]"
messages="$messages,-[GCExtendedGamepad leftThumbstickButton],-[GCExtendedGamepad rightThumbstickButton],-[GCExtendedGamepad buttonMenu],-[GCExtendedGamepad buttonOptions],-[GCExtendedGamepad buttonHome]"
messages="$messages,-[GCControllerDirectionPad xAxis],-[GCControllerDirectionPad yAxis],-[GCControllerDirectionPad up],-[GCControllerDirectionPad down],-[GCControllerDirectionPad left],-[GCControllerDirectionPad right]"
messages="$messages,-[GCControllerDirectionPad setValueForXAxis:yAxis:],-[GCControllerButtonInput setValue:],-[GCControllerAxisInput value],-[GCControllerButtonInput value],-[GCControllerButtonInput isPressed]"
messages="$messages,-[GCControllerElement isBoundToSystemGesture],-[GCControllerElement setPreferredSystemGestureState:],-[GCDeviceBattery batteryLevel],-[GCDeviceBattery batteryState]"
messages="$messages,-[GCDeviceLight setColor:],-[GCColor initWithRed:green:blue:],-[GCMotion hasRotationRate],-[GCMotion sensorsRequireManualActivation],-[GCMotion setSensorsActive:],-[GCMotion rotationRate],-[GCMotion acceleration]"
messages="$messages,-[GCMotion setAcceleration:],-[GCMotion setRotationRate:],-[GCDeviceHaptics supportedLocalities],-[GCDeviceHaptics createEngineWithLocality:],-[NSSet containsObject:]"
messages="$messages,-[CHHapticEngine startAndReturnError:],-[CHHapticEngine createPlayerWithPattern:error:],-[CHHapticEngine setPlaysHapticsOnly:],-[CHHapticEventParameter initWithParameterID:value:]"
messages="$messages,-[CHHapticEvent initWithEventType:parameters:relativeTime:duration:],-[CHHapticPattern initWithEvents:parameters:error:],-[CHHapticPatternPlayer startAtTime:error:],-[CHHapticPatternPlayer stopAtTime:error:]"

"$sable" bindgen --objc "$frameworks/CoreFoundation.framework/Headers/CFCGTypes.h" \
    "$frameworks/Foundation.framework/Headers/NSRange.h" \
    "$frameworks/AppKit.framework/Headers/AppKit.h" \
    "$frameworks/QuartzCore.framework/Headers/QuartzCore.h" \
    "$frameworks/UniformTypeIdentifiers.framework/Headers/UniformTypeIdentifiers.h" \
    "$frameworks/GameController.framework/Headers/GameController.h" \
    "$frameworks/GameController.framework/Headers/GCMotion.h" \
    "$frameworks/CoreHaptics.framework/Headers/CoreHaptics.h" \
    --bind "$messages" --internal --module Platform.macOS -o "$here/AppKitBinding.sb"
# What Core Graphics declares of these is AppKitBinding.sb's too, and one module
# declares them once.
"$sable" bindgen "$frameworks/CoreGraphics.framework/Headers/CGRemoteOperation.h" "$frameworks/CoreGraphics.framework/Headers/CGDirectDisplay.h" \
    --dynamic CoreGraphicsLibrary --internal --module Platform.macOS -o "$here/CoreGraphicsBinding.sb"
for type in CGPoint CGSize CGRect; do
    sed -i.orig "/^struct $type {\$/,/^}\$/d" "$here/CoreGraphicsBinding.sb"
done
rm -f "$here/CoreGraphicsBinding.sb.orig"
"$sable" bindgen "$frameworks/IOKit.framework/Headers/ps/IOPowerSources.h" \
    --dynamic PowerSourcesLibrary --internal --module Platform.macOS -o "$here/PowerSourcesBinding.sb"
# Nor what is opaque in more than one of them.
perl -0pi -e 's{(?:///[^\n]*\n)*enum CGImage \{ \}\n\n}{}' "$here/CoreGraphicsBinding.sb"
for type in __CFArray __CFDictionary __CFString; do
    perl -0pi -e "s{(?:///[^\n]*\n)*enum $type \{ \}\n\n}{}" "$here/PowerSourcesBinding.sb"
done
"$sable" fix "$here/AppKitBinding.sb" "$here/CoreGraphicsBinding.sb" "$here/PowerSourcesBinding.sb"
exec "$sable" fmt "$here/AppKitBinding.sb" "$here/CoreGraphicsBinding.sb" "$here/PowerSourcesBinding.sb"
