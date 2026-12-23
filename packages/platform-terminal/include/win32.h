/* What Platform.Terminal.System calls of Win32: the console, its
   pseudoconsoles (ConPTY), and a wait the thread pool keeps. Only
   src/generate-win32.sh reads this; no C is compiled into the package.

   The Windows SDK is not on the machines this package is written on, and
   windows.h is some hundred thousand declarations of which these are wanted.
   So this stands in for it, as packages/vulkan/include/windows.h does: its
   own handles and integers, of the widths Win32 gives them. On Windows, with
   PLATFORM_WINDOWS_SDK defined, windows.h itself is included instead, and
   clang then checks every function, constant and struct here against it
   (generate-win32.sh check; CI's Windows job runs it). */
#pragma once

#include <stddef.h>

#ifdef PLATFORM_WINDOWS_SDK
#include <windows.h>
#define CONSTANT(name, type, value) \
    static const type our##name = value; \
    _Static_assert((type)(name) == (type)(value), #name " is not " #value)
#define SAME(ours, field, theirs, its) \
    _Static_assert(offsetof(ours, field) == offsetof(theirs, its), #ours "." #field " is not where " #its " is")
#define SIZED(ours, theirs) _Static_assert(sizeof(ours) == sizeof(theirs), #ours " is not a " #theirs)
#else
#define CONSTANT(name, type, value) static const type name = value
#define SAME(ours, field, theirs, its) _Static_assert(1, "")
#define SIZED(ours, theirs) _Static_assert(1, "")
#define WINAPI
typedef int BOOL;
typedef unsigned char BOOLEAN;
typedef short SHORT;
typedef unsigned short WORD;
typedef unsigned short WCHAR;
typedef unsigned int DWORD;
typedef unsigned int ULONG;
typedef unsigned int UINT;
typedef int HRESULT;
typedef void *PVOID;
typedef void *HANDLE;
typedef void *HPCON;
typedef const void *LPCVOID;
typedef const WCHAR *LPCWSTR;
typedef DWORD *LPDWORD;
typedef HANDLE *PHANDLE;
typedef struct _SECURITY_ATTRIBUTES *LPSECURITY_ATTRIBUTES;
typedef struct _OVERLAPPED *LPOVERLAPPED;
typedef struct _INPUT_RECORD *PINPUT_RECORD;
typedef struct _CONSOLE_SCREEN_BUFFER_INFO *PCONSOLE_SCREEN_BUFFER_INFO;
typedef struct _COORD {
    SHORT X;
    SHORT Y;
} COORD;
typedef struct _FILETIME {
    DWORD dwLowDateTime;
    DWORD dwHighDateTime;
} FILETIME;
typedef FILETIME *LPFILETIME;
typedef BOOL (*PHANDLER_ROUTINE)(DWORD event);
typedef void (*WAITORTIMERCALLBACK)(PVOID context, BOOLEAN timedOut);
#endif

/* INPUT_RECORD, its union read as a key's (KEY_EVENT_RECORD). */
typedef struct ConsoleInput {
    WORD kind;
    BOOL isDown;
    WORD repeats;
    WORD key;
    WORD scan;
    WCHAR unit;
    DWORD controls;
} ConsoleInput;

SIZED(ConsoleInput, INPUT_RECORD);
SAME(ConsoleInput, kind, INPUT_RECORD, EventType);
SAME(ConsoleInput, isDown, INPUT_RECORD, Event.KeyEvent.bKeyDown);
SAME(ConsoleInput, repeats, INPUT_RECORD, Event.KeyEvent.wRepeatCount);
SAME(ConsoleInput, key, INPUT_RECORD, Event.KeyEvent.wVirtualKeyCode);
SAME(ConsoleInput, unit, INPUT_RECORD, Event.KeyEvent.uChar.UnicodeChar);

/* CONSOLE_SCREEN_BUFFER_INFO, srWindow's sides named. */
typedef struct ConsoleScreen {
    COORD size;
    COORD cursor;
    WORD attributes;
    SHORT left;
    SHORT top;
    SHORT right;
    SHORT bottom;
    COORD largest;
} ConsoleScreen;

SIZED(ConsoleScreen, CONSOLE_SCREEN_BUFFER_INFO);
SAME(ConsoleScreen, left, CONSOLE_SCREEN_BUFFER_INFO, srWindow.Left);
SAME(ConsoleScreen, bottom, CONSOLE_SCREEN_BUFFER_INFO, srWindow.Bottom);

/* Handles. */
HANDLE WINAPI CreateFileW(LPCWSTR path, DWORD access, DWORD share, LPSECURITY_ATTRIBUTES security, DWORD how, DWORD flags, HANDLE like);
BOOL WINAPI CloseHandle(HANDLE handle);
BOOL WINAPI WriteFile(HANDLE file, LPCVOID bytes, DWORD count, LPDWORD written, LPOVERLAPPED overlapped);
DWORD WINAPI GetLastError(void);

/* The console. */
BOOL WINAPI GetConsoleMode(HANDLE console, LPDWORD mode);
BOOL WINAPI SetConsoleMode(HANDLE console, DWORD mode);
UINT WINAPI GetConsoleOutputCP(void);
BOOL WINAPI SetConsoleOutputCP(UINT page);
BOOL WINAPI GetConsoleScreenBufferInfo(HANDLE screen, PCONSOLE_SCREEN_BUFFER_INFO info);
BOOL WINAPI GetNumberOfConsoleInputEvents(HANDLE input, LPDWORD count);
BOOL WINAPI ReadConsoleInputW(HANDLE input, PINPUT_RECORD records, DWORD room, LPDWORD count);
BOOL WINAPI WriteConsoleInputW(HANDLE input, const struct _INPUT_RECORD *records, DWORD count, LPDWORD written);

/* Its events, each heard on a thread made for it, and when that was made. */
BOOL WINAPI SetConsoleCtrlHandler(PHANDLER_ROUTINE handler, BOOL adds);
BOOL WINAPI GenerateConsoleCtrlEvent(DWORD event, DWORD group);
HANDLE WINAPI GetCurrentThread(void);
BOOL WINAPI GetThreadTimes(HANDLE thread, LPFILETIME created, LPFILETIME ended, LPFILETIME kernel, LPFILETIME user);
void WINAPI GetSystemTimePreciseAsFileTime(LPFILETIME now);

/* What a program's standard streams are: the tests' alone. */
BOOL WINAPI SetStdHandle(DWORD which, HANDLE handle);

/* A wait of the thread pool's, for the console's input to have some. */
BOOL WINAPI RegisterWaitForSingleObject(PHANDLE wait, HANDLE object, WAITORTIMERCALLBACK callback, PVOID context, ULONG milliseconds, ULONG flags);
BOOL WINAPI UnregisterWaitEx(HANDLE wait, HANDLE done);

/* Pseudoconsoles, from Windows 10 1809. */
HRESULT WINAPI CreatePseudoConsole(COORD size, HANDLE input, HANDLE output, DWORD flags, HPCON *console);
HRESULT WINAPI ResizePseudoConsole(HPCON console, COORD size);
void WINAPI ClosePseudoConsole(HPCON console);

CONSTANT(GENERIC_READ, DWORD, 0x80000000u);
CONSTANT(GENERIC_WRITE, DWORD, 0x40000000u);
CONSTANT(FILE_SHARE_READ, DWORD, 0x1u);
CONSTANT(FILE_SHARE_WRITE, DWORD, 0x2u);
CONSTANT(OPEN_EXISTING, DWORD, 3u);
CONSTANT(STD_INPUT_HANDLE, DWORD, 0xFFFFFFF6u);
CONSTANT(CP_UTF8, UINT, 65001u);
CONSTANT(INFINITE, ULONG, 0xFFFFFFFFu);
CONSTANT(WT_EXECUTEDEFAULT, ULONG, 0u);

CONSTANT(ENABLE_PROCESSED_INPUT, DWORD, 0x1u);
CONSTANT(ENABLE_LINE_INPUT, DWORD, 0x2u);
CONSTANT(ENABLE_ECHO_INPUT, DWORD, 0x4u);
CONSTANT(ENABLE_WINDOW_INPUT, DWORD, 0x8u);
CONSTANT(ENABLE_MOUSE_INPUT, DWORD, 0x10u);
CONSTANT(ENABLE_QUICK_EDIT_MODE, DWORD, 0x40u);
CONSTANT(ENABLE_EXTENDED_FLAGS, DWORD, 0x80u);
CONSTANT(ENABLE_VIRTUAL_TERMINAL_INPUT, DWORD, 0x200u);
CONSTANT(ENABLE_PROCESSED_OUTPUT, DWORD, 0x1u);
CONSTANT(ENABLE_VIRTUAL_TERMINAL_PROCESSING, DWORD, 0x4u);

CONSTANT(CTRL_C_EVENT, DWORD, 0u);
CONSTANT(CTRL_BREAK_EVENT, DWORD, 1u);

CONSTANT(KEY_EVENT, WORD, 0x1);
CONSTANT(WINDOW_BUFFER_SIZE_EVENT, WORD, 0x4);
CONSTANT(VK_MENU, WORD, 0x12);
