#!/bin/sh
# Regenerates AlsaBinding.sb, beside it: the binding of ALSA's library, as
# ../include/alsa.h declares what is called of it, with `sable bindgen`. Runs
# anywhere, since that header stands in for ALSA's.
#
#     packages/audio-alsa/src/generate.sh
#     packages/audio-alsa/src/generate.sh check
#     packages/audio-alsa/src/generate.sh check-headers
#
# `check` writes nothing, and fails where what is committed is not what this
# would write (tools/check-generated.sh). `check-headers`, on a Linux with
# ALSA's (libasound2-dev), has the compiler read the header after them, which
# fails where the two disagree on a function or a constant. SABLE names the
# sable to run, CC the compiler.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/alsa.h
case "${1:-}" in
check)
    exec "$here/../../../tools/check-generated.sh" packages/audio-alsa/src/generate.sh packages/audio-alsa/src/AlsaBinding.sb
    ;;
check-headers)
    exec "${CC:-cc}" -fsyntax-only -x c -std=gnu17 -Wall -Werror -D PLATFORM_ALSA_HEADERS -include "$header" /dev/null
    ;;
esac

"$sable" bindgen "$header" --dynamic AlsaFunctions --internal --module Platform.Audio.Alsa -o "$here/AlsaBinding.sb"
"$sable" fix "$here/AlsaBinding.sb"
exec "$sable" fmt "$here/AlsaBinding.sb"
