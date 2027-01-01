#!/bin/sh
# Regenerates LibrariesBinding.sb, beside it, the binding of the C libraries a
# Wayland window needs, with `sable bindgen`: libwayland-client, which speaks to
# the compositor and which Vulkan is given the connection of, libwayland-cursor,
# which reads the user's cursors, libwayland-egl, which EGL draws to a window
# through, and libxkbcommon, which reads the keyboard's layout.
#
#     packages/platform-wayland/src/generate-libraries.sh
#     packages/platform-wayland/src/generate-libraries.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# WAYLAND_INCLUDE gives the directory of wayland-client-core.h,
# wayland-cursor.h, wayland-egl-core.h and xkbcommon/ (else pkg-config is asked for it: Debian's are
# in libwayland-dev and libxkbcommon-dev); SABLE names the sable to run. The
# headers have to be of the versions pinned here. libxkbcommon's do not say
# theirs, which pkg-config does; XKBCOMMON_VERSION says it of a directory given
# by hand.
#
# The headers are bound together, copied to a directory of their own, since the
# system's has every other library's too. --dynamic makes LibraryFunctions the
# table of every function, filled from the libraries as the program opens them:
# nothing links with them. --internal keeps the declarations the module's own.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/platform-wayland/src/generate-libraries.sh packages/platform-wayland/src/LibrariesBinding.sb
fi
sable=${SABLE:-sable}
version=1.23.1
keys=1.7.0
include=${WAYLAND_INCLUDE:-$(pkg-config --variable=includedir wayland-client)}
if [ ! -f "$include/wayland-client-core.h" ]; then
    echo "no wayland-client-core.h found: set WAYLAND_INCLUDE" >&2
    exit 1
fi

found=$(sed -n 's/^#define WAYLAND_VERSION "\(.*\)".*/\1/p' "$include/wayland-version.h")
if [ "$found" != "$version" ]; then
    echo "$include has Wayland $found, not the pinned $version: set WAYLAND_INCLUDE, or raise the pin" >&2
    exit 1
fi

if [ -n "${WAYLAND_INCLUDE:-}" ]; then
    found=${XKBCOMMON_VERSION:-unknown}
else
    found=$(pkg-config --modversion xkbcommon)
fi

if [ "$found" != "$keys" ]; then
    echo "libxkbcommon is $found, not the pinned $keys: set WAYLAND_INCLUDE and XKBCOMMON_VERSION, or raise the pin" >&2
    exit 1
fi

headers=$(mktemp -d)
trap 'rm -rf "$headers"' EXIT
mkdir "$headers/xkbcommon"
for name in wayland-client-core.h wayland-util.h wayland-version.h wayland-cursor.h wayland-egl-core.h xkbcommon/xkbcommon.h xkbcommon/xkbcommon-names.h xkbcommon/xkbcommon-compose.h xkbcommon/xkbcommon-compat.h; do
    cp "$include/$name" "$headers/$name"
done

# The names of keys, which nothing here goes by, are 2600 constants more.
: > "$headers/xkbcommon/xkbcommon-keysyms.h"
cat > "$headers/libraries.h" <<'END'
#include <wayland-client-core.h>
#include <wayland-cursor.h>
#include <wayland-egl-core.h>
#include <xkbcommon/xkbcommon.h>
#include <xkbcommon/xkbcommon-compose.h>
END
"$sable" bindgen "$headers/libraries.h" --bind-from "$headers" --dynamic LibraryFunctions --internal \
    --module Platform.Wayland -o "$here/LibrariesBinding.sb" -- -I"$headers"
"$sable" fmt "$here/LibrariesBinding.sb"
