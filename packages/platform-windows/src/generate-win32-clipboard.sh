#!/bin/sh
# Regenerates Win32ClipboardBinding.sb, beside it: the binding of the
# clipboard's API, as ../include/win32-clipboard.h declares it, with
# `sable bindgen`. Runs anywhere, since that header stands in for the Windows
# SDK's, which generate-win32.sh reads with the clipboard switched off.
#
#     packages/platform-windows/src/generate-win32-clipboard.sh
#     packages/platform-windows/src/generate-win32-clipboard.sh check
#
# `check` writes nothing. Off Windows it fails where what is committed is not
# what this would write (tools/check-generated.sh). On Windows it has clang
# compile the header with the SDK's own windows.h included, which fails where
# the two disagree on a function or a constant. SABLE names the sable to run, CLANG the clang.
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
    if ! command -v cygpath > /dev/null; then
        exec "$here/../../../tools/check-generated.sh" packages/platform-windows/src/generate-win32-clipboard.sh packages/platform-windows/src/Win32ClipboardBinding.sb
    fi

    header=$(cygpath -m "$header")
    exec "${CLANG:-clang}" -fsyntax-only -x c -std=c17 -Wall -Werror=incompatible-pointer-types -Wno-inconsistent-dllimport \
        -Wno-unused-const-variable -Wno-pragma-once-outside-header -D PLATFORM_WINDOWS_SDK "$header"
fi

"$sable" bindgen "$header" --dynamic Win32ClipboardFunctions --internal --module Platform.Windows -o "$here/Win32ClipboardBinding.sb"
"$sable" fix "$here/Win32ClipboardBinding.sb"
exec "$sable" fmt "$here/Win32ClipboardBinding.sb"
