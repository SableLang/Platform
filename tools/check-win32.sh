#!/bin/sh
# What a script does given `check` that makes a binding from a header standing
# in for the Windows SDK's.
#
#     tools/check-win32.sh packages/audio-wasapi/src/generate.sh packages/audio-wasapi/include/wasapi.h packages/audio-wasapi/src/WasapiBinding.sb
#
# Off Windows it fails where the binding is not what the script would write
# (tools/check-generated.sh). On Windows it has clang compile the header with
# the SDK's own included, which fails where the two disagree on a function, a
# struct, a constant or a method's place. CLANG names the clang.
set -eu
cd "$(dirname "$0")/.."
if ! command -v cygpath > /dev/null; then
    exec tools/check-generated.sh "$1" "$3"
fi

exec "${CLANG:-clang}" -fsyntax-only -x c -std=c17 -Wall -Werror=incompatible-pointer-types -Wno-inconsistent-dllimport \
    -Wno-unused-const-variable -Wno-pragma-once-outside-header -D PLATFORM_WINDOWS_SDK "$(cygpath -m "$2")"
