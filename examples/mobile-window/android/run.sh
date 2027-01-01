#!/bin/bash
# Builds the example for the emulator or phone adb lists, makes its APK,
# installs it, and starts it, printing what it says until it ends:
#
#     examples/mobile-window/android/run.sh
#
# With --check it is not left running: it is touched and typed at (adb shell
# input), put away and brought back, and ended with Back, and the script fails
# unless it said it was told of each. With --build the APK is made and nothing
# more (SABLE_ANDROID_ABI, arm64-v8a or x86_64, says for what).
#
# Before Android 11 the check is of less, as the system says nothing of its
# keyboard there, and of more: the emulator is given a cutout, which the window
# is to lie under, and its safe area is to be the same with the keyboard up.
#
# ANDROID_SERIAL names the device where there are several. Needs the SDK
# (ANDROID_HOME, or ~/Library/Android/sdk) with build-tools, a platform and an
# NDK, and a JDK's keytool.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
example=$(dirname "$here")
mode=${1:-run}
sdk=${ANDROID_HOME:-$HOME/Library/Android/sdk}
tools=$sdk/build-tools/$(ls "$sdk/build-tools" | sort -V | tail -1)
platform=$sdk/platforms/$(ls "$sdk/platforms" | grep -E '^android-[0-9]+$' | sort -V | tail -1)
adb=$sdk/platform-tools/adb
package=dev.sable.mobilewindow
tag=mobile-window

abi=${SABLE_ANDROID_ABI:-$("$adb" shell getprop ro.product.cpu.abi | tr -d '\r')}
case $abi in
    x86_64) target=x86_64-linux-android ;;
    arm64-v8a) target=aarch64-linux-android ;;
    *) echo "run.sh: no build for the ABI '$abi'" >&2; exit 1 ;;
esac

(cd "$example" && sable build --target "$target")
out=$example/target/android/$abi
rm -rf "$out"
mkdir -p "$out/stage/lib/$abi"
cp "$example/target/$target/dev/libmobile_window.so" "$out/stage/lib/$abi/"
"$tools/aapt2" link -o "$out/unaligned.apk" --manifest "$here/AndroidManifest.xml" -I "$platform/android.jar"

# Stored, not compressed, and on a page's boundary: the system maps the
# library from inside the APK.
(cd "$out/stage" && zip -q -0 -r ../unaligned.apk lib)
"$tools/zipalign" -f -P 16 4 "$out/unaligned.apk" "$out/aligned.apk"

# A key for this machine's builds, which an update must be signed with again.
# What a tool says is shown only where it fails: both print warnings that are
# of no use here as they succeed.
quiet() {
    local said
    said=$("$@" 2>&1) || { echo "run.sh: $(basename "$1") failed:" >&2; echo "$said" >&2; exit 1; }
}

key=$example/target/android/debug.keystore
if [ ! -f "$key" ]; then
    quiet keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias debug \
        -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=mobile-window" -noprompt
fi
quiet "$tools/apksigner" sign --ks "$key" --ks-pass pass:android --key-pass pass:android \
    --out "$out/mobile-window.apk" "$out/aligned.apk"
echo "$out/mobile-window.apk"
if [ "$mode" = --build ]; then
    exit 0
fi

"$adb" uninstall "$package" >/dev/null 2>&1 || true
"$adb" install "$out/mobile-window.apk" >/dev/null
"$adb" logcat -c

# What the system has to be told for a check, and is told back after it. An
# emulator has a hardware keyboard, beside which the one on the screen stays
# away unless the first says otherwise. And the first time an application hides
# the bars, Android puts a window over it that says how to get them back, which
# has the focus until somebody dismisses it: the second says somebody did.
settings="show_ime_with_hard_keyboard immersive_mode_confirmations"
api=$("$adb" shell getprop ro.build.version.sdk | tr -d '\r')
cutout=com.android.internal.display.cutout.emulation.tall
if [ "$mode" = --check ]; then
    was=()
    for setting in $settings; do
        was+=("$("$adb" shell settings get secure "$setting" | tr -d '\r')")
    done
    restore() {
        if [ "$api" -lt 30 ]; then
            "$adb" shell cmd overlay disable "$cutout" || true
        fi
        local index=0
        for setting in $settings; do
            # Nothing is not a value adb passes on.
            if [ "${was[$index]}" = null ] || [ -z "${was[$index]}" ]; then
                "$adb" shell settings delete secure "$setting" >/dev/null
            else
                "$adb" shell settings put secure "$setting" "${was[$index]}"
            fi
            index=$((index + 1))
        done
    }
    trap restore EXIT
    "$adb" shell settings put secure show_ime_with_hard_keyboard 1
    "$adb" shell settings put secure immersive_mode_confirmations confirmed
    if [ "$api" -lt 30 ]; then
        "$adb" shell cmd overlay enable "$cutout"
        sleep 5
    fi
fi

# Whether the application crashed since the log was cleared; then the system's
# report of it is printed.
crashed() {
    local report
    report=$("$adb" logcat -d -b crash)
    case $report in
        *"$package"*) echo "run.sh: $package crashed:" >&2; echo "$report" >&2 ;;
        *) return 1 ;;
    esac
}

"$adb" shell am start -W -n "$package/android.app.NativeActivity" >/dev/null
if [ "$mode" != --check ]; then
    # logcat goes on whatever the application does, so it is stopped here once
    # the application's process has gone.
    "$adb" logcat -v raw -s "$tag:I" &
    log=$!
    trap 'kill "$log" 2>/dev/null || true' EXIT
    while "$adb" shell pidof "$package" >/dev/null; do
        sleep 1
    done
    # What it said last may still be on its way.
    sleep 1
    if crashed; then
        exit 1
    fi
    exit 0
fi

said() {
    "$adb" logcat -d -v raw -s "$tag:I"
}

# Not grep -q, which stops at the line: what writes the rest is then ended by
# a broken pipe, and pipefail calls that not found.
#
# expect <pattern> [<seconds>]: waits for a line, 60 seconds unless it says
# otherwise, or fails with all there were.
expect() {
    for _ in $(seq "${2:-60}"); do
        if said | grep -E "$1" >/dev/null; then
            echo "said: $1"
            return
        fi
        sleep 1
    done
    echo "run.sh: it never said '$1'. It said:" >&2
    said >&2
    crashed || true
    exit 1
}

# The first launch after an emulator boots can take minutes.
expect '^window [1-9][0-9]*x[1-9][0-9]*, .* surface Android$' 300
expect '^first frame$'
expect '^WindowFocusGained$'
"$adb" exec-out screencap -p > "$out/before.png"

if [ "$api" -lt 30 ]; then
    # The bars hidden, it is as large as the display, and lies under the cutout.
    size=$("$adb" shell wm size | sed -n 's/^.*size: *//p' | tail -1 | tr -d '\r')
    expect "^(window .*, |WindowResized .*, )$size pixels"
    expect '^(screen .*, safe area|WindowSafeAreaChanged to) [0-9.]+,[1-9][0-9.]* '
    "$adb" shell input keyevent KEYCODE_B
    expect '^mode Maximized, '
    sleep 3
fi

# One touch at a place, in pixels, that comes back in the window's units.
"$adb" shell input tap 420 1050
density=$("$adb" shell wm density | sed -n 's/^.*density: *\([0-9]*\).*$/\1/p' | tail -1 | tr -d '\r')
place=$(awk "BEGIN { printf \"%d\", 420 * 160 / $density }")
expect "^TouchDown finger 0 at $place(\.[0-9]+)?,"
expect '^TouchUp finger 0 at '
if [ "$api" -ge 30 ]; then
    expect '^keyboard from [1-9]'
else
    before=$(said | grep -c '^WindowSafeAreaChanged' || true)
    for _ in $(seq 30); do
        if "$adb" shell dumpsys input_method | grep 'mInputShown=true' >/dev/null; then
            break
        fi
        sleep 1
    done
    "$adb" shell dumpsys input_method | grep 'mInputShown=true' >/dev/null || { echo "run.sh: no keyboard came" >&2; exit 1; }
    sleep 3
    if [ "$(said | grep -c '^WindowSafeAreaChanged' || true)" != "$before" ]; then
        echo "run.sh: the safe area is another with the keyboard up:" >&2
        said >&2
        exit 1
    fi
    echo "the safe area is the same with the keyboard up"
fi
"$adb" shell input swipe 300 1100 600 1100 1000
expect '^TouchMoved finger 0 at '

# The first touch turned text input on: a key is a key, and what it types.
"$adb" shell input keyevent KEYCODE_A
expect '^KeyDown A$'
expect '^which types a$'
expect '^TextInput "a"$'
expect '^KeyUp A$'
"$adb" shell input keyevent KEYCODE_C
expect '^clipboard copied 🎈$'
"$adb" shell input keyevent KEYCODE_Q
expect '^answered .*None$'
"$adb" exec-out screencap -p > "$out/after.png"

# Away and back: the surface goes and comes under the application.
# Home is pressed until it is: soon after a boot, with no launcher yet, it
# goes nowhere.
for _ in $(seq 12); do
    "$adb" shell input keyevent KEYCODE_HOME
    sleep 5
    if said | grep '^Suspending$' >/dev/null; then
        break
    fi
done
expect '^Suspending$'
"$adb" shell am start -W -n "$package/android.app.NativeActivity" >/dev/null
expect '^Resumed$'
expect '^WindowFocusLost$'

# Back puts the on-screen keyboard away first, where it is up.
"$adb" shell input keyevent KEYCODE_BACK
sleep 2
if ! said | grep '^KeyUp Back$' >/dev/null; then
    "$adb" shell input keyevent KEYCODE_BACK
fi
expect '^KeyUp Back$'
expect '^Quit$'
if crashed; then
    exit 1
fi
echo "run.sh: the window ran, and was told of a touch, a key, a suspension and its end"
