#!/bin/sh
# Regenerates WaylandBinding.sb, beside it, the binding of libwayland-client,
# with `sable bindgen`.
#
#     packages/platform-desktop/src/generate-wayland.sh
#
# WAYLAND_INCLUDE gives the directory of wayland-client-core.h (else pkg-config
# is asked for it: Debian's is in libwayland-dev); SABLE names the sable to
# run. The one committed is of Wayland 1.20; every function
# WaylandActivation.sb calls is in each libwayland-client.so.0 since 1.11.
#
# wayland-client-core.h is bound with the two headers of its own it includes,
# copied beside it, since the system's directory has every other library's
# too. --dynamic makes WaylandFunctions the table of every function, filled
# from the libwayland-client SDL has open: nothing links with it. --internal
# keeps the declarations the module's own.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
include=${WAYLAND_INCLUDE:-$(pkg-config --variable=includedir wayland-client)}
if [ ! -f "$include/wayland-client-core.h" ]; then
    echo "no wayland-client-core.h found: set WAYLAND_INCLUDE" >&2
    exit 1
fi

headers=$(mktemp -d)
trap 'rm -rf "$headers"' EXIT
for name in wayland-client-core.h wayland-util.h wayland-version.h; do
    cp "$include/$name" "$headers/"
done
"$sable" bindgen "$headers/wayland-client-core.h" --bind-from "$headers" --dynamic WaylandFunctions --internal \
    --module Platform.Desktop -o "$here/WaylandBinding.sb"
"$sable" fmt "$here/WaylandBinding.sb"
