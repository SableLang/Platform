/* What the windows, the displays, the shell, the notifications and the system's
   settings call of Win32, beside what win32-windowing.h and win32-clipboard.h
   have. Only src/generate-win32.sh reads this; no C is compiled into the
   package.

   It stands in for the Windows SDK, as they do: with PLATFORM_WINDOWS_SDK
   defined, the SDK's headers are included and clang checks each function,
   constant, struct and method here against them (generate-win32.sh check; CI's
   Windows job runs it). What is named as the SDK names it is declared by
   another name then (OWN). A handle the code tells from others is a pointer to
   its own struct, and any other a void *. An interface's methods that nothing
   here calls are counted and not named. */
#pragma once

#include <stddef.h>
#include <stdint.h>

#ifdef PLATFORM_WINDOWS_SDK
#define CINTERFACE
#define COBJMACROS
#define _WIN32_WINNT 0x0A00
#define NTDDI_VERSION 0x0A00000B
#include <windows.h>
#include <dwmapi.h>
#include <objbase.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shobjidl.h>
#define OWN(name) our##name
#define SAME(ours, field, theirs, its) \
    _Static_assert(offsetof(struct our##ours, field) == offsetof(theirs, its), #ours "." #field " is not where " #its " is")
#define SIZED(ours, theirs) _Static_assert(sizeof(struct our##ours) == sizeof(theirs), #ours " is not a " #theirs)
#define CONSTANT(name, type, value) \
    static const type our##name = value; \
    _Static_assert((type)(name) == (type)(value), #name " is not " #value)
#else
#define OWN(name) name
#define SAME(ours, field, theirs, its) _Static_assert(1, "")
#define SIZED(ours, theirs) _Static_assert(1, "")
#define CONSTANT(name, type, value) static const type name = value
#define WINAPI
#define CALLBACK
#define BOOL int
#define HRESULT long
#define LSTATUS long
#define LONG long
#define INT int
#define UINT unsigned int
#define UINT32 unsigned int
#define BYTE unsigned char
#define SHORT short
#define ATOM unsigned short
#define DWORD unsigned long
#define COLORREF unsigned long
#define EXECUTION_STATE unsigned long
#define SFGAOF unsigned long
#define WPARAM unsigned long long
#define UINT_PTR unsigned long long
#define ULONG_PTR unsigned long long
#define LPARAM long long
#define LRESULT long long
#define HWND struct HWND__ *
#define HDC struct HDC__ *
#define HINSTANCE struct HINSTANCE__ *
#define HMONITOR struct HMONITOR__ *
#define HICON struct HICON__ *
#define HCURSOR struct HICON__ *
#define HBRUSH void *
#define HMENU void *
#define HKL void *
#define HKEY void *
#define HRAWINPUT void *
#define HANDLE void *
#define HBITMAP void *
#define LPVOID void *
#define LPCVOID const void *
#define LPCWSTR const unsigned short *
#define PCWSTR const unsigned short *
#define LPWSTR unsigned short *
#define REFCLSID const struct _GUID *
#define REFIID const struct _GUID *
#define LPUNKNOWN void *
#define IBindCtx void
#define va_list void
#define TIMERPROC void *
#define DEVMODEW void
#define DISPLAYCONFIG_DEVICE_INFO_HEADER void
#define DISPLAYCONFIG_PATH_INFO void
#define DISPLAYCONFIG_MODE_INFO void
#define DISPLAYCONFIG_TOPOLOGY_ID int
#define BLENDFUNCTION void
#define PIDLIST_ABSOLUTE void *
#define PIDLIST_RELATIVE void *
#define PUITEMID_CHILD void *
#define PCIDLIST_ABSOLUTE const void *
#define PCUIDLIST_RELATIVE const void *
#define PCUITEMID_CHILD_ARRAY const void **
#define POINT struct tagPOINT
#define SIZE struct tagSIZE
#define RECT struct tagRECT
#define MSG struct tagMSG
#define PAINTSTRUCT struct tagPAINTSTRUCT
#define MONITORINFO struct tagMONITORINFO
#define WINDOWPLACEMENT struct tagWINDOWPLACEMENT
#define TRACKMOUSEEVENT struct tagTRACKMOUSEEVENT
#define RAWINPUTDEVICE struct tagRAWINPUTDEVICE
#define NOTIFYICONDATAW struct _NOTIFYICONDATAW
#define ACTCTXW struct tagACTCTXW
typedef struct tagWNDCLASSEXW WNDCLASSEXW;
typedef struct tagHIGHCONTRASTW HIGHCONTRASTW;
typedef struct _ICONINFO ICONINFO;
typedef struct _SYSTEM_POWER_STATUS SYSTEM_POWER_STATUS;
typedef struct FLASHWINFO FLASHWINFO;
typedef long long (*WNDPROC)(HWND, unsigned int, unsigned long long, long long);
typedef int (*MONITORENUMPROC)(HMONITOR, HDC, RECT *, long long);
#endif

/* Messages. */
CONSTANT(WM_MOVE, ptrdiff_t, 3);
CONSTANT(WM_SIZE, ptrdiff_t, 5);
CONSTANT(WM_SETFOCUS, ptrdiff_t, 7);
CONSTANT(WM_KILLFOCUS, ptrdiff_t, 8);
CONSTANT(WM_PAINT, ptrdiff_t, 0x000F);
CONSTANT(WM_CLOSE, ptrdiff_t, 0x0010);
CONSTANT(WM_QUERYENDSESSION, ptrdiff_t, 0x0011);
CONSTANT(WM_QUIT, ptrdiff_t, 0x0012);
CONSTANT(WM_ERASEBKGND, ptrdiff_t, 0x0014);
CONSTANT(WM_SYSCOLORCHANGE, ptrdiff_t, 0x0015);
CONSTANT(WM_SETTINGCHANGE, ptrdiff_t, 0x001A);
CONSTANT(WM_ACTIVATEAPP, ptrdiff_t, 0x001C);
CONSTANT(WM_SETCURSOR, ptrdiff_t, 0x0020);
CONSTANT(WM_MOUSEACTIVATE, ptrdiff_t, 0x0021);
CONSTANT(WM_GETMINMAXINFO, ptrdiff_t, 0x0024);
CONSTANT(WM_WINDOWPOSCHANGED, ptrdiff_t, 0x0047);
CONSTANT(WM_DISPLAYCHANGE, ptrdiff_t, 0x007E);
CONSTANT(WM_SETICON, ptrdiff_t, 0x0080);
CONSTANT(WM_NCCREATE, ptrdiff_t, 0x0081);
CONSTANT(WM_INPUT, ptrdiff_t, 0x00FF);
CONSTANT(WM_KEYDOWN, ptrdiff_t, 0x0100);
CONSTANT(WM_KEYFIRST, ptrdiff_t, 0x0100);
CONSTANT(WM_KEYUP, ptrdiff_t, 0x0101);
CONSTANT(WM_CHAR, ptrdiff_t, 0x0102);
CONSTANT(WM_DEADCHAR, ptrdiff_t, 0x0103);
CONSTANT(WM_SYSKEYDOWN, ptrdiff_t, 0x0104);
CONSTANT(WM_SYSKEYUP, ptrdiff_t, 0x0105);
CONSTANT(WM_SYSCHAR, ptrdiff_t, 0x0106);
CONSTANT(WM_SYSDEADCHAR, ptrdiff_t, 0x0107);
CONSTANT(WM_KEYLAST, ptrdiff_t, 0x0109);
CONSTANT(WM_IME_STARTCOMPOSITION, ptrdiff_t, 0x010D);
CONSTANT(WM_IME_ENDCOMPOSITION, ptrdiff_t, 0x010E);
CONSTANT(WM_IME_COMPOSITION, ptrdiff_t, 0x010F);
CONSTANT(WM_SYSCOMMAND, ptrdiff_t, 0x0112);
CONSTANT(WM_TIMER, ptrdiff_t, 0x0113);
CONSTANT(WM_MOUSEMOVE, ptrdiff_t, 0x0200);
CONSTANT(WM_LBUTTONDOWN, ptrdiff_t, 0x0201);
CONSTANT(WM_LBUTTONUP, ptrdiff_t, 0x0202);
CONSTANT(WM_RBUTTONDOWN, ptrdiff_t, 0x0204);
CONSTANT(WM_RBUTTONUP, ptrdiff_t, 0x0205);
CONSTANT(WM_MBUTTONDOWN, ptrdiff_t, 0x0207);
CONSTANT(WM_MBUTTONUP, ptrdiff_t, 0x0208);
CONSTANT(WM_MOUSEWHEEL, ptrdiff_t, 0x020A);
CONSTANT(WM_XBUTTONDOWN, ptrdiff_t, 0x020B);
CONSTANT(WM_XBUTTONUP, ptrdiff_t, 0x020C);
CONSTANT(WM_MOUSEHWHEEL, ptrdiff_t, 0x020E);
CONSTANT(WM_ENTERMENULOOP, ptrdiff_t, 0x0211);
CONSTANT(WM_EXITMENULOOP, ptrdiff_t, 0x0212);
CONSTANT(WM_SIZING, ptrdiff_t, 0x0214);
CONSTANT(WM_CAPTURECHANGED, ptrdiff_t, 0x0215);
CONSTANT(WM_POWERBROADCAST, ptrdiff_t, 0x0218);
CONSTANT(WM_DEVICECHANGE, ptrdiff_t, 0x0219);
CONSTANT(WM_ENTERSIZEMOVE, ptrdiff_t, 0x0231);
CONSTANT(WM_EXITSIZEMOVE, ptrdiff_t, 0x0232);
CONSTANT(WM_IME_SETCONTEXT, ptrdiff_t, 0x0281);
CONSTANT(WM_MOUSELEAVE, ptrdiff_t, 0x02A3);
CONSTANT(WM_DPICHANGED, ptrdiff_t, 0x02E0);
CONSTANT(WM_RENDERFORMAT, ptrdiff_t, 0x0305);
CONSTANT(WM_RENDERALLFORMATS, ptrdiff_t, 0x0306);
CONSTANT(WM_DESTROYCLIPBOARD, ptrdiff_t, 0x0307);
CONSTANT(WM_THEMECHANGED, ptrdiff_t, 0x031A);
CONSTANT(WM_CLIPBOARDUPDATE, ptrdiff_t, 0x031D);
CONSTANT(WM_DWMCOLORIZATIONCOLORCHANGED, ptrdiff_t, 0x0320);
CONSTANT(WM_USER, ptrdiff_t, 0x0400);
CONSTANT(WM_APP, ptrdiff_t, 0x8000);

/* Windows, and what is asked of them. Those of HWND_... are handles, which
   are their numbers here. */
CONSTANT(HWND_MESSAGE, ptrdiff_t, -3);
CONSTANT(HWND_NOTOPMOST, ptrdiff_t, -2);
CONSTANT(HWND_TOPMOST, ptrdiff_t, -1);
CONSTANT(DWMWA_USE_IMMERSIVE_DARK_MODE, DWORD, 20);
CONSTANT(ENDSESSION_CRITICAL, ptrdiff_t, 0x40000000);
CONSTANT(FLASHW_TIMERNOFG, ptrdiff_t, 0x000C);
CONSTANT(FLASHW_TRAY, ptrdiff_t, 2);
CONSTANT(HCF_HIGHCONTRASTON, ptrdiff_t, 1);
CONSTANT(HTCLIENT, ptrdiff_t, 1);
CONSTANT(LWA_ALPHA, ptrdiff_t, 2);
CONSTANT(MA_NOACTIVATE, ptrdiff_t, 3);
CONSTANT(MONITORINFOF_PRIMARY, ptrdiff_t, 1);
CONSTANT(MONITOR_DEFAULTTONEAREST, ptrdiff_t, 2);
CONSTANT(MWMO_INPUTAVAILABLE, ptrdiff_t, 4);
CONSTANT(PM_NOREMOVE, ptrdiff_t, 0);
CONSTANT(PM_REMOVE, ptrdiff_t, 1);
CONSTANT(QS_ALLINPUT, ptrdiff_t, 0x1CFF);
CONSTANT(SIZE_MAXIMIZED, ptrdiff_t, 2);
CONSTANT(SIZE_MINIMIZED, ptrdiff_t, 1);
CONSTANT(SIZE_RESTORED, ptrdiff_t, 0);
CONSTANT(SPI_GETCLIENTAREAANIMATION, ptrdiff_t, 0x1042);
CONSTANT(SPI_GETHIGHCONTRAST, ptrdiff_t, 0x0042);
CONSTANT(SPI_SETWORKAREA, ptrdiff_t, 0x002F);
CONSTANT(SWP_FRAMECHANGED, ptrdiff_t, 0x0020);
CONSTANT(SWP_NOACTIVATE, ptrdiff_t, 0x0010);
CONSTANT(SWP_NOMOVE, ptrdiff_t, 2);
CONSTANT(SWP_NOSIZE, ptrdiff_t, 1);
CONSTANT(SWP_NOZORDER, ptrdiff_t, 4);
CONSTANT(TME_LEAVE, ptrdiff_t, 2);
CONSTANT(ULW_ALPHA, ptrdiff_t, 2);
CONSTANT(WDA_EXCLUDEFROMCAPTURE, ptrdiff_t, 0x0011);
CONSTANT(WDA_MONITOR, ptrdiff_t, 1);
CONSTANT(WDA_NONE, ptrdiff_t, 0);
CONSTANT(WMSZ_BOTTOM, ptrdiff_t, 6);
CONSTANT(WMSZ_BOTTOMLEFT, ptrdiff_t, 7);
CONSTANT(WMSZ_LEFT, ptrdiff_t, 1);
CONSTANT(WMSZ_RIGHT, ptrdiff_t, 2);
CONSTANT(WMSZ_TOP, ptrdiff_t, 3);
CONSTANT(WMSZ_TOPLEFT, ptrdiff_t, 4);
CONSTANT(WMSZ_TOPRIGHT, ptrdiff_t, 5);
CONSTANT(WPF_RESTORETOMAXIMIZED, ptrdiff_t, 2);

/* Displays. */
CONSTANT(ENUM_CURRENT_SETTINGS, DWORD, 0xFFFFFFFFu);
CONSTANT(CDS_FULLSCREEN, ptrdiff_t, 4);
CONSTANT(DISP_CHANGE_SUCCESSFUL, ptrdiff_t, 0);

/* The keyboard and the mouse. */
CONSTANT(MAPVK_VK_TO_VSC_EX, ptrdiff_t, 4);
CONSTANT(MOUSE_MOVE_ABSOLUTE, ptrdiff_t, 1);
CONSTANT(MOUSE_VIRTUAL_DESKTOP, ptrdiff_t, 2);
CONSTANT(RIDEV_REMOVE, ptrdiff_t, 1);
CONSTANT(RID_INPUT, ptrdiff_t, 0x10000003);
CONSTANT(RIM_TYPEMOUSE, ptrdiff_t, 0);

/* The system's cursors, which are numbers where a name goes. */
CONSTANT(IDC_APPSTARTING, ptrdiff_t, 32650);
CONSTANT(IDC_ARROW, ptrdiff_t, 32512);
CONSTANT(IDC_CROSS, ptrdiff_t, 32515);
CONSTANT(IDC_HAND, ptrdiff_t, 32649);
CONSTANT(IDC_HELP, ptrdiff_t, 32651);
CONSTANT(IDC_IBEAM, ptrdiff_t, 32513);
CONSTANT(IDC_NO, ptrdiff_t, 32648);
CONSTANT(IDC_SIZEALL, ptrdiff_t, 32646);
CONSTANT(IDC_SIZENESW, ptrdiff_t, 32643);
CONSTANT(IDC_SIZENS, ptrdiff_t, 32645);
CONSTANT(IDC_SIZENWSE, ptrdiff_t, 32642);
CONSTANT(IDC_SIZEWE, ptrdiff_t, 32644);
CONSTANT(IDC_WAIT, ptrdiff_t, 32514);

/* The system. The key is a handle, its 32 bits signed. */
CONSTANT(HKEY_CURRENT_USER, ptrdiff_t, -2147483647);
CONSTANT(ACTCTX_FLAG_RESOURCE_NAME_VALID, ptrdiff_t, 8);
CONSTANT(COLOR_BTNFACE, ptrdiff_t, 0x000F);
CONSTANT(COLOR_BTNTEXT, ptrdiff_t, 0x0012);
CONSTANT(COLOR_GRAYTEXT, ptrdiff_t, 0x0011);
CONSTANT(COLOR_HIGHLIGHT, ptrdiff_t, 0x000D);
CONSTANT(COLOR_HIGHLIGHTTEXT, ptrdiff_t, 0x000E);
CONSTANT(COLOR_HOTLIGHT, ptrdiff_t, 0x001A);
CONSTANT(COLOR_WINDOW, ptrdiff_t, 5);
CONSTANT(COLOR_WINDOWTEXT, ptrdiff_t, 8);
CONSTANT(GMEM_MOVEABLE, ptrdiff_t, 2);
CONSTANT(GMEM_ZEROINIT, ptrdiff_t, 0x0040);
CONSTANT(ICON_BIG, ptrdiff_t, 1);
CONSTANT(ICON_SMALL, ptrdiff_t, 0);
CONSTANT(REG_SZ, ptrdiff_t, 1);
CONSTANT(RRF_RT_REG_DWORD, ptrdiff_t, 0x0010);

/* Notifications. */
CONSTANT(NIF_ICON, ptrdiff_t, 2);
CONSTANT(NIF_INFO, ptrdiff_t, 0x0010);
CONSTANT(NIF_MESSAGE, ptrdiff_t, 1);
CONSTANT(NIF_TIP, ptrdiff_t, 4);
CONSTANT(NIIF_LARGE_ICON, ptrdiff_t, 0x20);
CONSTANT(NIIF_NONE, ptrdiff_t, 0);
CONSTANT(NIIF_NOSOUND, ptrdiff_t, 0x10);
CONSTANT(NIIF_USER, ptrdiff_t, 4);
CONSTANT(NIM_ADD, ptrdiff_t, 0);
CONSTANT(NIM_DELETE, ptrdiff_t, 2);
CONSTANT(NIN_BALLOONHIDE, ptrdiff_t, 0x0403);
CONSTANT(NIN_BALLOONTIMEOUT, ptrdiff_t, 0x0404);
CONSTANT(NIN_BALLOONUSERCLICK, ptrdiff_t, 0x0405);

/* The shell. */
CONSTANT(SHARD_PATHW, UINT, 3);
CONSTANT(SIGDN_FILESYSPATH, int, (int)0x80058000);
CONSTANT(FOFX_EARLYFAILURE, ptrdiff_t, 0x100000);
CONSTANT(FOFX_RECYCLEONDELETE, ptrdiff_t, 0x80000);
CONSTANT(FOF_ALLOWUNDO, ptrdiff_t, 0x0040);
CONSTANT(FOF_NOCONFIRMATION, ptrdiff_t, 0x0010);
CONSTANT(FOF_NOERRORUI, ptrdiff_t, 0x0400);
CONSTANT(FOF_SILENT, ptrdiff_t, 4);
CONSTANT(TSF_DELETE_RECYCLE_IF_POSSIBLE, ptrdiff_t, 0x80);

/* What they are asked with. */
struct OWN(_GUID) {
    DWORD Data1;
    unsigned short Data2;
    unsigned short Data3;
    BYTE Data4[8];
};

SIZED(_GUID, GUID);
SAME(_GUID, Data1, GUID, Data1);
SAME(_GUID, Data2, GUID, Data2);
SAME(_GUID, Data3, GUID, Data3);
SAME(_GUID, Data4, GUID, Data4);

struct OWN(tagPOINT) {
    LONG x;
    LONG y;
};

SIZED(tagPOINT, POINT);
SAME(tagPOINT, x, POINT, x);
SAME(tagPOINT, y, POINT, y);

struct OWN(tagSIZE) {
    LONG cx;
    LONG cy;
};

SIZED(tagSIZE, SIZE);
SAME(tagSIZE, cx, SIZE, cx);
SAME(tagSIZE, cy, SIZE, cy);

struct OWN(tagRECT) {
    LONG left;
    LONG top;
    LONG right;
    LONG bottom;
};

SIZED(tagRECT, RECT);
SAME(tagRECT, left, RECT, left);
SAME(tagRECT, top, RECT, top);
SAME(tagRECT, right, RECT, right);
SAME(tagRECT, bottom, RECT, bottom);

struct OWN(tagMSG) {
    HWND hwnd;
    UINT message;
    ULONG_PTR wParam;
    LPARAM lParam;
    DWORD time;
    struct OWN(tagPOINT) pt;
};

SIZED(tagMSG, MSG);
SAME(tagMSG, hwnd, MSG, hwnd);
SAME(tagMSG, message, MSG, message);
SAME(tagMSG, wParam, MSG, wParam);
SAME(tagMSG, lParam, MSG, lParam);
SAME(tagMSG, time, MSG, time);
SAME(tagMSG, pt, MSG, pt);

struct OWN(tagPAINTSTRUCT) {
    HDC hdc;
    int fErase;
    struct OWN(tagRECT) rcPaint;
    int fRestore;
    int fIncUpdate;
    BYTE rgbReserved[32];
};

SIZED(tagPAINTSTRUCT, PAINTSTRUCT);
SAME(tagPAINTSTRUCT, hdc, PAINTSTRUCT, hdc);
SAME(tagPAINTSTRUCT, fErase, PAINTSTRUCT, fErase);
SAME(tagPAINTSTRUCT, rcPaint, PAINTSTRUCT, rcPaint);
SAME(tagPAINTSTRUCT, fRestore, PAINTSTRUCT, fRestore);
SAME(tagPAINTSTRUCT, fIncUpdate, PAINTSTRUCT, fIncUpdate);
SAME(tagPAINTSTRUCT, rgbReserved, PAINTSTRUCT, rgbReserved);

struct OWN(tagWNDCLASSEXW) {
    UINT cbSize;
    UINT style;
    WNDPROC lpfnWndProc;
    int cbClsExtra;
    int cbWndExtra;
    HINSTANCE hInstance;
    HICON hIcon;
    HICON hCursor;
    HBRUSH hbrBackground;
    const unsigned short *lpszMenuName;
    const unsigned short *lpszClassName;
    HICON hIconSm;
};

SIZED(tagWNDCLASSEXW, WNDCLASSEXW);
SAME(tagWNDCLASSEXW, cbSize, WNDCLASSEXW, cbSize);
SAME(tagWNDCLASSEXW, style, WNDCLASSEXW, style);
SAME(tagWNDCLASSEXW, lpfnWndProc, WNDCLASSEXW, lpfnWndProc);
SAME(tagWNDCLASSEXW, cbClsExtra, WNDCLASSEXW, cbClsExtra);
SAME(tagWNDCLASSEXW, cbWndExtra, WNDCLASSEXW, cbWndExtra);
SAME(tagWNDCLASSEXW, hInstance, WNDCLASSEXW, hInstance);
SAME(tagWNDCLASSEXW, hIcon, WNDCLASSEXW, hIcon);
SAME(tagWNDCLASSEXW, hCursor, WNDCLASSEXW, hCursor);
SAME(tagWNDCLASSEXW, hbrBackground, WNDCLASSEXW, hbrBackground);
SAME(tagWNDCLASSEXW, lpszMenuName, WNDCLASSEXW, lpszMenuName);
SAME(tagWNDCLASSEXW, lpszClassName, WNDCLASSEXW, lpszClassName);
SAME(tagWNDCLASSEXW, hIconSm, WNDCLASSEXW, hIconSm);

struct OWN(tagMINMAXINFO) {
    struct OWN(tagPOINT) ptReserved;
    struct OWN(tagPOINT) ptMaxSize;
    struct OWN(tagPOINT) ptMaxPosition;
    struct OWN(tagPOINT) ptMinTrackSize;
    struct OWN(tagPOINT) ptMaxTrackSize;
};

SIZED(tagMINMAXINFO, MINMAXINFO);
SAME(tagMINMAXINFO, ptReserved, MINMAXINFO, ptReserved);
SAME(tagMINMAXINFO, ptMaxSize, MINMAXINFO, ptMaxSize);
SAME(tagMINMAXINFO, ptMaxPosition, MINMAXINFO, ptMaxPosition);
SAME(tagMINMAXINFO, ptMinTrackSize, MINMAXINFO, ptMinTrackSize);
SAME(tagMINMAXINFO, ptMaxTrackSize, MINMAXINFO, ptMaxTrackSize);

struct OWN(tagWINDOWPLACEMENT) {
    UINT length;
    UINT flags;
    UINT showCmd;
    struct OWN(tagPOINT) ptMinPosition;
    struct OWN(tagPOINT) ptMaxPosition;
    struct OWN(tagRECT) rcNormalPosition;
};

SIZED(tagWINDOWPLACEMENT, WINDOWPLACEMENT);
SAME(tagWINDOWPLACEMENT, length, WINDOWPLACEMENT, length);
SAME(tagWINDOWPLACEMENT, flags, WINDOWPLACEMENT, flags);
SAME(tagWINDOWPLACEMENT, showCmd, WINDOWPLACEMENT, showCmd);
SAME(tagWINDOWPLACEMENT, ptMinPosition, WINDOWPLACEMENT, ptMinPosition);
SAME(tagWINDOWPLACEMENT, ptMaxPosition, WINDOWPLACEMENT, ptMaxPosition);
SAME(tagWINDOWPLACEMENT, rcNormalPosition, WINDOWPLACEMENT, rcNormalPosition);

struct OWN(FLASHWINFO) {
    UINT cbSize;
    HWND hwnd;
    DWORD dwFlags;
    UINT uCount;
    DWORD dwTimeout;
};

SIZED(FLASHWINFO, FLASHWINFO);
SAME(FLASHWINFO, cbSize, FLASHWINFO, cbSize);
SAME(FLASHWINFO, hwnd, FLASHWINFO, hwnd);
SAME(FLASHWINFO, dwFlags, FLASHWINFO, dwFlags);
SAME(FLASHWINFO, uCount, FLASHWINFO, uCount);
SAME(FLASHWINFO, dwTimeout, FLASHWINFO, dwTimeout);

struct OWN(tagMONITORINFO) {
    DWORD cbSize;
    struct OWN(tagRECT) rcMonitor;
    struct OWN(tagRECT) rcWork;
    DWORD dwFlags;
};

SIZED(tagMONITORINFO, MONITORINFO);
SAME(tagMONITORINFO, cbSize, MONITORINFO, cbSize);
SAME(tagMONITORINFO, rcMonitor, MONITORINFO, rcMonitor);
SAME(tagMONITORINFO, rcWork, MONITORINFO, rcWork);
SAME(tagMONITORINFO, dwFlags, MONITORINFO, dwFlags);

/* The same, and the display's name after it. */
struct OWN(tagMONITORINFOEXW) {
    DWORD cbSize;
    struct OWN(tagRECT) rcMonitor;
    struct OWN(tagRECT) rcWork;
    DWORD dwFlags;
    unsigned short szDevice[32];
};

SIZED(tagMONITORINFOEXW, MONITORINFOEXW);
SAME(tagMONITORINFOEXW, cbSize, MONITORINFOEXW, cbSize);
SAME(tagMONITORINFOEXW, rcMonitor, MONITORINFOEXW, rcMonitor);
SAME(tagMONITORINFOEXW, rcWork, MONITORINFOEXW, rcWork);
SAME(tagMONITORINFOEXW, dwFlags, MONITORINFOEXW, dwFlags);
SAME(tagMONITORINFOEXW, szDevice, MONITORINFOEXW, szDevice);

struct OWN(tagTRACKMOUSEEVENT) {
    DWORD cbSize;
    DWORD dwFlags;
    HWND hwndTrack;
    DWORD dwHoverTime;
};

SIZED(tagTRACKMOUSEEVENT, TRACKMOUSEEVENT);
SAME(tagTRACKMOUSEEVENT, cbSize, TRACKMOUSEEVENT, cbSize);
SAME(tagTRACKMOUSEEVENT, dwFlags, TRACKMOUSEEVENT, dwFlags);
SAME(tagTRACKMOUSEEVENT, hwndTrack, TRACKMOUSEEVENT, hwndTrack);
SAME(tagTRACKMOUSEEVENT, dwHoverTime, TRACKMOUSEEVENT, dwHoverTime);

struct OWN(tagRAWINPUTDEVICE) {
    unsigned short usUsagePage;
    unsigned short usUsage;
    DWORD dwFlags;
    HWND hwndTarget;
};

SIZED(tagRAWINPUTDEVICE, RAWINPUTDEVICE);
SAME(tagRAWINPUTDEVICE, usUsagePage, RAWINPUTDEVICE, usUsagePage);
SAME(tagRAWINPUTDEVICE, usUsage, RAWINPUTDEVICE, usUsage);
SAME(tagRAWINPUTDEVICE, dwFlags, RAWINPUTDEVICE, dwFlags);
SAME(tagRAWINPUTDEVICE, hwndTarget, RAWINPUTDEVICE, hwndTarget);

struct OWN(tagRAWINPUTHEADER) {
    DWORD dwType;
    DWORD dwSize;
    void *hDevice;
    ULONG_PTR wParam;
};

SIZED(tagRAWINPUTHEADER, RAWINPUTHEADER);
SAME(tagRAWINPUTHEADER, dwType, RAWINPUTHEADER, dwType);
SAME(tagRAWINPUTHEADER, dwSize, RAWINPUTHEADER, dwSize);
SAME(tagRAWINPUTHEADER, hDevice, RAWINPUTHEADER, hDevice);
SAME(tagRAWINPUTHEADER, wParam, RAWINPUTHEADER, wParam);

struct OWN(tagRAWMOUSE) {
    unsigned short usFlags;
    DWORD ulButtons;
    DWORD ulRawButtons;
    LONG lLastX;
    LONG lLastY;
    DWORD ulExtraInformation;
};

SIZED(tagRAWMOUSE, RAWMOUSE);
SAME(tagRAWMOUSE, usFlags, RAWMOUSE, usFlags);
SAME(tagRAWMOUSE, ulButtons, RAWMOUSE, ulButtons);
SAME(tagRAWMOUSE, ulRawButtons, RAWMOUSE, ulRawButtons);
SAME(tagRAWMOUSE, lLastX, RAWMOUSE, lLastX);
SAME(tagRAWMOUSE, lLastY, RAWMOUSE, lLastY);
SAME(tagRAWMOUSE, ulExtraInformation, RAWMOUSE, ulExtraInformation);

/* A mouse's, the largest of what it may be of. */
struct OWN(tagRAWINPUT) {
    struct OWN(tagRAWINPUTHEADER) header;
    struct {
        struct OWN(tagRAWMOUSE) mouse;
    } data;
};

SIZED(tagRAWINPUT, RAWINPUT);
SAME(tagRAWINPUT, header, RAWINPUT, header);
SAME(tagRAWINPUT, data.mouse, RAWINPUT, data.mouse);

struct OWN(_ICONINFO) {
    int fIcon;
    DWORD xHotspot;
    DWORD yHotspot;
    HBITMAP hbmMask;
    HBITMAP hbmColor;
};

SIZED(_ICONINFO, ICONINFO);
SAME(_ICONINFO, fIcon, ICONINFO, fIcon);
SAME(_ICONINFO, xHotspot, ICONINFO, xHotspot);
SAME(_ICONINFO, yHotspot, ICONINFO, yHotspot);
SAME(_ICONINFO, hbmMask, ICONINFO, hbmMask);
SAME(_ICONINFO, hbmColor, ICONINFO, hbmColor);

struct OWN(tagHIGHCONTRASTW) {
    UINT cbSize;
    DWORD dwFlags;
    const unsigned short *lpszDefaultScheme;
};

SIZED(tagHIGHCONTRASTW, HIGHCONTRASTW);
SAME(tagHIGHCONTRASTW, cbSize, HIGHCONTRASTW, cbSize);
SAME(tagHIGHCONTRASTW, dwFlags, HIGHCONTRASTW, dwFlags);
SAME(tagHIGHCONTRASTW, lpszDefaultScheme, HIGHCONTRASTW, lpszDefaultScheme);

struct OWN(_SYSTEM_POWER_STATUS) {
    BYTE ACLineStatus;
    BYTE BatteryFlag;
    BYTE BatteryLifePercent;
    BYTE SystemStatusFlag;
    DWORD BatteryLifeTime;
    DWORD BatteryFullLifeTime;
};

SIZED(_SYSTEM_POWER_STATUS, SYSTEM_POWER_STATUS);
SAME(_SYSTEM_POWER_STATUS, ACLineStatus, SYSTEM_POWER_STATUS, ACLineStatus);
SAME(_SYSTEM_POWER_STATUS, BatteryFlag, SYSTEM_POWER_STATUS, BatteryFlag);
SAME(_SYSTEM_POWER_STATUS, BatteryLifePercent, SYSTEM_POWER_STATUS, BatteryLifePercent);
SAME(_SYSTEM_POWER_STATUS, SystemStatusFlag, SYSTEM_POWER_STATUS, SystemStatusFlag);
SAME(_SYSTEM_POWER_STATUS, BatteryLifeTime, SYSTEM_POWER_STATUS, BatteryLifeTime);
SAME(_SYSTEM_POWER_STATUS, BatteryFullLifeTime, SYSTEM_POWER_STATUS, BatteryFullLifeTime);

struct OWN(tagACTCTXW) {
    DWORD cbSize;
    DWORD dwFlags;
    const unsigned short *lpSource;
    unsigned short wProcessorArchitecture;
    unsigned short wLangId;
    const unsigned short *lpAssemblyDirectory;
    const unsigned short *lpResourceName;
    const unsigned short *lpApplicationName;
    HINSTANCE hModule;
};

SIZED(tagACTCTXW, ACTCTXW);
SAME(tagACTCTXW, cbSize, ACTCTXW, cbSize);
SAME(tagACTCTXW, dwFlags, ACTCTXW, dwFlags);
SAME(tagACTCTXW, lpSource, ACTCTXW, lpSource);
SAME(tagACTCTXW, wProcessorArchitecture, ACTCTXW, wProcessorArchitecture);
SAME(tagACTCTXW, wLangId, ACTCTXW, wLangId);
SAME(tagACTCTXW, lpAssemblyDirectory, ACTCTXW, lpAssemblyDirectory);
SAME(tagACTCTXW, lpResourceName, ACTCTXW, lpResourceName);
SAME(tagACTCTXW, lpApplicationName, ACTCTXW, lpApplicationName);
SAME(tagACTCTXW, hModule, ACTCTXW, hModule);

struct OWN(_NOTIFYICONDATAW) {
    DWORD cbSize;
    HWND hWnd;
    UINT uID;
    UINT uFlags;
    UINT uCallbackMessage;
    HICON hIcon;
    unsigned short szTip[128];
    DWORD dwState;
    DWORD dwStateMask;
    unsigned short szInfo[256];
    UINT uVersion;
    unsigned short szInfoTitle[64];
    DWORD dwInfoFlags;
    struct OWN(_GUID) guidItem;
    HICON hBalloonIcon;
};

SIZED(_NOTIFYICONDATAW, NOTIFYICONDATAW);
SAME(_NOTIFYICONDATAW, cbSize, NOTIFYICONDATAW, cbSize);
SAME(_NOTIFYICONDATAW, hWnd, NOTIFYICONDATAW, hWnd);
SAME(_NOTIFYICONDATAW, uID, NOTIFYICONDATAW, uID);
SAME(_NOTIFYICONDATAW, uFlags, NOTIFYICONDATAW, uFlags);
SAME(_NOTIFYICONDATAW, uCallbackMessage, NOTIFYICONDATAW, uCallbackMessage);
SAME(_NOTIFYICONDATAW, hIcon, NOTIFYICONDATAW, hIcon);
SAME(_NOTIFYICONDATAW, szTip, NOTIFYICONDATAW, szTip);
SAME(_NOTIFYICONDATAW, dwState, NOTIFYICONDATAW, dwState);
SAME(_NOTIFYICONDATAW, dwStateMask, NOTIFYICONDATAW, dwStateMask);
SAME(_NOTIFYICONDATAW, szInfo, NOTIFYICONDATAW, szInfo);
SAME(_NOTIFYICONDATAW, uVersion, NOTIFYICONDATAW, uVersion);
SAME(_NOTIFYICONDATAW, szInfoTitle, NOTIFYICONDATAW, szInfoTitle);
SAME(_NOTIFYICONDATAW, dwInfoFlags, NOTIFYICONDATAW, dwInfoFlags);
SAME(_NOTIFYICONDATAW, guidItem, NOTIFYICONDATAW, guidItem);
SAME(_NOTIFYICONDATAW, hBalloonIcon, NOTIFYICONDATAW, hBalloonIcon);

/* What the shell hands out. */
struct OWN(IShellItem);
struct OWN(IShellItemVtbl) {
    HRESULT (WINAPI *QueryInterface)(struct OWN(IShellItem) *self, const struct OWN(_GUID) *id, void **made);
    DWORD (WINAPI *AddRef)(struct OWN(IShellItem) *self);
    DWORD (WINAPI *Release)(struct OWN(IShellItem) *self);
    void *others[2];
    HRESULT (WINAPI *GetDisplayName)(struct OWN(IShellItem) *self, int form, unsigned short **name);
};

struct OWN(IShellItem) {
    const struct OWN(IShellItemVtbl) *lpVtbl;
};

SAME(IShellItemVtbl, QueryInterface, IShellItemVtbl, QueryInterface);
SAME(IShellItemVtbl, AddRef, IShellItemVtbl, AddRef);
SAME(IShellItemVtbl, Release, IShellItemVtbl, Release);
SAME(IShellItemVtbl, GetDisplayName, IShellItemVtbl, GetDisplayName);

struct OWN(IApplicationDestinations);
struct OWN(IApplicationDestinationsVtbl) {
    HRESULT (WINAPI *QueryInterface)(struct OWN(IApplicationDestinations) *self, const struct OWN(_GUID) *id, void **made);
    DWORD (WINAPI *AddRef)(struct OWN(IApplicationDestinations) *self);
    DWORD (WINAPI *Release)(struct OWN(IApplicationDestinations) *self);
    void *others[2];
    HRESULT (WINAPI *RemoveAllDestinations)(struct OWN(IApplicationDestinations) *self);
};

struct OWN(IApplicationDestinations) {
    const struct OWN(IApplicationDestinationsVtbl) *lpVtbl;
};

SAME(IApplicationDestinationsVtbl, QueryInterface, IApplicationDestinationsVtbl, QueryInterface);
SAME(IApplicationDestinationsVtbl, AddRef, IApplicationDestinationsVtbl, AddRef);
SAME(IApplicationDestinationsVtbl, Release, IApplicationDestinationsVtbl, Release);
SAME(IApplicationDestinationsVtbl, RemoveAllDestinations, IApplicationDestinationsVtbl, RemoveAllDestinations);

struct OWN(IFileOperationProgressSink);
struct OWN(IFileOperationProgressSinkVtbl) {
    HRESULT (WINAPI *QueryInterface)(struct OWN(IFileOperationProgressSink) *self, const struct OWN(_GUID) *id, void **made);
    DWORD (WINAPI *AddRef)(struct OWN(IFileOperationProgressSink) *self);
    DWORD (WINAPI *Release)(struct OWN(IFileOperationProgressSink) *self);
    HRESULT (WINAPI *StartOperations)(struct OWN(IFileOperationProgressSink) *self);
    HRESULT (WINAPI *FinishOperations)(struct OWN(IFileOperationProgressSink) *self, HRESULT result);
    HRESULT (WINAPI *PreRenameItem)(struct OWN(IFileOperationProgressSink) *self, DWORD flags, struct OWN(IShellItem) *item, const unsigned short *name);
    HRESULT (WINAPI *PostRenameItem)(struct OWN(IFileOperationProgressSink) *self, DWORD flags, struct OWN(IShellItem) *item, const unsigned short *name, HRESULT result, struct OWN(IShellItem) *made);
    HRESULT (WINAPI *PreMoveItem)(struct OWN(IFileOperationProgressSink) *self, DWORD flags, struct OWN(IShellItem) *item, struct OWN(IShellItem) *folder, const unsigned short *name);
    HRESULT (WINAPI *PostMoveItem)(struct OWN(IFileOperationProgressSink) *self, DWORD flags, struct OWN(IShellItem) *item, struct OWN(IShellItem) *folder, const unsigned short *name, HRESULT result, struct OWN(IShellItem) *made);
    HRESULT (WINAPI *PreCopyItem)(struct OWN(IFileOperationProgressSink) *self, DWORD flags, struct OWN(IShellItem) *item, struct OWN(IShellItem) *folder, const unsigned short *name);
    HRESULT (WINAPI *PostCopyItem)(struct OWN(IFileOperationProgressSink) *self, DWORD flags, struct OWN(IShellItem) *item, struct OWN(IShellItem) *folder, const unsigned short *name, HRESULT result, struct OWN(IShellItem) *made);
    HRESULT (WINAPI *PreDeleteItem)(struct OWN(IFileOperationProgressSink) *self, DWORD flags, struct OWN(IShellItem) *item);
    HRESULT (WINAPI *PostDeleteItem)(struct OWN(IFileOperationProgressSink) *self, DWORD flags, struct OWN(IShellItem) *item, HRESULT result, struct OWN(IShellItem) *made);
    HRESULT (WINAPI *PreNewItem)(struct OWN(IFileOperationProgressSink) *self, DWORD flags, struct OWN(IShellItem) *folder, const unsigned short *name);
    HRESULT (WINAPI *PostNewItem)(struct OWN(IFileOperationProgressSink) *self, DWORD flags, struct OWN(IShellItem) *folder, const unsigned short *name, const unsigned short *template, DWORD attributes, HRESULT result, struct OWN(IShellItem) *made);
    HRESULT (WINAPI *UpdateProgress)(struct OWN(IFileOperationProgressSink) *self, UINT total, UINT done);
    HRESULT (WINAPI *ResetTimer)(struct OWN(IFileOperationProgressSink) *self);
    HRESULT (WINAPI *PauseTimer)(struct OWN(IFileOperationProgressSink) *self);
    HRESULT (WINAPI *ResumeTimer)(struct OWN(IFileOperationProgressSink) *self);
};

struct OWN(IFileOperationProgressSink) {
    const struct OWN(IFileOperationProgressSinkVtbl) *lpVtbl;
};

SAME(IFileOperationProgressSinkVtbl, QueryInterface, IFileOperationProgressSinkVtbl, QueryInterface);
SAME(IFileOperationProgressSinkVtbl, AddRef, IFileOperationProgressSinkVtbl, AddRef);
SAME(IFileOperationProgressSinkVtbl, Release, IFileOperationProgressSinkVtbl, Release);
SAME(IFileOperationProgressSinkVtbl, StartOperations, IFileOperationProgressSinkVtbl, StartOperations);
SAME(IFileOperationProgressSinkVtbl, FinishOperations, IFileOperationProgressSinkVtbl, FinishOperations);
SAME(IFileOperationProgressSinkVtbl, PreRenameItem, IFileOperationProgressSinkVtbl, PreRenameItem);
SAME(IFileOperationProgressSinkVtbl, PostRenameItem, IFileOperationProgressSinkVtbl, PostRenameItem);
SAME(IFileOperationProgressSinkVtbl, PreMoveItem, IFileOperationProgressSinkVtbl, PreMoveItem);
SAME(IFileOperationProgressSinkVtbl, PostMoveItem, IFileOperationProgressSinkVtbl, PostMoveItem);
SAME(IFileOperationProgressSinkVtbl, PreCopyItem, IFileOperationProgressSinkVtbl, PreCopyItem);
SAME(IFileOperationProgressSinkVtbl, PostCopyItem, IFileOperationProgressSinkVtbl, PostCopyItem);
SAME(IFileOperationProgressSinkVtbl, PreDeleteItem, IFileOperationProgressSinkVtbl, PreDeleteItem);
SAME(IFileOperationProgressSinkVtbl, PostDeleteItem, IFileOperationProgressSinkVtbl, PostDeleteItem);
SAME(IFileOperationProgressSinkVtbl, PreNewItem, IFileOperationProgressSinkVtbl, PreNewItem);
SAME(IFileOperationProgressSinkVtbl, PostNewItem, IFileOperationProgressSinkVtbl, PostNewItem);
SAME(IFileOperationProgressSinkVtbl, UpdateProgress, IFileOperationProgressSinkVtbl, UpdateProgress);
SAME(IFileOperationProgressSinkVtbl, ResetTimer, IFileOperationProgressSinkVtbl, ResetTimer);
SAME(IFileOperationProgressSinkVtbl, PauseTimer, IFileOperationProgressSinkVtbl, PauseTimer);
SAME(IFileOperationProgressSinkVtbl, ResumeTimer, IFileOperationProgressSinkVtbl, ResumeTimer);

SIZED(IFileOperationProgressSinkVtbl, IFileOperationProgressSinkVtbl);

struct OWN(IFileOperation);
struct OWN(IFileOperationVtbl) {
    HRESULT (WINAPI *QueryInterface)(struct OWN(IFileOperation) *self, const struct OWN(_GUID) *id, void **made);
    DWORD (WINAPI *AddRef)(struct OWN(IFileOperation) *self);
    DWORD (WINAPI *Release)(struct OWN(IFileOperation) *self);
    void *others[2];
    HRESULT (WINAPI *SetOperationFlags)(struct OWN(IFileOperation) *self, DWORD flags);
    void *others2[12];
    HRESULT (WINAPI *DeleteItem)(struct OWN(IFileOperation) *self, struct OWN(IShellItem) *item, struct OWN(IFileOperationProgressSink) *sink);
    void *others3[2];
    HRESULT (WINAPI *PerformOperations)(struct OWN(IFileOperation) *self);
};

struct OWN(IFileOperation) {
    const struct OWN(IFileOperationVtbl) *lpVtbl;
};

SAME(IFileOperationVtbl, QueryInterface, IFileOperationVtbl, QueryInterface);
SAME(IFileOperationVtbl, AddRef, IFileOperationVtbl, AddRef);
SAME(IFileOperationVtbl, Release, IFileOperationVtbl, Release);
SAME(IFileOperationVtbl, SetOperationFlags, IFileOperationVtbl, SetOperationFlags);
SAME(IFileOperationVtbl, DeleteItem, IFileOperationVtbl, DeleteItem);
SAME(IFileOperationVtbl, PerformOperations, IFileOperationVtbl, PerformOperations);

/* Windows. */
ATOM WINAPI RegisterClassExW(const WNDCLASSEXW *kind);
HWND WINAPI CreateWindowExW(DWORD extendedStyle, LPCWSTR className, LPCWSTR title, DWORD style, int x, int y, int width, int height, HWND parent, HMENU menu, HINSTANCE instance, LPVOID argument);
LRESULT WINAPI DefWindowProcW(HWND window, UINT message, WPARAM wide, LPARAM detail);
BOOL WINAPI DestroyWindow(HWND window);
BOOL WINAPI ShowWindow(HWND window, int command);
BOOL WINAPI BringWindowToTop(HWND window);
BOOL WINAPI SetForegroundWindow(HWND window);
HWND WINAPI GetFocus(void);
BOOL WINAPI IsIconic(HWND window);
BOOL WINAPI IsZoomed(HWND window);
BOOL WINAPI IsWindowVisible(HWND window);
BOOL WINAPI FlashWindowEx(FLASHWINFO *flash);
BOOL WINAPI GetClientRect(HWND window, RECT *area);
BOOL WINAPI GetWindowPlacement(HWND window, WINDOWPLACEMENT *placement);
BOOL WINAPI SetWindowPlacement(HWND window, const WINDOWPLACEMENT *placement);
BOOL WINAPI SetWindowPos(HWND window, HWND after, int x, int y, int width, int height, UINT flags);
BOOL WINAPI SetWindowTextW(HWND window, LPCWSTR title);
BOOL WINAPI SetLayeredWindowAttributes(HWND window, COLORREF key, BYTE alpha, DWORD flags);
BOOL WINAPI UpdateLayeredWindow(HWND window, HDC screen, POINT *place, SIZE *size, HDC device, POINT *from, COLORREF key, BLENDFUNCTION *blend, DWORD flags);
BOOL WINAPI SetWindowDisplayAffinity(HWND window, DWORD affinity);
HWND WINAPI WindowFromPoint(POINT place);
HRESULT WINAPI DwmGetWindowAttribute(HWND window, DWORD attribute, LPVOID value, DWORD bytes);
HRESULT WINAPI DwmSetWindowAttribute(HWND window, DWORD attribute, LPCVOID value, DWORD bytes);
BOOL WINAPI InvalidateRect(HWND window, const RECT *area, BOOL isErased);
HDC WINAPI BeginPaint(HWND window, PAINTSTRUCT *paint);
BOOL WINAPI EndPaint(HWND window, const PAINTSTRUCT *paint);
HDC WINAPI GetDC(HWND window);
int WINAPI ReleaseDC(HWND window, HDC device);
int WINAPI FillRect(HDC device, const RECT *area, HBRUSH brush);

/* Their messages. */
BOOL WINAPI PeekMessageW(MSG *message, HWND window, UINT first, UINT last, UINT remove);
BOOL WINAPI TranslateMessage(const MSG *message);
LRESULT WINAPI DispatchMessageW(const MSG *message);
LRESULT WINAPI SendMessageW(HWND window, UINT message, WPARAM wide, LPARAM detail);
BOOL WINAPI PostMessageW(HWND window, UINT message, WPARAM wide, LPARAM detail);
UINT WINAPI RegisterWindowMessageW(LPCWSTR name);
LONG WINAPI GetMessageTime(void);
LPARAM WINAPI GetMessageExtraInfo(void);
DWORD WINAPI MsgWaitForMultipleObjectsEx(DWORD count, const HANDLE *handles, DWORD milliseconds, DWORD mask, DWORD flags);
UINT_PTR WINAPI SetTimer(HWND window, UINT_PTR timer, UINT milliseconds, TIMERPROC called);
BOOL WINAPI KillTimer(HWND window, UINT_PTR timer);

/* Displays. */
BOOL WINAPI EnumDisplayMonitors(HDC device, const RECT *area, MONITORENUMPROC each, LPARAM detail);
BOOL WINAPI GetMonitorInfoW(HMONITOR monitor, MONITORINFO *info);
HMONITOR WINAPI MonitorFromRect(const RECT *area, DWORD flags);
HMONITOR WINAPI MonitorFromWindow(HWND window, DWORD flags);
BOOL WINAPI EnumDisplaySettingsExW(LPCWSTR device, DWORD index, DEVMODEW *mode, DWORD flags);
LONG WINAPI ChangeDisplaySettingsExW(LPCWSTR device, DEVMODEW *mode, HWND window, DWORD flags, LPVOID detail);
LONG WINAPI GetDisplayConfigBufferSizes(UINT32 flags, UINT32 *paths, UINT32 *modes);
LONG WINAPI QueryDisplayConfig(UINT32 flags, UINT32 *pathCount, DISPLAYCONFIG_PATH_INFO *paths, UINT32 *modeCount, DISPLAYCONFIG_MODE_INFO *modes, DISPLAYCONFIG_TOPOLOGY_ID *topology);
LONG WINAPI DisplayConfigGetDeviceInfo(DISPLAYCONFIG_DEVICE_INFO_HEADER *packet);

/* The keyboard and the mouse. */
SHORT WINAPI GetKeyState(int key);
BOOL WINAPI SetKeyboardState(BYTE *keys);
HKL WINAPI GetKeyboardLayout(DWORD thread);
UINT WINAPI MapVirtualKeyW(UINT code, UINT kind);
int WINAPI ToUnicodeEx(UINT key, UINT scan, const BYTE *keys, LPWSTR text, int room, UINT flags, HKL layout);
BOOL WINAPI GetCursorPos(POINT *place);
BOOL WINAPI SetCursorPos(int x, int y);
BOOL WINAPI ClipCursor(const RECT *area);
BOOL WINAPI ClientToScreen(HWND window, POINT *place);
BOOL WINAPI ScreenToClient(HWND window, POINT *place);
HWND WINAPI SetCapture(HWND window);
BOOL WINAPI ReleaseCapture(void);
BOOL WINAPI TrackMouseEvent(TRACKMOUSEEVENT *track);
UINT WINAPI GetDoubleClickTime(void);
BOOL WINAPI RegisterRawInputDevices(const RAWINPUTDEVICE *devices, UINT count, UINT bytes);
UINT WINAPI GetRawInputData(HRAWINPUT input, UINT command, LPVOID data, UINT *bytes, UINT headerBytes);
HCURSOR WINAPI GetCursor(void);
HCURSOR WINAPI SetCursor(HCURSOR cursor);
HCURSOR WINAPI LoadCursorW(HINSTANCE instance, LPCWSTR name);
HICON WINAPI LoadIconW(HINSTANCE instance, LPCWSTR name);
HICON WINAPI CreateIconIndirect(ICONINFO *icon);
BOOL WINAPI DestroyIcon(HICON icon);
UINT WINAPI ExtractIconExW(LPCWSTR file, int index, HICON *large, HICON *small_, UINT count);

/* The system. */
DWORD WINAPI GetSysColor(int index);
BOOL WINAPI SystemParametersInfoW(UINT action, UINT number, LPVOID value, UINT flags);
LSTATUS WINAPI RegDeleteTreeW(HKEY key, LPCWSTR path);
LSTATUS WINAPI RegSetKeyValueW(HKEY key, LPCWSTR path, LPCWSTR name, DWORD kind, LPCVOID data, DWORD bytes);
LSTATUS WINAPI RegGetValueW(HKEY key, LPCWSTR path, LPCWSTR name, DWORD flags, DWORD *kind, LPVOID data, DWORD *bytes);
BOOL WINAPI GetSystemPowerStatus(SYSTEM_POWER_STATUS *status);
EXECUTION_STATE WINAPI SetThreadExecutionState(EXECUTION_STATE state);
DWORD WINAPI FormatMessageW(DWORD flags, LPCVOID source, DWORD message, DWORD language, LPWSTR text, DWORD room, va_list *arguments);
HANDLE WINAPI CreateActCtxW(const ACTCTXW *context);
BOOL WINAPI ActivateActCtx(HANDLE context, ULONG_PTR *cookie);
BOOL WINAPI DeactivateActCtx(DWORD flags, ULONG_PTR cookie);

/* COM and the shell. */
HRESULT WINAPI CoInitializeEx(LPVOID reserved, DWORD kind);
void WINAPI CoUninitialize(void);
HRESULT WINAPI CoCreateInstance(REFCLSID kind, LPUNKNOWN outer, DWORD context, REFIID interface_, LPVOID *made);
void WINAPI CoTaskMemFree(LPVOID memory);
HINSTANCE WINAPI ShellExecuteW(HWND window, LPCWSTR verb, LPCWSTR file, LPCWSTR arguments, LPCWSTR folder, INT command);
BOOL WINAPI Shell_NotifyIconW(DWORD message, NOTIFYICONDATAW *icon);
void WINAPI SHAddToRecentDocs(UINT kind, LPCVOID item);
HRESULT WINAPI SHCreateItemFromParsingName(PCWSTR path, IBindCtx *context, REFIID interface_, void **made);
HRESULT WINAPI SHParseDisplayName(PCWSTR name, IBindCtx *context, PIDLIST_ABSOLUTE *list, SFGAOF asked, SFGAOF *answered);
HRESULT WINAPI SHOpenFolderAndSelectItems(PCIDLIST_ABSOLUTE folder, UINT count, PCUITEMID_CHILD_ARRAY items, DWORD flags);
PUITEMID_CHILD WINAPI ILFindLastID(PCUIDLIST_RELATIVE list);
void WINAPI ILFree(PIDLIST_RELATIVE list);
