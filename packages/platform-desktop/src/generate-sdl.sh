#!/bin/sh
# Regenerates SdlBinding.sb, beside it, the binding of SDL 3, with `sable bindgen`.
#
#     packages/platform-desktop/src/generate-sdl.sh
#
# SDL_INCLUDE names the directory holding SDL3/ (else Homebrew's, /usr/local
# and /usr are tried); SABLE names the sable to run.
#
# SDL.h is bound with what it includes from SDL3/, and --dynamic makes
# SDL_LibraryDispatch the table of every function, filled from the libSDL3
# Platform.Native opens as the program runs: nothing links with SDL, so a
# machine without it still builds the package and runs its tests, which skip.
# --internal keeps the declarations the module's own, so that SDL stays
# inside Platform.Desktop.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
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

"$sable" bindgen "$include/SDL3/SDL.h" --bind-from "$include/SDL3" --dynamic SDL_LibraryDispatch --internal \
    --module Platform.Desktop -o "$here/SdlBinding.sb" -- -I "$include"
exec "$sable" fmt "$here/SdlBinding.sb"
