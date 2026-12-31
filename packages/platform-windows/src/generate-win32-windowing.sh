#!/bin/sh
# Regenerates Win32WindowingBinding.sb, beside it: what the windows, the
# displays, text input, drags, the pickers and OpenGL call that Win32Binding.sb
# has not, as ../include/win32-windowing.h declares it, with `sable bindgen`.
# Runs anywhere, since that header stands in for the Windows SDK's.
#
#     packages/platform-windows/src/generate-win32-windowing.sh
#     packages/platform-windows/src/generate-win32-windowing.sh check
#
# `check` writes nothing, and fails where the header is not the Windows SDK's
# or the binding not the header's (tools/check-win32.sh). SABLE names the sable
# to run.
#
# --dynamic makes Win32WindowingFunctions the table of every function, filled
# as the program runs (WindowsCalls.sb): nothing links with an import
# library, and the binding compiles on every system. `sable fix` takes out the
# types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/win32-windowing.h
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-win32.sh" packages/platform-windows/src/generate-win32-windowing.sh packages/platform-windows/include/win32-windowing.h packages/platform-windows/src/Win32WindowingBinding.sb
fi

"$sable" bindgen "$header" --dynamic Win32WindowingFunctions --internal --module Platform.Windows -o "$here/Win32WindowingBinding.sb"
"$sable" fix "$here/Win32WindowingBinding.sb"
exec "$sable" fmt "$here/Win32WindowingBinding.sb"
