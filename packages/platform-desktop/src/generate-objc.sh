#!/bin/sh
# Regenerates MacOSBinding.sb, beside it, the binding of the messages the
# macOS readers send to AppKit and Foundation, with `sable bindgen --objc`.
#
#     packages/platform-desktop/src/generate-objc.sh
#
# Runs on macOS, over the SDK `xcrun --show-sdk-path` names; SABLE names the
# sable to run.
#
# --bind names the messages one by one, so that nothing else of the two
# frameworks' classes is bound; AppKit.h brings every header of both,
# and NSProcessInfo.h is named besides for NSProcessInfoThermalState,
# whose names come only from a header that is named. A message is sent through
# Sable.Interop's ObjCRuntime, which opens libobjc as the program runs, and
# MacOSFrameworks opens the frameworks: nothing links with either, and the
# binding compiles on every system. --internal keeps the declarations the
# module's own. `sable fix` takes out the types it writes and inference gives.
#
# What bindgen cannot do yet (Sable 0.18.0, SableLang/Platform#29):
# - It leaves out a message that takes a generic class's type parameter, as
#   NSDictionary's objectForKey: does: MacOSAccessibility.flag sends that one
#   itself (Rikarin/Sable#1131). Undo: add it to the list below.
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
messages="$messages,-[NSNumber boolValue]"

"$sable" bindgen --objc "$frameworks/Foundation.framework/Headers/NSProcessInfo.h" \
    "$frameworks/AppKit.framework/Headers/AppKit.h" \
    --bind "$messages" --internal --module Platform.Desktop -o "$here/MacOSBinding.sb"
"$sable" fix "$here/MacOSBinding.sb"
exec "$sable" fmt "$here/MacOSBinding.sb"
