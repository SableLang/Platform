#!/bin/sh
# Regenerates SdlBinding.sb, beside it, the binding of SDL 3, with `sable bindgen`.
#
#     packages/platform-desktop/src/generate-sdl.sh
#     packages/platform-desktop/src/generate-sdl.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# SDL_INCLUDE names the directory holding SDL3/ (else Homebrew's, /usr/local
# and /usr are tried); SABLE names the sable to run. The headers have to be of
# the version pinned here, so that the binding changes only when the pin does.
# It is the one CI installs on Windows (SDL_VERSION in
# .github/workflows/ci.yml, in two places), and is raised with it.
#
# SDL.h is bound with what it includes from SDL3/, and --dynamic makes
# SDL_LibraryDispatch the table of every function, filled from the libSDL3
# Platform.Native opens as the program runs: nothing links with SDL, so a
# machine without it still builds the package and runs its tests, which skip.
# --internal keeps the declarations the module's own, so that SDL stays
# inside Platform.Desktop.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/platform-desktop/src/generate-sdl.sh packages/platform-desktop/src/SdlBinding.sb
fi
sable=${SABLE:-sable}
version=3.4.22
include=""
for candidate in "${SDL_INCLUDE:-}" /opt/homebrew/include /usr/local/include /usr/include; do
    if [ -n "$candidate" ] && [ -f "$candidate/SDL3/SDL.h" ]; then
        include=$candidate
        break
    fi
done
if [ -z "$include" ]; then
    echo "no SDL3/SDL.h found: set SDL_INCLUDE" >&2
    exit 1
fi

found=$(sed -nE 's/^#define SDL_(MAJOR|MINOR|MICRO)_VERSION *([0-9]+).*/\2/p' "$include/SDL3/SDL_version.h" | paste -sd . -)
if [ "$found" != "$version" ]; then
    echo "$include/SDL3 is of $found, not the pinned $version: set SDL_INCLUDE, or raise the pin with ci.yml's SDL_VERSION" >&2
    exit 1
fi

"$sable" bindgen "$include/SDL3/SDL.h" --bind-from "$include/SDL3" --dynamic SDL_LibraryDispatch --internal \
    --module Platform.Desktop -o "$here/SdlBinding.sb" -- -I "$include"
exec "$sable" fmt "$here/SdlBinding.sb"
