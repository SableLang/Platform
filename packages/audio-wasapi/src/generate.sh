#!/bin/sh
# Regenerates WasapiBinding.sb, beside it: the binding of what is called of
# Windows' audio and of COM, as ../include/wasapi.h declares it, with `sable
# bindgen`. Runs anywhere, since that header stands in for the Windows SDK's.
#
#     packages/audio-wasapi/src/generate.sh
#     packages/audio-wasapi/src/generate.sh check
#
# `check` writes nothing. Off Windows it fails where what is committed is not
# what this would write (tools/check-generated.sh). On Windows it has clang
# compile the header with the SDK's own included, which fails where the two
# disagree. SABLE names the sable to run, CLANG the clang.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/wasapi.h
if [ "${1:-}" = check ]; then
    if ! command -v cygpath > /dev/null; then
        exec "$here/../../../tools/check-generated.sh" packages/audio-wasapi/src/generate.sh packages/audio-wasapi/src/WasapiBinding.sb
    fi

    header=$(cygpath -m "$header")
    exec "${CLANG:-clang}" -fsyntax-only -x c -std=c17 -Wall -Werror=incompatible-pointer-types -Wno-inconsistent-dllimport \
        -Wno-unused-const-variable -Wno-pragma-once-outside-header -D PLATFORM_WINDOWS_SDK "$header"
fi

"$sable" bindgen "$header" --dynamic WasapiFunctions --internal --module Platform.Audio.Wasapi -o "$here/WasapiBinding.sb"
"$sable" fix "$here/WasapiBinding.sb"
exec "$sable" fmt "$here/WasapiBinding.sb"
