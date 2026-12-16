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
# frameworks' classes is bound; the headers named are those whose enums the
# messages use or whose classes come out whole. A message is sent through
# Sable.Interop's ObjCRuntime, which opens libobjc as the program runs, and
# MacOSFrameworks opens the frameworks: nothing links with either, and the
# binding compiles on every system. --internal keeps the declarations the
# module's own. `sable fix` takes out the types it writes and inference gives.
#
# What bindgen cannot do yet (Sable 0.17.0, SableLang/Platform#29):
# - It stops at a macro whose text is not UTF-8, and Carbon's
#   Multiprocessing.h, which AppKit includes, has one (a copyright sign in
#   MacRoman). The two -D are that header's include guard and
#   MultiprocessingInfo.h's, so neither is read (Rikarin/Sable#1095).
#   Undo: drop both.
# - It drops the messages of a class that a later '@class' names again, as
#   NSDictionary and NSNumber are: MacOSAccessibility.flag sends objectForKey:
#   and boolValue itself (Rikarin/Sable#1096). Undo: add them to the list
#   below.
# - It gives a property marked API_AVAILABLE as a RawPtr<Opaque> and not its
#   class: MacOSAccent and MacOSSemanticColors wrap those
#   (Rikarin/Sable#1097). Undo: drop the NSColor(raw:) and
#   NSColorSpace(raw:), which then no longer compile.
# - It binds an NS_ENUM of a header that is not named as a CInt, the wrong
#   width (Rikarin/Sable#1098), so NSProcessInfo.h is named for
#   NSProcessInfoThermalState.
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

"$sable" bindgen --objc "$frameworks/Foundation.framework/Headers/NSProcessInfo.h" \
    "$frameworks/AppKit.framework/Headers/NSColor.h" "$frameworks/AppKit.framework/Headers/NSColorSpace.h" \
    --bind "$messages" --internal --module Platform.Desktop -o "$here/MacOSBinding.sb" -- \
    -D __MULTIPROCESSING__ -D __MULTIPROCESSINGINFO__
"$sable" fix "$here/MacOSBinding.sb"
exec "$sable" fmt "$here/MacOSBinding.sb"
