#!/bin/sh
# Regenerates Win32SpellingBinding.sb, beside it: the binding of the spell
# checker's COM interfaces, as ../include/win32-spelling.h declares them, with
# `sable bindgen`. Runs anywhere, since that header stands in for the Windows
# SDK's.
#
#     packages/platform-windows/src/generate-win32-spelling.sh
#     packages/platform-windows/src/generate-win32-spelling.sh check
#
# `check` writes nothing, and fails where the header is not the Windows SDK's
# or the binding not the header's (tools/check-win32.sh). SABLE names the sable
# to run.
#
# The header declares no function, so there is no table to fill: what makes the
# first object is WindowsShell's. `sable fix` takes out the types it writes and
# inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/win32-spelling.h
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-win32.sh" packages/platform-windows/src/generate-win32-spelling.sh packages/platform-windows/include/win32-spelling.h packages/platform-windows/src/Win32SpellingBinding.sb
fi

"$sable" bindgen "$header" --internal --module Platform.Windows -o "$here/Win32SpellingBinding.sb"
"$sable" fix "$here/Win32SpellingBinding.sb"
exec "$sable" fmt "$here/Win32SpellingBinding.sb"
