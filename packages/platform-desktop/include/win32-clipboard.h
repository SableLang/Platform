/* What WindowsFileClipboard and WindowsDropTargets call of Win32. Only src/generate-win32-clipboard.sh
   reads this; no C is compiled into the package.

   It stands in for the Windows SDK, as platform-clipboard's does (see its
   include/win32.h): with PLATFORM_WINDOWS_SDK defined, windows.h itself is
   included and clang checks each function and constant here against it
   (generate-win32-clipboard.sh check; CI's Windows job runs it). */
#pragma once

#include <stddef.h>

#ifdef PLATFORM_WINDOWS_SDK
#include <windows.h>
#include <shellapi.h>
#include <ole2.h>
#define CONSTANT(name, type, value) \
    static const type our##name = value; \
    _Static_assert((type)(name) == (type)(value), #name " is not " #value)
#else
#define CONSTANT(name, type, value) static const type name = value
#define WINAPI
typedef int BOOL;
typedef long HRESULT;
typedef unsigned short WCHAR;
typedef unsigned int UINT;
typedef void *HANDLE;
typedef void *HWND;
typedef void *HDROP;
typedef void *HGLOBAL;
typedef void *LPVOID;
typedef WCHAR *LPWSTR;
typedef size_t SIZE_T;
#endif

/* user32 */
BOOL WINAPI OpenClipboard(HWND owner);
BOOL WINAPI CloseClipboard(void);
BOOL WINAPI IsClipboardFormatAvailable(UINT format);
HANDLE WINAPI GetClipboardData(UINT format);
HANDLE WINAPI SetClipboardData(UINT format, HANDLE memory);

/* kernel32 */
HGLOBAL WINAPI GlobalAlloc(UINT flags, SIZE_T bytes);
HGLOBAL WINAPI GlobalFree(HGLOBAL memory);
LPVOID WINAPI GlobalLock(HGLOBAL memory);
BOOL WINAPI GlobalUnlock(HGLOBAL memory);

/* shell32 */
UINT WINAPI DragQueryFileW(HDROP files, UINT index, LPWSTR path, UINT units);

/* ole32 */
HRESULT WINAPI RevokeDragDrop(HWND window);

CONSTANT(CF_HDROP, UINT, 15u);
