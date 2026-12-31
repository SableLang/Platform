#!/bin/sh
# Regenerates DBusBinding.sb, beside it, the binding of libdbus, with
# `sable bindgen`.
#
#     packages/platform-linux/src/generate-dbus.sh
#     packages/platform-linux/src/generate-dbus.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# DBUS_CFLAGS gives the two -I flags of its headers, dbus/dbus.h's first and
# then dbus/dbus-arch-deps.h's (else pkg-config is asked for them: Debian's are
# in libdbus-1-dev); SABLE names the sable to run. The headers have to be of the
# version pinned here, D-Bus 1.12, whose functions every libdbus-1.so.3 since
# has.
#
# dbus.h is bound with what it includes from dbus/, and --dynamic makes
# DBusFunctions the table of every function, filled from the libdbus-1 opened
# as the program runs (SessionBus.sb): nothing links with it.
# TRUE and FALSE are defined ahead of it, so that it does not define them.
# NULL is taken out where bindgen writes it, since nothing here reads it: a
# bindgen that leaves it out has nothing taken. --internal keeps the declarations the module's own.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/platform-linux/src/generate-dbus.sh packages/platform-linux/src/DBusBinding.sb
fi
sable=${SABLE:-sable}
version=1.12
flags=${DBUS_CFLAGS:-$(pkg-config --cflags dbus-1)}
# The flags are words, and none of the paths may have a space.
# shellcheck disable=SC2086
set -- $flags
include=${1#-I}
if [ ! -f "$include/dbus/dbus.h" ]; then
    echo "no dbus/dbus.h found: set DBUS_CFLAGS" >&2
    exit 1
fi

# The version is in dbus-arch-deps.h, which is in the other directory.
found=""
for flag in "$@"; do
    header=${flag#-I}/dbus/dbus-arch-deps.h
    if [ -f "$header" ]; then
        found=$(sed -n 's/^#define DBUS_VERSION_STRING "\([0-9]*\.[0-9]*\).*/\1/p' "$header")
    fi
done
if [ "$found" != "$version" ]; then
    echo "dbus/dbus.h is of ${found:-no version found}, not the pinned $version: set DBUS_CFLAGS, or raise the pin" >&2
    exit 1
fi

"$sable" bindgen "$include/dbus/dbus.h" --bind-from "$include/dbus" --dynamic DBusFunctions --internal \
    --module Platform.Linux -o "$here/DBusBinding.sb" -- \
    -D TRUE=1 -D FALSE=0 "$@"
sed '/^let NULL: Int = 0$/d' "$here/DBusBinding.sb" > "$here/DBusBinding.sb.new"
mv "$here/DBusBinding.sb.new" "$here/DBusBinding.sb"
exec "$sable" fmt "$here/DBusBinding.sb"
