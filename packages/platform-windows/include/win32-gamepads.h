/* What reading gamepads calls of Win32: XInput, HID devices and their files.
   Only src/generate-win32-gamepads.sh reads this; no C is compiled into the
   package.

   It stands in for the Windows SDK, as win32-windowing.h does: with
   PLATFORM_WINDOWS_SDK defined, the SDK's headers are included and clang checks
   each function, constant and struct here against them
   (generate-win32-gamepads.sh check; CI's Windows job runs it). Windows' types
   are macros here, so that nothing is declared that another binding has too, and
   the structs' names are this package's own. */
#pragma once

#include <stddef.h>
#include <stdint.h>

#ifdef PLATFORM_WINDOWS_SDK
#define _WIN32_WINNT 0x0A00
#define NTDDI_VERSION 0x0A000006
#include <windows.h>
#include <cfgmgr32.h>
#include <dbt.h>
#include <hidsdi.h>
#include <xinput.h>
#define SAME(ours, field, theirs, its) \
    _Static_assert(offsetof(ours, field) == offsetof(theirs, its), #ours "." #field " is not where " #its " is")
#define SIZED(ours, theirs) _Static_assert(sizeof(ours) == sizeof(theirs), #ours " is not a " #theirs)
#define CONSTANT(name, type, value) \
    static const type our##name = value; \
    _Static_assert((type)(name) == (type)(value), #name " is not " #value)
#else
#define SAME(ours, field, theirs, its) _Static_assert(1, "")
#define SIZED(ours, theirs) _Static_assert(1, "")
#define CONSTANT(name, type, value) static const type name = value
#define WINAPI
#define BOOL int
#define BOOLEAN unsigned char
#define BYTE unsigned char
#define DWORD unsigned long
#define ULONG unsigned long
#define PULONG unsigned long *
#define USHORT unsigned short
#define PUSHORT unsigned short *
#define NTSTATUS long
#define CONFIGRET unsigned long
#define HANDLE void *
#define HMODULE void *
#define LPVOID void *
#define PVOID void *
#define LPCVOID const void *
#define LPCSTR const char *
#define LPCWSTR const unsigned short *
#define PZZWSTR unsigned short *
#define DEVINSTID_W unsigned short *
#define LPDWORD unsigned long *
#define LPGUID WinGuid *
#define LPSECURITY_ATTRIBUTES void *
#define LPOVERLAPPED WinOverlapped *
#define PCHAR char *
#define FARPROC void *
#define HIDP_REPORT_TYPE int
#define PHIDP_PREPARSED_DATA void *
#define PHIDD_ATTRIBUTES WinHidAttributes *
#define PHIDP_CAPS WinHidCaps *
#define PHIDP_BUTTON_CAPS WinHidButtons *
#define PHIDP_VALUE_CAPS WinHidValues *
#define PHIDP_DATA WinHidData *
#define XINPUT_STATE WinPadState
#define XINPUT_VIBRATION WinPadMotors
#define XINPUT_BATTERY_INFORMATION WinPadBattery
#define XINPUT_CAPABILITIES WinPadAbilities
#endif

typedef struct WinGuid {
    unsigned int first;
    unsigned short second;
    unsigned short third;
    unsigned char rest[8];
} WinGuid;

SIZED(WinGuid, GUID);

/* XInput. */
typedef struct WinPadState {
    unsigned int packet;
    unsigned short buttons;
    unsigned char leftTrigger;
    unsigned char rightTrigger;
    short leftX;
    short leftY;
    short rightX;
    short rightY;
} WinPadState;

SIZED(WinPadState, XINPUT_STATE);
SAME(WinPadState, buttons, XINPUT_STATE, Gamepad.wButtons);
SAME(WinPadState, leftTrigger, XINPUT_STATE, Gamepad.bLeftTrigger);
SAME(WinPadState, leftX, XINPUT_STATE, Gamepad.sThumbLX);
SAME(WinPadState, rightY, XINPUT_STATE, Gamepad.sThumbRY);

typedef struct WinPadMotors {
    unsigned short left;
    unsigned short right;
} WinPadMotors;

SIZED(WinPadMotors, XINPUT_VIBRATION);

typedef struct WinPadBattery {
    unsigned char type;
    unsigned char level;
} WinPadBattery;

SIZED(WinPadBattery, XINPUT_BATTERY_INFORMATION);

/* What a pad has, of which its motors alone are read. */
typedef struct WinPadAbilities {
    unsigned char type;
    unsigned char subtype;
    unsigned short flags;
    unsigned short pad[6];
    unsigned short left;
    unsigned short right;
} WinPadAbilities;

SIZED(WinPadAbilities, XINPUT_CAPABILITIES);
SAME(WinPadAbilities, left, XINPUT_CAPABILITIES, Vibration.wLeftMotorSpeed);
SAME(WinPadAbilities, right, XINPUT_CAPABILITIES, Vibration.wRightMotorSpeed);

DWORD WINAPI XInputGetCapabilities(DWORD slot, DWORD flags, XINPUT_CAPABILITIES *abilities);
DWORD WINAPI XInputGetState(DWORD slot, XINPUT_STATE *state);
DWORD WINAPI XInputSetState(DWORD slot, XINPUT_VIBRATION *motors);
DWORD WINAPI XInputGetBatteryInformation(DWORD slot, BYTE of, XINPUT_BATTERY_INFORMATION *battery);

/* Which HID devices there are. */
CONFIGRET WINAPI CM_Get_Device_Interface_List_SizeW(PULONG count, LPGUID kind, DEVINSTID_W device, ULONG flags);
CONFIGRET WINAPI CM_Get_Device_Interface_ListW(LPGUID kind, DEVINSTID_W device, PZZWSTR names, ULONG count, ULONG flags);
CONSTANT(DBT_DEVNODES_CHANGED, int, 7);

/* What one is, and what it says. */
typedef struct WinHidAttributes {
    unsigned int size;
    unsigned short vendor;
    unsigned short product;
    unsigned short version;
} WinHidAttributes;

SIZED(WinHidAttributes, HIDD_ATTRIBUTES);
SAME(WinHidAttributes, version, HIDD_ATTRIBUTES, VersionNumber);

typedef struct WinHidCaps {
    unsigned short usage;
    unsigned short page;
    unsigned short inputLength;
    unsigned short outputLength;
    unsigned short featureLength;
    unsigned short reserved[17];
    unsigned short collections;
    unsigned short buttons;
    unsigned short values;
    unsigned short data;
    unsigned short rest[6];
} WinHidCaps;

SIZED(WinHidCaps, HIDP_CAPS);
SAME(WinHidCaps, inputLength, HIDP_CAPS, InputReportByteLength);
SAME(WinHidCaps, featureLength, HIDP_CAPS, FeatureReportByteLength);
SAME(WinHidCaps, buttons, HIDP_CAPS, NumberInputButtonCaps);
SAME(WinHidCaps, values, HIDP_CAPS, NumberInputValueCaps);
SAME(WinHidCaps, data, HIDP_CAPS, NumberInputDataIndices);

/* One that is no range has its usage and its index where a range has its first. */
typedef struct WinHidButtons {
    unsigned short page;
    unsigned char report;
    unsigned char isAlias;
    unsigned short bits;
    unsigned short collection;
    unsigned short collectionUsage;
    unsigned short collectionPage;
    unsigned char isRange;
    unsigned char isStringRange;
    unsigned char isDesignatorRange;
    unsigned char isAbsolute;
    unsigned int reserved[10];
    unsigned short firstUsage;
    unsigned short lastUsage;
    unsigned short strings[4];
    unsigned short firstIndex;
    unsigned short lastIndex;
} WinHidButtons;

SIZED(WinHidButtons, HIDP_BUTTON_CAPS);
SAME(WinHidButtons, report, HIDP_BUTTON_CAPS, ReportID);
SAME(WinHidButtons, isAlias, HIDP_BUTTON_CAPS, IsAlias);
SAME(WinHidButtons, isRange, HIDP_BUTTON_CAPS, IsRange);
SAME(WinHidButtons, firstUsage, HIDP_BUTTON_CAPS, Range.UsageMin);
SAME(WinHidButtons, firstUsage, HIDP_BUTTON_CAPS, NotRange.Usage);
SAME(WinHidButtons, firstIndex, HIDP_BUTTON_CAPS, Range.DataIndexMin);
SAME(WinHidButtons, firstIndex, HIDP_BUTTON_CAPS, NotRange.DataIndex);

typedef struct WinHidValues {
    unsigned short page;
    unsigned char report;
    unsigned char isAlias;
    unsigned short bits;
    unsigned short collection;
    unsigned short collectionUsage;
    unsigned short collectionPage;
    unsigned char isRange;
    unsigned char isStringRange;
    unsigned char isDesignatorRange;
    unsigned char isAbsolute;
    unsigned char hasNull;
    unsigned char reserved;
    unsigned short bitSize;
    unsigned short count;
    unsigned short reserved2[5];
    unsigned int unitExponent;
    unsigned int unit;
    int least;
    int most;
    int physicalLeast;
    int physicalMost;
    unsigned short firstUsage;
    unsigned short lastUsage;
    unsigned short strings[4];
    unsigned short firstIndex;
    unsigned short lastIndex;
} WinHidValues;

SIZED(WinHidValues, HIDP_VALUE_CAPS);
SAME(WinHidValues, report, HIDP_VALUE_CAPS, ReportID);
SAME(WinHidValues, isRange, HIDP_VALUE_CAPS, IsRange);
SAME(WinHidValues, bitSize, HIDP_VALUE_CAPS, BitSize);
SAME(WinHidValues, count, HIDP_VALUE_CAPS, ReportCount);
SAME(WinHidValues, least, HIDP_VALUE_CAPS, LogicalMin);
SAME(WinHidValues, most, HIDP_VALUE_CAPS, LogicalMax);
SAME(WinHidValues, firstUsage, HIDP_VALUE_CAPS, Range.UsageMin);
SAME(WinHidValues, firstIndex, HIDP_VALUE_CAPS, Range.DataIndexMin);
SAME(WinHidValues, firstIndex, HIDP_VALUE_CAPS, NotRange.DataIndex);

typedef struct WinHidData {
    unsigned short index;
    unsigned short reserved;
    unsigned int value;
} WinHidData;

SIZED(WinHidData, HIDP_DATA);
SAME(WinHidData, value, HIDP_DATA, RawValue);

BOOLEAN WINAPI HidD_GetAttributes(HANDLE file, PHIDD_ATTRIBUTES attributes);
BOOLEAN WINAPI HidD_GetProductString(HANDLE file, PVOID text, ULONG size);
BOOLEAN WINAPI HidD_GetSerialNumberString(HANDLE file, PVOID text, ULONG size);
BOOLEAN WINAPI HidD_GetPreparsedData(HANDLE file, PHIDP_PREPARSED_DATA *described);
BOOLEAN WINAPI HidD_FreePreparsedData(PHIDP_PREPARSED_DATA described);
BOOLEAN WINAPI HidD_GetFeature(HANDLE file, PVOID report, ULONG size);
BOOLEAN WINAPI HidD_SetNumInputBuffers(HANDLE file, ULONG count);
NTSTATUS WINAPI HidP_GetCaps(PHIDP_PREPARSED_DATA described, PHIDP_CAPS caps);
NTSTATUS WINAPI HidP_GetButtonCaps(HIDP_REPORT_TYPE type, PHIDP_BUTTON_CAPS caps, PUSHORT count, PHIDP_PREPARSED_DATA described);
NTSTATUS WINAPI HidP_GetValueCaps(HIDP_REPORT_TYPE type, PHIDP_VALUE_CAPS caps, PUSHORT count, PHIDP_PREPARSED_DATA described);
NTSTATUS WINAPI HidP_GetData(HIDP_REPORT_TYPE type, PHIDP_DATA data, PULONG count, PHIDP_PREPARSED_DATA described, PCHAR report, ULONG size);
CONSTANT(HIDP_STATUS_SUCCESS, int, 0x00110000);

/* Its file. */
typedef struct WinOverlapped {
    unsigned long long status;
    unsigned long long count;
    unsigned long long offset;
    void *event;
} WinOverlapped;

SIZED(WinOverlapped, OVERLAPPED);
SAME(WinOverlapped, event, OVERLAPPED, hEvent);

HANDLE WINAPI CreateFileW(LPCWSTR name, DWORD access, DWORD shared, LPSECURITY_ATTRIBUTES security, DWORD how, DWORD flags, HANDLE like);
HANDLE WINAPI CreateEventW(LPSECURITY_ATTRIBUTES security, BOOL isManual, BOOL isSet, LPCWSTR name);
BOOL WINAPI ReadFile(HANDLE file, LPVOID bytes, DWORD count, LPDWORD done, LPOVERLAPPED running);
BOOL WINAPI WriteFile(HANDLE file, LPCVOID bytes, DWORD count, LPDWORD done, LPOVERLAPPED running);
BOOL WINAPI GetOverlappedResult(HANDLE file, LPOVERLAPPED running, LPDWORD done, BOOL isWaited);
DWORD WINAPI WaitForSingleObject(HANDLE object, DWORD milliseconds);
BOOL WINAPI CancelIoEx(HANDLE file, LPOVERLAPPED running);
BOOL WINAPI CloseHandle(HANDLE handle);
DWORD WINAPI GetLastError(void);
FARPROC WINAPI GetProcAddress(HMODULE library, LPCSTR name);
CONSTANT(ERROR_IO_INCOMPLETE, int, 996);
CONSTANT(ERROR_IO_PENDING, int, 997);
