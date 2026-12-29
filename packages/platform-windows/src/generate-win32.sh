#!/bin/sh
# Regenerates Win32Binding.sb, beside it, the binding of the Win32 headers
# the Windows readers and WindowsShell call, with `sable bindgen`.
#
#     packages/platform-windows/src/generate-win32.sh
#     packages/platform-windows/src/generate-win32.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# Runs on Windows alone (Git's bash), which has the headers: GitHub's
# windows-2025 runner made the one committed, from the Windows SDK
# 10.0.26100.0. WIN32_INCLUDE names the SDK's directory holding windows.h
# (else the newest SDK's is taken); SABLE names the sable to run.
#
# The headers are those that declare what is called: GetSysColor and
# SystemParametersInfoW (winuser.h), RegGetValueW (winreg.h),
# GetSystemPowerStatus (winbase.h), COM's functions (combaseapi.h), FOF_...
# (shellapi.h), the shell's functions and interfaces (shobjidl_core.h,
# shlobj_core.h), DwmSetWindowAttribute (dwmapi.h), and GUID (guiddef.h),
# without which a struct that holds one is left out. bindgen binds a C header whole (--bind
# narrows Objective-C and C++ alone), so they are cut down with windows.h's
# own switches: the NO... that leave out what is not asked for, and Windows 7
# as the oldest Windows to run on, whose functions are all that are declared.
# windows.h and objbase.h are read first, as each of them needs.
#
# An interface is bound as C has it, a struct with a pointer to its table of
# functions (CINTERFACE). The shell declares some hundreds, so each but those
# named here is said to be declared already, by the guard the headers have
# round it.
# SHELLVIEWID is a type declared inside those guards that functions outside
# take.
#
# --dynamic makes Win32Functions the table of every function, filled as the
# program runs (Win32.sb), so nothing links with a DLL's import library and
# the binding compiles on every system. --internal keeps the declarations the
# module's own. `sable fix` takes out the types it writes and inference gives.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/platform-windows/src/generate-win32.sh packages/platform-windows/src/Win32Binding.sb
fi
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
interfaces=$(grep -oh '__I[A-Za-z0-9_]*_INTERFACE_DEFINED__' "$include/shobjidl_core.h" "$include/shlobj_core.h" | sort -u)
if command -v cygpath > /dev/null; then
    include=$(cygpath -m "$include")
    here=$(cygpath -m "$here")
fi

set -- -D WIN32_LEAN_AND_MEAN -D _WIN32_WINNT=0x0601 -D WINVER=0x0601 -D NTDDI_VERSION=0x06010000
for part in GDICAPMASKS VIRTUALKEYCODES WINSTYLES SYSMETRICS MENUS ICONS KEYSTATES SYSCOMMANDS \
    RASTEROPS SHOWWINDOW ATOM CLIPBOARD DRAWTEXT MB NLS MEMMGR METAFILE OPENFILE SCROLL SERVICE \
    SOUND TEXTMETRIC WH WINOFFSETS COMM KANJI HELP PROFILER MCX MINMAX; do
    set -- "$@" -D "NO$part"
done

set -- "$@" -D CINTERFACE -D SHELLVIEWID=GUID
for interface in $interfaces; do
    case $interface in
        __IFileOperation_INTERFACE_DEFINED__ | __IApplicationDestinations_INTERFACE_DEFINED__) ;;
        __IFileOperationProgressSink_INTERFACE_DEFINED__ | __IShellItem_INTERFACE_DEFINED__) ;;
        *) set -- "$@" -D "$interface" ;;
    esac
done

"$sable" bindgen "$include/winuser.h" "$include/winreg.h" "$include/winbase.h" "$include/combaseapi.h" \
    "$include/shellapi.h" "$include/shobjidl_core.h" "$include/shlobj_core.h" "$include/dwmapi.h" \
    "$include/../shared/guiddef.h" \
    --dynamic Win32Functions --internal --module Platform.Windows -o "$here/Win32Binding.sb" -- \
    "$@" -include windows.h -include objbase.h
"$sable" fix "$here/Win32Binding.sb"
exec "$sable" fmt "$here/Win32Binding.sb"
