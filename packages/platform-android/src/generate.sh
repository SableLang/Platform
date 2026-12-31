#!/bin/sh
# Regenerates AndroidBinding.sb, beside it, the binding of JNI and of the
# parts of the NDK the backend calls, with `sable bindgen`.
#
#     packages/platform-android/src/generate.sh
#     packages/platform-android/src/generate.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# The NDK is ANDROID_NDK_HOME's, or the one of the version pinned here under
# ANDROID_HOME's ndk/ (else ~/Library/Android/sdk's or ~/Android/Sdk's): r30,
# and no other, so that the binding changes only when the pin does. SABLE names
# the sable to run.
#
# --dynamic makes AndroidLibrary the table of every function, filled from the
# libandroid the program opens as it runs, so nothing links with the NDK and
# the binding compiles on every system. JNI's functions are reached through
# the JNIEnv the activity gives. --internal keeps the declarations the
# module's own.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/platform-android/src/generate.sh packages/platform-android/src/AndroidBinding.sb
fi
sable=${SABLE:-sable}
version=30.0.16248370
ndk=${ANDROID_NDK_HOME:-}
if [ -z "$ndk" ]; then
    for sdk in "${ANDROID_HOME:-}" "$HOME/Library/Android/sdk" "$HOME/Android/Sdk"; do
        if [ -n "$sdk" ] && [ -d "$sdk/ndk/$version" ]; then
            ndk=$sdk/ndk/$version
            break
        fi
    done
fi
if [ -z "$ndk" ]; then
    echo "no NDK $version found: set ANDROID_NDK_HOME" >&2
    exit 1
fi

found=$(sed -n 's/^Pkg.Revision *= *//p' "$ndk/source.properties")
if [ "$found" != "$version" ]; then
    echo "$ndk is of $found, not the pinned $version: unset ANDROID_NDK_HOME, or raise the pin" >&2
    exit 1
fi

sysroot=$(echo "$ndk"/toolchains/llvm/prebuilt/*/sysroot)
include=$sysroot/usr/include
"$sable" bindgen "$include/jni.h" "$include/android/native_activity.h" "$include/android/native_window.h" "$include/android/window.h" \
    "$include/android/rect.h" "$include/android/input.h" "$include/android/keycodes.h" "$include/android/looper.h" \
    "$include/android/choreographer.h" "$include/android/log.h" \
    --dynamic AndroidLibrary --internal --module Platform.Android -o "$here/AndroidBinding.sb" \
    -- --target=aarch64-linux-android28 "--sysroot=$sysroot"
exec "$sable" fmt "$here/AndroidBinding.sb"
