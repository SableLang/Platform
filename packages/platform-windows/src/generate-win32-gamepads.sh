#!/bin/sh
# Regenerates Win32GamepadsBinding.sb, beside it: XInput, HID devices and their
# files, as ../include/win32-gamepads.h declares them, with `sable bindgen`.
# Runs anywhere, since that header stands in for the Windows SDK's.
#
#     packages/platform-windows/src/generate-win32-gamepads.sh
#     packages/platform-windows/src/generate-win32-gamepads.sh check
#
# `check` writes nothing, and fails where the header is not the Windows SDK's
# or the binding not the header's (tools/check-win32.sh). SABLE names the sable
# to run.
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
    exec "$here/../../../tools/check-win32.sh" packages/platform-windows/src/generate-win32-gamepads.sh packages/platform-windows/include/win32-gamepads.h packages/platform-windows/src/Win32GamepadsBinding.sb
fi

"$sable" bindgen "$header" --dynamic Win32GamepadsFunctions --internal --module Platform.Windows -o "$here/Win32GamepadsBinding.sb"
"$sable" fix "$here/Win32GamepadsBinding.sb"
exec "$sable" fmt "$here/Win32GamepadsBinding.sb"
