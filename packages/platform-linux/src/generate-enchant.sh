#!/bin/sh
# Regenerates EnchantBinding.sb, beside it: the binding of Enchant, as
# ../include/enchant.h declares what is called of it, with `sable bindgen`.
# Runs anywhere, since that header stands in for Enchant's.
#
#     packages/platform-linux/src/generate-enchant.sh
#     packages/platform-linux/src/generate-enchant.sh check
#     packages/platform-linux/src/generate-enchant.sh check-headers
#
# `check` writes nothing, and fails where what is committed is not what this
# would write (tools/check-generated.sh). `check-headers`, on a Linux with
# Enchant's (libenchant-2-dev), has the compiler read the header after them,
# which fails where the two disagree on a function. SABLE names the sable to
# run, CC the compiler, ENCHANT_CFLAGS the flags of its headers (else
# pkg-config is asked for them).
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
header=$here/../include/enchant.h
case "${1:-}" in
check)
    exec "$here/../../../tools/check-generated.sh" packages/platform-linux/src/generate-enchant.sh packages/platform-linux/src/EnchantBinding.sb
    ;;
check-headers)
    flags=${ENCHANT_CFLAGS:-$(pkg-config --cflags enchant-2)}
    # The flags are words, and none of the paths may have a space.
    # shellcheck disable=SC2086
    exec "${CC:-cc}" -fsyntax-only -x c -std=gnu17 -Wall -Werror -D PLATFORM_ENCHANT_HEADERS $flags -include "$header" /dev/null
    ;;
esac

"$sable" bindgen "$header" --dynamic EnchantFunctions --internal --module Platform.Linux -o "$here/EnchantBinding.sb"
"$sable" fix "$here/EnchantBinding.sb"
exec "$sable" fmt "$here/EnchantBinding.sb"
