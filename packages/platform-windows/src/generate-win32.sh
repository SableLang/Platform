#!/bin/sh
# Regenerates Win32Binding.sb, beside it: the binding of what windows, displays,
# the shell, notifications and the system's settings call of Win32, as
# ../include/win32.h declares it, with `sable bindgen`. Runs anywhere, since that
# header stands in for the Windows SDK's.
#
#     packages/platform-windows/src/generate-win32.sh
#     packages/platform-windows/src/generate-win32.sh check
#
# `check` writes nothing, and fails where the header is not the Windows SDK's
# or the binding not the header's (tools/check-win32.sh). SABLE names the sable
# to run.
#
# --dynamic makes Win32Functions the table of every function, filled as the
# program runs (WindowsLibraries.sb): nothing links with an import library, and
# the binding compiles on every system. --internal keeps the declarations the
# module's own. `sable fix` takes out the types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-win32.sh" packages/platform-windows/src/generate-win32.sh packages/platform-windows/include/win32.h packages/platform-windows/src/Win32Binding.sb
fi

"$sable" bindgen "$here/../include/win32.h" --dynamic Win32Functions --internal --module Platform.Windows -o "$here/Win32Binding.sb"
"$sable" fix "$here/Win32Binding.sb"
exec "$sable" fmt "$here/Win32Binding.sb"
