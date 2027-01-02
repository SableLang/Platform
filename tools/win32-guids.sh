#!/bin/sh
# Fails where a GUID of Windows' written in Sable is not the SDK's, in
# platform-windows, audio-wasapi and video-mediafoundation.
#
#     tools/win32-guids.sh
#
# Each is named in a comment on the line above it, as the SDK names it: an
# interface or a class (IAudioClient, TaskbarList), a GUID of its own
# (MFMediaType_Video), or a property key (PKEY_Device_FriendlyName), of which
# it is the first part. On any system this fails where one has no name. On
# Windows it also compiles a program that compares each with the SDK's, and runs
# it. CLANG names the clang.
set -eu
cd "$(dirname "$0")/.."
here=$(mktemp -d)
trap 'rm -rf "$here"' EXIT

# As: the file and line, the SDK's name, and its eleven numbers.
awk '
    /^ *\/\/ [A-Za-z0-9_]+\.$/ { name = $2; sub(/\.$/, "", name); named = NR; next }
    /(_GUID\(Data1:|WindowsGuid => WindowsGuid\(|WinGuid = WinGuid\()/ {
        line = $0
        sub(/.*(_GUID|WindowsGuid|WinGuid)\(/, "", line)
        sub(/\).*/, "", line)
        gsub(/[A-Za-z][A-Za-z0-9]*:|_|\[|\]| /, "", line)
        print FILENAME ":" FNR, (named == NR - 1 ? name : "-"), line
    }
' packages/platform-windows/src/*.sb packages/audio-wasapi/src/*.sb packages/video-mediafoundation/src/*.sb > "$here/guids"

if grep -E '^[^ ]* - ' "$here/guids"; then
    echo 'these GUIDs have no name above them, by which the SDK could be asked' >&2
    exit 1
fi

if [ "$(awk -F '[ ,]' 'NF != 13' "$here/guids" | wc -l)" -ne 0 ]; then
    echo 'these GUIDs are not eleven numbers' >&2
    awk -F '[ ,]' 'NF != 13' "$here/guids" >&2
    exit 1
fi

count=$(wc -l < "$here/guids" | tr -d ' ')
if [ "$count" -lt 50 ]; then
    echo "only $count GUIDs were found: this no longer reads them" >&2
    exit 1
fi

# C++, which knows an interface's by its name.
{
    cat << 'HEADERS'
#include <windows.h>
#include <initguid.h>
#include <audioclient.h>
#include <codecapi.h>
#include <d3d11.h>
#include <d3d11_4.h>
#include <dxgi1_6.h>
#include <hidclass.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfobjects.h>
#include <mftransform.h>
#include <mmdeviceapi.h>
#include <functiondiscoverykeys_devpkey.h>
#include <shlguid.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <spellcheck.h>
#include <stdio.h>
#include <strmif.h>
#include <windows.foundation.h>
#include <windows.data.xml.dom.h>
#include <windows.ui.notifications.h>

using namespace ABI::Windows::Data::Xml::Dom;
using namespace ABI::Windows::UI::Notifications;
using ABI::Windows::Foundation::IPropertyValue;
// Two that have no name of their own but for what they are of.
typedef ABI::Windows::Foundation::Collections::IMap<HSTRING, IInspectable *> IToastFields;
typedef ABI::Windows::Foundation::ITypedEventHandler<ToastNotification *, IInspectable *> IToastHandler;

static int failed = 0;

static void same(const char *place, const char *name, REFGUID theirs, const GUID ours) {
    if (!IsEqualGUID(theirs, ours)) {
        printf("%s is not %s\n", place, name);
        failed = 1;
    }
}

int main() {
HEADERS
    awk -F '[ ,]' '{
        its = $2 ~ /^PKEY_/ ? $2 ".fmtid" : $2 ~ /_/ ? $2 : "__uuidof(" $2 ")"
        printf "    same(\"%s\", \"%s\", %s, {%s, %s, %s, {%s, %s, %s, %s, %s, %s, %s, %s}});\n", $1, $2, its, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13
    }' "$here/guids"
    echo '    return failed;'
    echo '}'
} > "$here/guids.cpp"

if ! command -v cygpath > /dev/null; then
    exit 0
fi

"${CLANG:-clang}" -x c++ -std=c++17 -fms-extensions -D _CRT_SECURE_NO_WARNINGS "$(cygpath -m "$here/guids.cpp")" -o "$(cygpath -m "$here/guids.exe")" \
    -lmfuuid -luuid -ldxguid -lole32
"$here/guids.exe"
echo "$count GUIDs are the SDK's"
