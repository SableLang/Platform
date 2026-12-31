#!/bin/sh
# Regenerates MacOSBinding.sb or LinuxBinding.sb, beside it: the binding of
# the C library's terminals, as ../include/posix.h chooses them from the
# system's headers, with `sable bindgen`.
#
#     packages/platform-terminal/src/generate-posix.sh            # this system's
#     LINUX_SYSROOT=<sysroot> packages/platform-terminal/src/generate-posix.sh linux
#     packages/platform-terminal/src/generate-posix.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# On macOS it reads the SDK `xcrun --show-sdk-path` names, on Linux /usr/include.
# LINUX_SYSROOT names a directory holding a Linux's usr/include, to write
# Linux's elsewhere: the one committed was read from glibc 2.35's (x86-64).
# What it binds, numbers and structs, is the same on arm64 and in later glibcs.
# SABLE names the sable to run.
#
# Each file is that system's alone (#if os), since they declare the same names
# otherwise. The functions are the C library's, which every program is linked
# with already. `sable fix` takes out the types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
check=""
if [ "${1:-}" = check ]; then
    check=1
    shift
fi
system=${1:-$(uname -s)}
case $system in
    Darwin | macos)
        out=$here/MacOSBinding.sb
        name=macos
        if [ "$(uname -s)" != Darwin ]; then
            echo "the binding for macOS is made on macOS, from its SDK" >&2
            exit 2
        fi
        set -- -D PLATFORM_MACOS -isysroot "$(xcrun --show-sdk-path)"
        ;;
    Linux | linux)
        out=$here/LinuxBinding.sb
        name=linux
        if [ "$(uname -s)" != Linux ] && [ -z "${LINUX_SYSROOT:-}" ]; then
            echo "set LINUX_SYSROOT to a directory with a Linux's usr/include: this system's headers are not Linux's" >&2
            exit 2
        fi
        set -- -D PLATFORM_LINUX -D _GNU_SOURCE
        if [ -n "${LINUX_SYSROOT:-}" ]; then
            set -- "$@" --target=x86_64-unknown-linux-gnu --sysroot="$LINUX_SYSROOT"
        fi
        ;;
    *)
        echo "no binding for $system: macos or linux" >&2
        exit 2
        ;;
esac
if [ -n "$check" ]; then
    exec "$here/../../../tools/check-generated.sh" "packages/platform-terminal/src/generate-posix.sh $name" "packages/platform-terminal/src/$(basename "$out")"
fi

"$sable" bindgen "$here/../include/posix.h" --internal --module Platform.Terminal.System -o "$out" -- "$@"
# Its declarations are the system's alone.
awk -v name="$name" '{ print } /^import Sable.Interop$/ { print ""; print "#if os(" name ")" } END { print "#endif" }' "$out" > "$out.new"
mv "$out.new" "$out"
"$sable" fix "$out"
exec "$sable" fmt "$out"
