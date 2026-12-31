#!/bin/sh
# Regenerates MacOSBinding.sb, beside it: the binding of the messages sent to
# AppKit's pasteboard, with `sable bindgen --objc`.
#
#     packages/platform-clipboard/src/generate-objc.sh
#     packages/platform-clipboard/src/generate-objc.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# Runs on macOS, over the SDK `xcrun` names (tools/apple-sdk.sh); SABLE names the
# sable to run. As platform-macos's generate.sh, which says how the
# messages are named and sent and why nothing links with a framework.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/platform-clipboard/src/generate-objc.sh packages/platform-clipboard/src/MacOSBinding.sb
fi
sable=${SABLE:-sable}
frameworks=$("$here/../../../tools/apple-sdk.sh" macosx 27.3)/System/Library/Frameworks

messages="+[NSString stringWithUTF8String:],-[NSString dataUsingEncoding:],+[NSData dataWithBytes:length:],-[NSData bytes],-[NSData length]"
messages="$messages,+[NSPasteboard generalPasteboard],+[NSPasteboard pasteboardWithName:],-[NSPasteboard releaseGlobally]"
messages="$messages,-[NSPasteboard clearContents],-[NSPasteboard setData:forType:],-[NSPasteboard stringForType:],-[NSPasteboard availableTypeFromArray:],+[NSArray arrayWithObject:]"

"$sable" bindgen --objc "$frameworks/AppKit.framework/Headers/AppKit.h" \
    --bind "$messages" --internal --module Platform.SystemClipboard -o "$here/MacOSBinding.sb"
"$sable" fix "$here/MacOSBinding.sb"
exec "$sable" fmt "$here/MacOSBinding.sb"
