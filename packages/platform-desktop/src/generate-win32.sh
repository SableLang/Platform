#!/bin/sh
# Regenerates Win32Binding.sb, beside it, the binding of the Win32 headers
# the Windows readers call, with `sable bindgen`.
#
#     packages/platform-desktop/src/generate-win32.sh
#
# Runs on Windows alone (Git's bash), which has the headers: GitHub's
# windows-2025 runner made the one committed, from the Windows SDK
# 10.0.26100.0. WIN32_INCLUDE names the SDK's directory holding windows.h
# (else the newest SDK's is taken); SABLE names the sable to run.
#
# The three headers are those that declare what is called: GetSysColor and
# SystemParametersInfoW (winuser.h), RegGetValueW (winreg.h) and
# GetSystemPowerStatus (winbase.h). bindgen binds a C header whole (--bind
# narrows Objective-C and C++ alone), so they are cut down with windows.h's
# own switches: the NO... that leave out what is not asked for, and Windows
# Vista as the oldest Windows to run on, whose functions are all that are
# declared. windows.h is read first, as each of them needs.
#
# --dynamic makes Win32Functions the table of every function, filled as the
# program runs (Win32.sb), so nothing links with a DLL's import library and
# the binding compiles on every system. --internal keeps the declarations the
# module's own. `sable fix` takes out the types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
sable=${SABLE:-sable}
include=${WIN32_INCLUDE:-}
if [ -z "$include" ]; then
    kits="/c/Program Files (x86)/Windows Kits/10/Include"
    version=$(ls "$kits" 2>/dev/null | grep '^10\.' | sort -V | tail -n 1)
    include="$kits/$version/um"
fi
if [ ! -f "$include/windows.h" ]; then
    echo "no windows.h found: run this on Windows, or set WIN32_INCLUDE" >&2
    exit 1
fi
if command -v cygpath > /dev/null; then
    include=$(cygpath -m "$include")
    here=$(cygpath -m "$here")
fi

set -- -D WIN32_LEAN_AND_MEAN -D _WIN32_WINNT=0x0600 -D WINVER=0x0600 -D NTDDI_VERSION=0x06000000
for part in GDICAPMASKS VIRTUALKEYCODES WINMESSAGES WINSTYLES SYSMETRICS MENUS ICONS KEYSTATES SYSCOMMANDS \
    RASTEROPS SHOWWINDOW ATOM CLIPBOARD CTLMGR DRAWTEXT MB MSG NLS MEMMGR METAFILE OPENFILE SCROLL SERVICE \
    SOUND TEXTMETRIC WH WINOFFSETS COMM KANJI HELP PROFILER DEFERWINDOWPOS MCX MINMAX; do
    set -- "$@" -D "NO$part"
done

"$sable" bindgen "$include/winuser.h" "$include/winreg.h" "$include/winbase.h" \
    --dynamic Win32Functions --internal --module Platform.Desktop -o "$here/Win32Binding.sb" -- \
    "$@" -include windows.h
"$sable" fix "$here/Win32Binding.sb"
exec "$sable" fmt "$here/Win32Binding.sb"
