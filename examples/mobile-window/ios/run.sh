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
codesign --force --sign - "$app" 2>/dev/null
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
# on the screen stays away from then on unless this simulator says otherwise.
xcrun simctl spawn "$simulator" defaults write com.apple.keyboard.preferences AutomaticMinimizationEnabled -bool false

log=$out/said.txt
xcrun simctl launch --console-pty "$simulator" "$bundle" > "$log" 2>&1 &
launched=$!
trap 'xcrun simctl terminate "$simulator" "$bundle" >/dev/null 2>&1 || true; kill $launched 2>/dev/null || true' EXIT

said() {
    tr -d '\r' < "$log"
}

# expect <pattern>: waits for a line, or fails with all there were.
expect() {
    for _ in $(seq 60); do
        if said | grep -qE "$1"; then
            echo "said: $1"
            return
        fi
        sleep 1
    done
    echo "run.sh: it never said '$1'. It said:" >&2
    said >&2
    exit 1
}

expect '^window [1-9][0-9]*x[1-9][0-9]*, .* surface Metal$'
expect '^clipboard copied 🎈$'
expect '^first frame$'
expect '^WindowFocusGained$'
xcrun simctl io "$simulator" screenshot "$out/before.png" >/dev/null 2>&1

if ! xcodebuild test -project "$here/MobileWindowTouch.xcodeproj" -scheme TouchTests \
    -destination "id=$simulator" -derivedDataPath "$out/touch" > "$out/touch.txt" 2>&1; then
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
expect '^which types B$'
expect '^KeyUp B$'
expect '^answered .*Yes$'
expect '^WindowFocusLost$'
expect '^Suspending$'
expect '^Resumed$'
echo "run.sh: the window ran, and was told of touches, typing, keys, an answer and a suspension"
