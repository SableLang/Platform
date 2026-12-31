#!/bin/sh
# Regenerates Win32ClipboardBinding.sb, beside it: the binding of the
# clipboard's API, as ../include/win32-clipboard.h declares it, with
# `sable bindgen`. Runs anywhere, since that header stands in for the Windows
# SDK's, which generate-win32.sh reads with the clipboard switched off.
#
#     packages/platform-windows/src/generate-win32-clipboard.sh
#     packages/platform-windows/src/generate-win32-clipboard.sh check
#
# `check` writes nothing, and fails where the header is not the Windows SDK's
# or the binding not the header's (tools/check-win32.sh). SABLE names the sable
# to run.
#
# --dynamic makes Win32ClipboardFunctions the table of every function, filled
# as the program runs (WindowsFileClipboard.sb): nothing links with an import
# library, and the binding compiles on every system. `sable fix` takes out the
# types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/win32-clipboard.h
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-win32.sh" packages/platform-windows/src/generate-win32-clipboard.sh packages/platform-windows/include/win32-clipboard.h packages/platform-windows/src/Win32ClipboardBinding.sb
fi

"$sable" bindgen "$header" --dynamic Win32ClipboardFunctions --internal --module Platform.Windows -o "$here/Win32ClipboardBinding.sb"
"$sable" fix "$here/Win32ClipboardBinding.sb"
exec "$sable" fmt "$here/Win32ClipboardBinding.sb"
