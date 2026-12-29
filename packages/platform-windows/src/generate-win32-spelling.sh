#!/bin/sh
# Regenerates Win32SpellingBinding.sb, beside it: the binding of the spell
# checker's COM interfaces, as ../include/win32-spelling.h declares them, with
# `sable bindgen`. Runs anywhere, since that header stands in for the Windows
# SDK's.
#
#     packages/platform-windows/src/generate-win32-spelling.sh
#     packages/platform-windows/src/generate-win32-spelling.sh check
#
# `check` writes nothing. Off Windows it fails where what is committed is not
# what this would write (tools/check-generated.sh). On Windows it has clang
# compile the header with the SDK's own spellcheck.h included, which fails
# where the two disagree on a method's place. SABLE names the sable to run,
# CLANG the clang.
#
# The header declares no function, so there is no table to fill: what makes the
# first object is WindowsShell's. `sable fix` takes out the types it writes and
# inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/win32-spelling.h
if [ "${1:-}" = check ]; then
    if ! command -v cygpath > /dev/null; then
        exec "$here/../../../tools/check-generated.sh" packages/platform-windows/src/generate-win32-spelling.sh packages/platform-windows/src/Win32SpellingBinding.sb
    fi

    header=$(cygpath -m "$header")
    exec "${CLANG:-clang}" -fsyntax-only -x c -std=c17 -Wall -Werror=incompatible-pointer-types -Wno-inconsistent-dllimport \
        -Wno-unused-const-variable -Wno-pragma-once-outside-header -D PLATFORM_WINDOWS_SDK "$header"
fi

"$sable" bindgen "$header" --internal --module Platform.Windows -o "$here/Win32SpellingBinding.sb"
"$sable" fix "$here/Win32SpellingBinding.sb"
exec "$sable" fmt "$here/Win32SpellingBinding.sb"
