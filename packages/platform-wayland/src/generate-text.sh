#!/bin/sh
# Regenerates TextBinding.sb, beside it, the binding of what draws a message
# box's text, with `sable bindgen`: Pango, which lays text out, and Cairo, which
# it draws with.
#
#     packages/platform-wayland/src/generate-text.sh
#     packages/platform-wayland/src/generate-text.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# PANGO_CFLAGS gives the -I flags of the headers of Pango, Cairo, GLib and
# HarfBuzz (else pkg-config is asked for them: Debian's are in
# libpango1.0-dev); SABLE names the sable to run. The headers have to be of the
# versions pinned here, whose functions every later libpangocairo-1.0.so.0 has.
#
# --dynamic makes TextFunctions the table of every function, filled from the
# libraries as the program opens them (PangoPainter.sb): nothing links with
# them. --internal keeps the declarations the module's own.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/platform-wayland/src/generate-text.sh packages/platform-wayland/src/TextBinding.sb
fi
sable=${SABLE:-sable}
pango=1.50
cairo=1.16
# The flags are words, and none of the paths may have a space.
# shellcheck disable=SC2046,SC2086
set -- ${PANGO_CFLAGS:-$(pkg-config --cflags-only-I pangocairo)}

# The first of the directories that has a header.
find_header() {
    name=$1
    shift
    for flag in "$@"; do
        if [ -f "${flag#-I}/$name" ]; then
            echo "${flag#-I}/$name"
            return
        fi
    done
    echo "no $name found: set PANGO_CFLAGS" >&2
    exit 1
}

# What two #defines of a header say, as 1.50.
version() {
    sed -n "s/^#define $2_VERSION_M[AI][JN]OR *(*\([0-9]*\))*.*/\1/p" "$1" | paste -s -d. -
}

layout=$(find_header pango/pangocairo.h "$@")
draws=$(find_header cairo.h "$@")
objects=$(find_header gobject/gobject.h "$@")
found="$(version "$(dirname "$layout")/pango-features.h" PANGO) $(version "$(dirname "$draws")/cairo-version.h" CAIRO)"
if [ "$found" != "$pango $cairo" ]; then
    echo "the headers are of Pango and Cairo $found, not the pinned $pango $cairo: set PANGO_CFLAGS, or raise the pin" >&2
    exit 1
fi

# What GObject offers that is called here is of 2.70 or before, and no later
# header up to 2.90 declares a function more.
kinds=$(find_header glibconfig.h "$@")
minor=$(sed -n 's/^#define GLIB_M[AI][JN]OR_VERSION *\([0-9]*\).*/\1/p' "$kinds" | paste -s -d. -)
if [ "${minor%%.*}" != 2 ] || [ "${minor#*.}" -lt 70 ]; then
    echo "the headers are of GLib $minor, and 2.70 or later is needed: set PANGO_CFLAGS" >&2
    exit 1
fi

headers=$(mktemp -d)
trap 'rm -rf "$headers"' EXIT
echo '#include <pango/pangocairo.h>' > "$headers/text.h"
"$sable" bindgen "$headers/text.h" --bind-from "$layout" --bind-from "$(dirname "$layout")/pango-layout.h" \
    --bind-from "$(dirname "$layout")/pango-font.h" --bind-from "$draws" --bind-from "$objects" \
    --dynamic TextFunctions --internal --module Platform.Wayland -o "$here/TextBinding.sb" -- "$@"
"$sable" fmt "$here/TextBinding.sb"
