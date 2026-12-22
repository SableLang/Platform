/* What Platform.SystemClipboard calls of Win32. Only src/generate-win32.sh
   reads this; no C is compiled into the package.

   It stands in for the Windows SDK, as platform-terminal's does (see its
   include/win32.h): with PLATFORM_WINDOWS_SDK defined, windows.h itself is
   included and clang checks each function and constant here against it
   (generate-win32.sh check; CI's Windows job runs it). */
#pragma once

#include <stddef.h>

#ifdef PLATFORM_WINDOWS_SDK
#include <windows.h>
#define CONSTANT(name, type, value) \
    static const type our##name = value; \
    _Static_assert((type)(name) == (type)(value), #name " is not " #value)
#else
#define CONSTANT(name, type, value) static const type name = value
#define WINAPI
typedef int BOOL;
typedef unsigned short WCHAR;
typedef unsigned int DWORD;
typedef unsigned int UINT;
typedef void *HANDLE;
typedef void *HWND;
typedef void *HMENU;
typedef void *HINSTANCE;
typedef void *HGLOBAL;
typedef void *LPVOID;
typedef const void *LPCVOID;
typedef const WCHAR *LPCWSTR;
typedef size_t SIZE_T;
#endif

/* user32 */
BOOL WINAPI OpenClipboard(HWND owner);
BOOL WINAPI CloseClipboard(void);
BOOL WINAPI EmptyClipboard(void);
BOOL WINAPI IsClipboardFormatAvailable(UINT format);
HANDLE WINAPI GetClipboardData(UINT format);
HANDLE WINAPI SetClipboardData(UINT format, HANDLE memory);
HWND WINAPI GetClipboardOwner(void);
BOOL WINAPI IsHungAppWindow(HWND window);
HWND WINAPI CreateWindowExW(DWORD extended, LPCWSTR kind, LPCWSTR title, DWORD style, int x, int y, int width, int height, HWND parent, HMENU menu,
    HINSTANCE instance, LPVOID parameter);
BOOL WINAPI DestroyWindow(HWND window);

/* kernel32 */
HGLOBAL WINAPI GlobalAlloc(UINT flags, SIZE_T bytes);
HGLOBAL WINAPI GlobalFree(HGLOBAL memory);
LPVOID WINAPI GlobalLock(HGLOBAL memory);
BOOL WINAPI GlobalUnlock(HGLOBAL memory);
SIZE_T WINAPI GlobalSize(HGLOBAL memory);

CONSTANT(CF_UNICODETEXT, UINT, 13u);
CONSTANT(GMEM_MOVEABLE, UINT, 2u);
