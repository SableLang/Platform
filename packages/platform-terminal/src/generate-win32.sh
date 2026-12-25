#!/bin/sh
# Regenerates Win32Binding.sb, beside it: the binding of the console's API, as
# ../include/win32.h declares it, with `sable bindgen`. Runs anywhere, since
# that header stands in for the Windows SDK's.
#
#     packages/platform-terminal/src/generate-win32.sh
#     packages/platform-terminal/src/generate-win32.sh check
#
# `check` writes nothing. Off Windows it fails where what is committed is not
# what this would write (tools/check-generated.sh). On Windows it has clang
# compile the header with the SDK's own windows.h included, which fails where
# the two disagree on a function, a struct or a constant. SABLE names the sable to run, CLANG the
# clang.
#
# --dynamic makes Win32Functions the table of every function, filled as the
# program runs (Win32.sb): nothing links with an import library, the binding
# compiles on every system, and a Windows without pseudoconsoles still runs
# the rest. `sable fix` takes out the types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/win32.h
if [ "${1:-}" = check ]; then
    if ! command -v cygpath > /dev/null; then
        exec "$here/../../../tools/check-generated.sh" packages/platform-terminal/src/generate-win32.sh packages/platform-terminal/src/Win32Binding.sb
    fi

    header=$(cygpath -m "$header")
    exec "${CLANG:-clang}" -fsyntax-only -x c -std=c17 -Wall -Werror=incompatible-pointer-types -Wno-inconsistent-dllimport \
        -Wno-unused-const-variable -Wno-pragma-once-outside-header -D PLATFORM_WINDOWS_SDK "$header"
fi

"$sable" bindgen "$header" --dynamic Win32Functions --internal --module Platform.Terminal.System -o "$here/Win32Binding.sb"
"$sable" fix "$here/Win32Binding.sb"
exec "$sable" fmt "$here/Win32Binding.sb"
