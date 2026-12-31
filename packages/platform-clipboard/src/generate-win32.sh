#!/bin/sh
# Regenerates Win32Binding.sb, beside it: the binding of the clipboard's API,
# as ../include/win32.h declares it, with `sable bindgen`. Runs anywhere,
# since that header stands in for the Windows SDK's.
#
#     packages/platform-clipboard/src/generate-win32.sh
#     packages/platform-clipboard/src/generate-win32.sh check
#
# `check` writes nothing, and fails where the header is not the Windows SDK's
# or the binding not the header's (tools/check-win32.sh). SABLE names the sable
# to run.
#
# --dynamic makes Win32Functions the table of every function, filled as the
# program runs from user32 and kernel32 (Win32.sb): nothing links with an
# import library, and the binding compiles on every system. `sable fix` takes
# out the types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/win32.h
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-win32.sh" packages/platform-clipboard/src/generate-win32.sh packages/platform-clipboard/include/win32.h packages/platform-clipboard/src/Win32Binding.sb
fi

"$sable" bindgen "$header" --dynamic Win32Functions --internal --module Platform.SystemClipboard -o "$here/Win32Binding.sb"
"$sable" fix "$here/Win32Binding.sb"
exec "$sable" fmt "$here/Win32Binding.sb"
