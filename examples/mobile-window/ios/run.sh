#!/bin/bash
# Builds the example for the iOS simulator, makes its .app, installs it on the
# one that is booted, and starts it, printing what it says until it ends:
#
#     examples/mobile-window/ios/run.sh
#
# With --check it is not left running: TouchTests.m touches it and types at
# it, puts it away and brings it back, and the script fails unless it said it
# was told of each. With --build the .app is made and nothing more.
#
# SIMULATOR is the simulator's identifier, where several are booted. Needs
# Xcode with a simulator's runtime of iOS 17 or later, on Apple silicon.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
example=$(dirname "$here")
mode=${1:-run}
target=arm64-apple-ios-simulator
bundle=dev.sable.mobilewindow
simulator=${SIMULATOR:-booted}

(cd "$example" && sable build --target "$target")
out=$example/target/ios
app=$out/mobile-window.app
rm -rf "$app"
mkdir -p "$app"
cp "$example/target/$target/dev/mobile-window" "$app/"
cp "$here/Info.plist" "$app/"
signed=$(codesign --force --sign - "$app" 2>&1) || { echo "run.sh: codesign failed:" >&2; echo "$signed" >&2; exit 1; }
echo "$app"
if [ "$mode" = --build ]; then
    exit 0
fi

xcrun simctl terminate "$simulator" "$bundle" >/dev/null 2>&1 || true
xcrun simctl install "$simulator" "$app"
if [ "$mode" != --check ]; then
    exec xcrun simctl launch --console-pty "$simulator" "$bundle"
fi

if [ "$simulator" = booted ]; then
    simulator=$(xcrun simctl list devices booted | grep -oE '[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}' | head -1)
fi

# The key the UI test presses is a hardware keyboard's, beside which the one
# on the screen stays away from then on unless this simulator says otherwise,
# which it does while the script runs: what it said before is put back.
keyboard=com.apple.keyboard.preferences
minimizing=AutomaticMinimizationEnabled
before=$(xcrun simctl spawn "$simulator" defaults read "$keyboard" "$minimizing" 2>/dev/null | tr -d '\r') || before=
launched=
cleanUp() {
    xcrun simctl terminate "$simulator" "$bundle" >/dev/null 2>&1 || true
    if [ -n "$launched" ]; then
        kill "$launched" 2>/dev/null || true
    fi

    case "$before" in
        "") xcrun simctl spawn "$simulator" defaults delete "$keyboard" "$minimizing" >/dev/null 2>&1 || true ;;
        0)  xcrun simctl spawn "$simulator" defaults write "$keyboard" "$minimizing" -bool false || true ;;
        *)  xcrun simctl spawn "$simulator" defaults write "$keyboard" "$minimizing" -bool true || true ;;
    esac
}
trap cleanUp EXIT
xcrun simctl spawn "$simulator" defaults write "$keyboard" "$minimizing" -bool false

log=$out/said.txt
xcrun simctl launch --console-pty "$simulator" "$bundle" > "$log" 2>&1 &
launched=$!

said() {
    tr -d '\r' < "$log"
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
    exit 1
}

# The first launch after a simulator boots can take minutes.
expect '^window [1-9][0-9]*x[1-9][0-9]*, .* surface Metal$' 300
expect '^spelling misspeled, which may be misspelled$'
expect '^first frame$'
expect '^WindowFocusGained$'
xcrun simctl io "$simulator" screenshot "$out/before.png" >/dev/null 2>&1

touchIt() {
    xcodebuild test -project "$here/MobileWindowTouch.xcodeproj" -scheme TouchTests \
        -destination "id=$simulator" -derivedDataPath "$out/touch" > "$out/touch.txt" 2>&1
}

# Xcode's own test runner can crash in UIKit as it starts, soon after a
# simulator boots and before anything was touched: that, and nothing else, is
# tried once more.
touched=0
touchIt || touched=$?
if [ "$touched" != 0 ] && grep -q "The test runner crashed before establishing connection" "$out/touch.txt"; then
    echo "run.sh: Xcode's test runner crashed as it started; once more"
    touched=0
    touchIt || touched=$?
fi

if [ "$touched" != 0 ]; then
    tail -60 "$out/touch.txt" >&2
    said >&2
    exit 1
fi

expect '^TouchDown finger 0 at 160(\.[0-9]+)?,300'
expect '^TouchUp finger 0 at 160'
expect '^keyboard from [1-9]'
expect '^TextInput "a"$'
expect '^KeyDown Backspace$'
expect '^TouchMoved finger 0 at '
expect '^KeyDown B$'

# With Shift, which XCUITest now and then loses on its first such key.
expect '^which types [Bb]$'
expect '^KeyUp B$'
expect '^clipboard copied 🎈$'

# Turned upright, and out of Display P3: its red is 200, 60, 60 there.
expect '^picture copied$'
expect '^photo 20x40, Rgba8\(r: 21[0-9], g: 4[0-9], b: 5[0-9], a: 255\) over Rgba8\(r: [56][0-9], g: [56][0-9], b: 20[0-9], a: 255\)$'
expect '^answered .*Yes$'
expect '^picked nothing$'

# On its side: wider than it is high.
expect '^WindowResized [89][0-9][0-9]x[34][0-9][0-9], '

# With a gamepad plugged in, whose buttons are only read, frames go on.
if said | grep '^GamepadConnected' >/dev/null; then
    echo "run.sh: a gamepad is connected, so no rest was looked for"
else
    expect '^rested$'
fi

expect '^WindowFocusLost$'
expect '^Suspending$'
expect '^Resumed$'
echo "run.sh: the window ran, and was told of touches, typing, keys, answers, a turn, a rest and a suspension"
