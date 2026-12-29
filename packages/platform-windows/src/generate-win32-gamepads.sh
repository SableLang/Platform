#!/bin/sh
# Regenerates Win32GamepadsBinding.sb, beside it: XInput, HID devices and their
# files, as ../include/win32-gamepads.h declares them, with `sable bindgen`.
# Runs anywhere, since that header stands in for the Windows SDK's.
#
#     packages/platform-windows/src/generate-win32-gamepads.sh
#     packages/platform-windows/src/generate-win32-gamepads.sh check
#
# `check` writes nothing. Off Windows it fails where what is committed is not
# what this would write (tools/check-generated.sh). On Windows it has clang
# compile the header with the SDK's own headers included, which fails where
# the two disagree on a function, a constant or a struct. SABLE names the sable
# to run, CLANG the clang.
#
# --dynamic makes Win32GamepadsFunctions the table of every function, filled
# as the program runs (GamepadCalls.sb): nothing links with an import
# library, and the binding compiles on every system. `sable fix` takes out the
# types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/win32-gamepads.h
if [ "${1:-}" = check ]; then
    if ! command -v cygpath > /dev/null; then
        exec "$here/../../../tools/check-generated.sh" packages/platform-windows/src/generate-win32-gamepads.sh packages/platform-windows/src/Win32GamepadsBinding.sb
    fi

    header=$(cygpath -m "$header")
    exec "${CLANG:-clang}" -fsyntax-only -x c -std=c17 -Wall -Werror=incompatible-pointer-types -Wno-inconsistent-dllimport \
        -Wno-unused-const-variable -Wno-pragma-once-outside-header -D PLATFORM_WINDOWS_SDK "$header"
fi

"$sable" bindgen "$header" --dynamic Win32GamepadsFunctions --internal --module Platform.Windows -o "$here/Win32GamepadsBinding.sb"
"$sable" fix "$here/Win32GamepadsBinding.sb"
exec "$sable" fmt "$here/Win32GamepadsBinding.sb"
