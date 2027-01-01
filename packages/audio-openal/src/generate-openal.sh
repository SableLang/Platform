#!/bin/sh
# Regenerates OpenALBinding.sb, beside it, the binding of OpenAL Soft's
# al.h, alc.h and alext.h, with `sable bindgen`, from the headers of the
# version pinned here, so that the binding changes only when the pin does.
#
#     packages/audio-openal/src/generate-openal.sh
#     OPENAL_INCLUDE=/opt/homebrew/opt/openal-soft/include packages/audio-openal/src/generate-openal.sh
#     packages/audio-openal/src/generate-openal.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# OPENAL_INCLUDE names a directory holding AL/al.h; its headers must be the
# pin's, byte for byte (the headers carry no version to check, so their
# SHA-256 is). Without it, they are fetched from kcat/openal-soft at the
# pinned tag. SABLE names the sable to run (default: the one on the path).
#
# The three headers are bound together, as one module: efx.h, which alext.h
# includes, is not (the backend uses none of OpenAL's effects), though it is
# read, and so checked as they are. --dynamic
# makes no @extern function but OpenALFunctions, a table of every function,
# which OpenAL.sb fills from the libopenal Platform.Native opens: nothing
# links with OpenAL, so a machine without it still builds and runs the
# package's tests, which skip. The declarations are the package's own, for
# Platform.Audio.OpenAL.Testing to put faults in front of them: bindgen has them
# public or internal alone.
#
# AL_ALEXT_PROTOTYPES is defined, so that the extensions' functions
# (ALC_SOFT_loopback's among them) are declared and in the table.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/audio-openal/src/generate-openal.sh packages/audio-openal/src/OpenALBinding.sb
fi
sable=${SABLE:-sable}
version=1.25.2
include=${OPENAL_INCLUDE:-}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if [ -z "$include" ]; then
    include="$work/include"
    mkdir -p "$include/AL"
    for header in al.h alc.h alext.h efx.h; do
        curl -fsSL -o "$include/AL/$header" "https://raw.githubusercontent.com/kcat/openal-soft/$version/include/AL/$header"
    done
fi

# The pin, as the headers' SHA-256: they carry no version of their own.
check() {
    found=$(shasum -a 256 "$include/AL/$1" | cut -d ' ' -f 1)
    if [ "$found" != "$2" ]; then
        echo "$include/AL/$1 is not OpenAL Soft $version's: unset OPENAL_INCLUDE to fetch it, or raise the pin" >&2
        exit 1
    fi
}
check al.h c239b51b32ec10214c3e0a3678876795133150909001ee6cc338d89993ea3c14
check alc.h 41c0ab1cbab67aa95e791d875ff3c744210ce441b6d7658dbcd1090c69c8bf10
check alext.h aaefb57565e53e550d3f827b54bbe0960649daf79805cbb9de86a65081dfa4b5
check efx.h 0bf640937082c652db7bdcbb8c4f47dcd106cfcb17a4e814d898ac505f642101

"$sable" bindgen "$include/AL/al.h" "$include/AL/alc.h" "$include/AL/alext.h" \
    --module Platform.Audio.OpenAL --dynamic OpenALFunctions \
    -o "$work/OpenALBinding.sb" -- -I "$include" -I "$include/AL" -DAL_ALEXT_PROTOTYPES
sed 's/^public /package /' "$work/OpenALBinding.sb" > "$here/OpenALBinding.sb"
# Not with exec, which would leave the trap, and so the directory, behind.
"$sable" fmt "$here/OpenALBinding.sb"
