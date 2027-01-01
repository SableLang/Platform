#!/bin/sh
# Fails where a function of Windows is looked up and nothing calls it, or is
# called and nothing looks it up, in platform-windows, audio-wasapi and
# video-mediafoundation.
#
#     tools/win32-calls.sh
#
# The package opens Windows' libraries as it runs, and each part of it names
# the functions it wants (WindowsLibraries.open). One that is missing takes its
# whole part with it, so a name nobody needs is a Windows nobody can run on;
# and a call of one that was not named is a fault.
#
# A part's list is in the file its table is opened in. Which list a call goes by
# is told from what it is made on: 'calls.user' and 'calls.api' are
# WindowsCalls', 'shell.api' WindowsShell's, and so on below; 'api' alone is the
# file's own.
set -eu
cd "$(dirname "$0")/../packages/platform-windows/src"
here=$(mktemp -d)
trap 'rm -rf "$here"' EXIT

# Every call of a function on a table, as: the file, what it is made on, the
# name. A table's name begins it, and a function's with a capital or 'wgl'.
for file in *.sb; do
    case $file in *Binding.sb) continue ;; esac
    sed 's,//.*,,' "$file" | grep -oE '[A-Za-z0-9_.!?]*(api|user|kernel|win32|table)[!?]?\.(wgl)?[A-Z][A-Za-z0-9_]*\(' |
        sed -E 's/\($//; s/^(.*)\.([A-Za-z0-9_]+)$/\1 \2/' | sed -E "s/^!*/$file /" || true
done | sort -u > "$here/calls"

# The names a file looks up: the strings of 'called', or of the list given to
# WindowsLibraries.open.
names() {
    sed 's,//.*,,' "$1" | tr '\n' ' ' | grep -oE '(static let called = \[[^]]*\]|WindowsLibraries\.open\(\[[^]]*\], \[[^]]*\]\))' |
        sed -E 's/WindowsLibraries\.open\(\[[^]]*\],//' | grep -oE '"[A-Za-z0-9_]+"' | tr -d '"' | sort -u
}

failed=0
check() {
    list=$1
    shift
    names "$list" > "$here/named"
    : > "$here/made"
    for where in "$@"; do
        file=${where%%:*}
        on=${where#*:}
        awk -v file="$file" -v on="$on" '(file == "*" || $1 == file) && $2 ~ ("^" on "$")' "$here/calls" | tee -a "$here/seen" | cut -d ' ' -f 3 >> "$here/made"
    done

    sort -u "$here/made" -o "$here/made"
    for name in $(comm -23 "$here/named" "$here/made"); do
        echo "$list looks up $name, which nothing calls" >&2
        failed=1
    done

    for name in $(comm -13 "$here/named" "$here/made"); do
        echo "$name is called, which $list does not look up" >&2
        failed=1
    done
}

: > "$here/seen"
check GamepadCalls.sb 'GamepadCalls.sb:api' 'GamepadDevices.sb:calls.api' 'HidFile.sb:calls.api' 'HidTransfer.sb:calls.api' 'HidTransfer+Testing.sb:calls.api'
# Each file but those is a window's, the session's or the platform's, whose
# 'calls' are WindowsCalls.
sed -i.old -E '/^(GamepadDevices|HidFile|HidTransfer|HidTransfer\+Testing)\.sb calls/d' "$here/calls"
check WindowsCalls.sb 'WindowsCalls.sb:api' '*:((session|window)[.])?calls[.](api|user)' '*:WindowsCalls.shared[?].(api|user)'
check Win32.sb 'Win32.sb:api' '*:win32.api' '*:Win32.shared[?!].api'
check WindowsShell.sb 'WindowsShell.sb:api' '*:shell.api'
check WindowsFileClipboard.sb 'WindowsFileClipboard.sb:api' 'WindowsClipboard.sb:api' 'WindowsDrops.sb:api'
check WindowsGl.sb 'WindowsGl.sb:api' '*:gl.api'
check WindowsMessageBox.sb 'WindowsMessageBox.sb:(kernel|win32|controls.api)'
check WindowsBrightness.sb 'WindowsBrightness.sb:api'
check WindowsRuntime.sb 'WindowsRuntime.sb:api' '*:runtime.api'
check WindowsReason.sb 'WindowsReason.sb:api'
check WindowsWindowAppearance.sb 'WindowsWindowAppearance.sb:api'
sort -u "$here/seen" -o "$here/seen"
# A call that no list above is for would be one nobody checks.
left=$(grep -vxFf "$here/seen" "$here/calls" || true)
if [ -n "$left" ]; then
    echo "$left" | sed 's/^/not known whose table this is: /' >&2
    failed=1
fi

# The other two have one table each, 'calls', whose functions are called at once:
# what is got from an interface's 'calls' is made a function first.
for package in audio-wasapi video-mediafoundation; do
    cd "../../$package/src"
    case $package in audio-wasapi) list=WasapiLibrary.sb ;; *) list=MediaLibrary.sb ;; esac
    names "$list" > "$here/named"
    for file in *.sb; do
        case $file in *Binding.sb) continue ;; esac
        sed 's,//.*,,' "$file" | grep -oE 'calls\.[A-Z][A-Za-z0-9_]*\(' | sed -E 's/^calls\.//; s/\($//' || true
    done | sort -u > "$here/made"
    for name in $(comm -23 "$here/named" "$here/made"); do
        echo "$package/src/$list looks up $name, which nothing calls" >&2
        failed=1
    done

    for name in $(comm -13 "$here/named" "$here/made"); do
        echo "$name is called, which $package/src/$list does not look up" >&2
        failed=1
    done
done

exit $failed
