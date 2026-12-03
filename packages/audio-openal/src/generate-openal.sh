#!/bin/sh
# Regenerates OpenALBinding.sb, beside it, the binding of OpenAL Soft's
# al.h, alc.h and alext.h, with `sable bindgen`, from the headers of the
# version pinned here, so that the binding changes only when the pin does.
#
#     packages/audio-openal/src/generate-openal.sh
#     OPENAL_INCLUDE=/opt/homebrew/opt/openal-soft/include packages/audio-openal/src/generate-openal.sh
#
# OPENAL_INCLUDE names a directory holding AL/al.h; its headers must be the
# pin's, byte for byte (the headers carry no version to check, so their
# SHA-256 is). Without it, they are fetched from kcat/openal-soft at the
# pinned tag. SABLE names the sable to run (default: the one on the path).
#
# Three things bindgen does not do yet are done here, as platform-desktop
# does them for SDL: SableLang/Platform#33 (Rikarin/Sable#491).
#
# - It binds what the header it is given declares, not what that header
#   includes. So al.h, alc.h and alext.h are written one after another into
#   one header, which is bound. (efx.h, which alext.h includes, is not
#   bound: the backend uses none of OpenAL's effects.)
# - It writes a table of functions looked up as the program runs only for a
#   library with a `...Get<Handle>ProcAddr(handle, name)`, which OpenAL has
#   not in that shape. So one is declared at the end, with its handle
#   defined as Vulkan defines its own, and AL_LibraryDispatch is the table:
#   Platform.Native opens libopenal, and every function is looked up in it
#   by name. Nothing links with OpenAL, so a machine without it still builds
#   and runs the package's tests, which skip.
#
# AL_ALEXT_PROTOTYPES is defined, so that the extensions' functions
# (ALC_SOFT_loopback's among them) are declared and in the table.
#
# - Its declarations cannot be made the module's own rather than public, so
#   `sed` does it, so that OpenAL stays inside Platform.Audio.OpenAL.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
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

# The headers one after another (SableLang/Platform#33).
{
    echo "/* OpenAL Soft $version's al.h, alc.h and alext.h, one after another. */"
    for header in al.h alc.h alext.h; do
        echo "/* $header */"
        cat "$include/AL/$header"
        echo
    done
    # The loader bindgen makes a table for (SableLang/Platform#33).
    cat <<'C'
/* What AL_LibraryDispatch is filled by: each function, by name, from libopenal. */
#define AL_DEFINE_HANDLE(object) typedef struct object##_T *object;
AL_DEFINE_HANDLE(AL_Library)
typedef void (*PFN_AL_LibraryFunction)(void);
PFN_AL_LibraryFunction AL_GetLibraryProcAddr(AL_Library library, const char *name);
C
} > "$work/openal.h"

"$sable" bindgen "$work/openal.h" --module Platform.Audio.OpenAL -o "$work/OpenALBinding.sb" -- -I "$include" -I "$include/AL" -DAL_ALEXT_PROTOTYPES
# The package's own, not public (SableLang/Platform#33); and named for this
# script rather than the scratch header.
sed -e 's/^public //' -e "s|from openal\\.h:|from OpenAL Soft $version (src/generate-openal.sh):|" "$work/OpenALBinding.sb" > "$here/OpenALBinding.sb"
exec "$sable" fmt "$here/OpenALBinding.sb"
