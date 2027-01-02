#!/bin/sh
# Writes VideoToolboxBinding.sb, beside it, with `sable bindgen`: VideoToolbox's
# decoding and encoding, and as much of Core Media, Core Video and Core Foundation as it is
# called with.
#
#     packages/video-videotoolbox/src/generate.sh
#     packages/video-videotoolbox/src/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# Runs on macOS, over the SDK `xcrun` names (tools/apple-sdk.sh). SABLE names the
# sable to run. CI has no such check, as the SDK changes with the runner.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/video-videotoolbox/src/generate.sh packages/video-videotoolbox/src/VideoToolboxBinding.sb
fi
sable=${SABLE:-sable}
frameworks=$("$here/../../../tools/apple-sdk.sh" macosx 27.3)/System/Library/Frameworks
video=$frameworks/VideoToolbox.framework/Headers
media=$frameworks/CoreMedia.framework/Headers
pixels=$frameworks/CoreVideo.framework/Headers
base=$frameworks/CoreFoundation.framework/Headers

"$sable" bindgen "$video/VTDecompressionSession.h" "$video/VTCompressionSession.h" "$video/VTSession.h" "$video/VTUtilities.h" "$video/VTErrors.h" \
    "$media/CMFormatDescription.h" "$media/CMBlockBuffer.h" "$media/CMSampleBuffer.h" "$media/CMTime.h" \
    "$pixels/CVPixelBuffer.h" "$pixels/CVPixelBufferPool.h" "$pixels/CVBuffer.h" "$pixels/CVPixelBufferIOSurface.h" "$pixels/CVReturn.h" \
    "$base/CFBase.h" "$base/CFDictionary.h" "$base/CFData.h" "$base/CFNumber.h" "$base/CFArray.h" "$base/CFString.h" \
    --dynamic VideoFunctions --internal --module Platform.Video.VideoToolbox -o "$here/VideoToolboxBinding.sb"
"$sable" fix "$here/VideoToolboxBinding.sb"
exec "$sable" fmt "$here/VideoToolboxBinding.sb"
