#!/bin/sh
# Regenerates MacOSBinding.sb, beside it: the binding of the messages sent to
# AppKit's pasteboard, with `sable bindgen --objc`.
#
#     packages/platform-clipboard/src/generate-objc.sh
#
# Runs on macOS, over the SDK `xcrun --show-sdk-path` names; SABLE names the
# sable to run. As platform-desktop's of the same name, which says how the
# messages are named and sent and why nothing links with a framework.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
frameworks=$(xcrun --show-sdk-path)/System/Library/Frameworks

messages="+[NSString stringWithUTF8String:],-[NSString dataUsingEncoding:],+[NSData dataWithBytes:length:],-[NSData bytes],-[NSData length]"
messages="$messages,+[NSPasteboard generalPasteboard],+[NSPasteboard pasteboardWithName:],-[NSPasteboard releaseGlobally]"
messages="$messages,-[NSPasteboard clearContents],-[NSPasteboard setData:forType:],-[NSPasteboard stringForType:],-[NSPasteboard availableTypeFromArray:],+[NSArray arrayWithObject:]"

"$sable" bindgen --objc "$frameworks/AppKit.framework/Headers/AppKit.h" \
    --bind "$messages" --internal --module Platform.SystemClipboard -o "$here/MacOSBinding.sb"
"$sable" fix "$here/MacOSBinding.sb"
exec "$sable" fmt "$here/MacOSBinding.sb"
