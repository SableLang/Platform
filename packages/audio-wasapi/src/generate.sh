#!/bin/sh
# Regenerates WasapiBinding.sb, beside it: the binding of what is called of
# Windows' audio and of COM, as ../include/wasapi.h declares it, with `sable
# bindgen`. Runs anywhere, since that header stands in for the Windows SDK's.
#
#     packages/audio-wasapi/src/generate.sh
#     packages/audio-wasapi/src/generate.sh check
#
# `check` writes nothing, and fails where the header is not the Windows SDK's
# or the binding not the header's (tools/check-win32.sh). SABLE names the sable
# to run.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/wasapi.h
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-win32.sh" packages/audio-wasapi/src/generate.sh packages/audio-wasapi/include/wasapi.h packages/audio-wasapi/src/WasapiBinding.sb
fi

"$sable" bindgen "$header" --dynamic WasapiFunctions --internal --module Platform.Audio.Wasapi -o "$here/WasapiBinding.sb"
"$sable" fix "$here/WasapiBinding.sb"
exec "$sable" fmt "$here/WasapiBinding.sb"
