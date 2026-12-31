#!/bin/sh
# Regenerates MediaFoundationBinding.sb, beside it: the binding of
# what is called of Media Foundation, Direct3D 11 and COM, as
# ../include/media_foundation.h declares it, with `sable bindgen`. Runs
# anywhere, since that header stands in for the Windows SDK's.
#
#     packages/video-mediafoundation/src/generate.sh
#     packages/video-mediafoundation/src/generate.sh check
#
# `check` writes nothing, and fails where the header is not the Windows SDK's
# or the binding not the header's (tools/check-win32.sh). SABLE names the sable
# to run.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/media_foundation.h
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-win32.sh" packages/video-mediafoundation/src/generate.sh packages/video-mediafoundation/include/media_foundation.h packages/video-mediafoundation/src/MediaFoundationBinding.sb
fi

"$sable" bindgen "$header" --dynamic MediaFunctions --internal --module Platform.Video.MediaFoundation -o "$here/MediaFoundationBinding.sb"
"$sable" fix "$here/MediaFoundationBinding.sb"
exec "$sable" fmt "$here/MediaFoundationBinding.sb"
