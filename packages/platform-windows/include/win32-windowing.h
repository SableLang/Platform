/* What the windows, the displays, text input, drags, the pickers and OpenGL
   call of Win32 that win32.h has not: GDI, the styles, the metrics, pointers,
   the input methods and OLE. Only src/generate-win32-windowing.sh reads this;
   no C is compiled into the package.

   It stands in for the Windows SDK, as win32-clipboard.h does: with
   PLATFORM_WINDOWS_SDK defined, the SDK's headers are included and clang checks
   each function, constant, struct and method here against them
   (generate-win32-windowing.sh check; CI's Windows job runs it). Windows' types
   are macros here, so that nothing is declared that Win32Binding.sb has too, and
   the structs' names are this package's own. A handle is a void *. An
   interface's methods that nothing here calls are counted and not named. */
#pragma once

#include <stddef.h>
#include <stdint.h>

#ifdef PLATFORM_WINDOWS_SDK
#define CINTERFACE
#define COBJMACROS
#define _WIN32_WINNT 0x0A00
#define NTDDI_VERSION 0x0A000006
#include <windows.h>
#include <windowsx.h>
#include <commctrl.h>
#include <dxgi1_6.h>
#include <imm.h>
#include <ole2.h>
#include <shellscalingapi.h>
#include <shlobj.h>
#include <shobjidl.h>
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
#define HRESULT long
#define UINT unsigned int
#define UINT32 unsigned int
#define DWORD unsigned long
#define LONG_PTR long long
#define SIZE_T size_t
#define HWND void *
#define HMODULE void *
#define HDC void *
#define HGLRC void *
#define HIMC void *
#define HMONITOR void *
#define HBITMAP void *
#define HBRUSH void *
#define HGDIOBJ void *
#define HGLOBAL void *
#define HANDLE void *
#define DPI_AWARENESS_CONTEXT void *
#define LPVOID void *
#define LPDROPTARGET void *
#define IDataObject void
#define IDropSource void
#define PCIDLIST_ABSOLUTE const void *
#define PCUITEMID_CHILD_ARRAY const void *
#define LPCWSTR const unsigned short *
#define LPWSTR unsigned short *
#define LPCSTR const char *
#define LPRECT void *
#define BITMAPINFO void
#define PIXELFORMATDESCRIPTOR WinPixelFormat
#define POINTER_INPUT_TYPE unsigned int
#define POINTER_TOUCH_INFO WinTouch
#define CANDIDATEFORM WinCandidates
#define COMPOSITIONFORM WinComposition
#define STGMEDIUM WinMedium
#define MONITOR_DPI_TYPE int
#define TASKDIALOGCONFIG WinTaskDialog
#define REFIID const void *
#define PROC void *
#endif

/* Displays. */
typedef struct WinMode {
    unsigned short name[32];
    unsigned short specVersion;
    unsigned short driverVersion;
    unsigned short size;
    unsigned short driverExtra;
    unsigned int fields;
    int x;
    int y;
    unsigned int orientation;
    unsigned int fixedOutput;
    unsigned short printing[5];
    unsigned short form[32];
    unsigned short logPixels;
    unsigned int bits;
    unsigned int width;
    unsigned int height;
    unsigned int flags;
    unsigned int frequency;
    unsigned int rest[8];
} WinMode;

SIZED(WinMode, DEVMODEW);
SAME(WinMode, size, DEVMODEW, dmSize);
SAME(WinMode, fields, DEVMODEW, dmFields);
SAME(WinMode, x, DEVMODEW, dmPosition);
SAME(WinMode, bits, DEVMODEW, dmBitsPerPel);
SAME(WinMode, width, DEVMODEW, dmPelsWidth);
SAME(WinMode, frequency, DEVMODEW, dmDisplayFrequency);

/* A display's path, its source and its target one after the other. */
typedef struct WinPath {
    unsigned int sourceLow;
    int sourceHigh;
    unsigned int source;
    unsigned int sourceMode;
    unsigned int sourceStatus;
    unsigned int targetLow;
    int targetHigh;
    unsigned int target;
    unsigned int targetMode;
    unsigned int technology;
    unsigned int rotation;
    unsigned int scaling;
    unsigned int rate;
    unsigned int rateOver;
    unsigned int scanLines;
    int isAvailable;
    unsigned int targetStatus;
    unsigned int flags;
} WinPath;

SIZED(WinPath, DISPLAYCONFIG_PATH_INFO);
SAME(WinPath, source, DISPLAYCONFIG_PATH_INFO, sourceInfo.id);
SAME(WinPath, targetLow, DISPLAYCONFIG_PATH_INFO, targetInfo.adapterId);
SAME(WinPath, target, DISPLAYCONFIG_PATH_INFO, targetInfo.id);
SAME(WinPath, rate, DISPLAYCONFIG_PATH_INFO, targetInfo.refreshRate);
SAME(WinPath, flags, DISPLAYCONFIG_PATH_INFO, flags);

typedef struct WinPathMode {
    unsigned long long storage[8];
} WinPathMode;

SIZED(WinPathMode, DISPLAYCONFIG_MODE_INFO);

/* What each question of DisplayConfigGetDeviceInfo begins with, and the
   answers. */
typedef struct WinSourceName {
    unsigned int type;
    unsigned int size;
    unsigned int low;
    int high;
    unsigned int id;
    unsigned short name[32];
} WinSourceName;

SIZED(WinSourceName, DISPLAYCONFIG_SOURCE_DEVICE_NAME);
SAME(WinSourceName, name, DISPLAYCONFIG_SOURCE_DEVICE_NAME, viewGdiDeviceName);

typedef struct WinTargetName {
    unsigned int type;
    unsigned int size;
    unsigned int low;
    int high;
    unsigned int id;
    unsigned int flags;
    unsigned int technology;
    unsigned short maker;
    unsigned short product;
    unsigned int connector;
    unsigned short name[64];
    unsigned short path[128];
} WinTargetName;

SIZED(WinTargetName, DISPLAYCONFIG_TARGET_DEVICE_NAME);
SAME(WinTargetName, name, DISPLAYCONFIG_TARGET_DEVICE_NAME, monitorFriendlyDeviceName);
SAME(WinTargetName, path, DISPLAYCONFIG_TARGET_DEVICE_NAME, monitorDevicePath);

typedef struct WinWhiteLevel {
    unsigned int type;
    unsigned int size;
    unsigned int low;
    int high;
    unsigned int id;
    unsigned int level;
} WinWhiteLevel;

SIZED(WinWhiteLevel, DISPLAYCONFIG_SDR_WHITE_LEVEL);
SAME(WinWhiteLevel, level, DISPLAYCONFIG_SDR_WHITE_LEVEL, SDRWhiteLevel);

CONSTANT(DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME, unsigned int, 1);
CONSTANT(DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME, unsigned int, 2);
CONSTANT(DISPLAYCONFIG_DEVICE_INFO_GET_SDR_WHITE_LEVEL, unsigned int, 11);
CONSTANT(DM_PELSWIDTH, unsigned int, 0x80000);
CONSTANT(DM_PELSHEIGHT, unsigned int, 0x100000);
CONSTANT(DM_DISPLAYFREQUENCY, unsigned int, 0x400000);
CONSTANT(DM_BITSPERPEL, unsigned int, 0x40000);

HRESULT WINAPI GetDpiForMonitor(HMONITOR monitor, MONITOR_DPI_TYPE type, UINT *x, UINT *y);

/* DXGI's outputs, for how bright a display goes. */
typedef struct WinOutputDescription {
    unsigned short name[32];
    int left;
    int top;
    int right;
    int bottom;
    int isAttached;
    unsigned int rotation;
    void *monitor;
    unsigned int bitsPerColor;
    unsigned int colorSpace;
    float primaries[8];
    float minLuminance;
    float maxLuminance;
    float maxFullFrameLuminance;
} WinOutputDescription;

SIZED(WinOutputDescription, DXGI_OUTPUT_DESC1);
SAME(WinOutputDescription, monitor, DXGI_OUTPUT_DESC1, Monitor);
SAME(WinOutputDescription, colorSpace, DXGI_OUTPUT_DESC1, ColorSpace);
SAME(WinOutputDescription, maxLuminance, DXGI_OUTPUT_DESC1, MaxLuminance);
CONSTANT(DXGI_COLOR_SPACE_RGB_FULL_G2084_NONE_P2020, unsigned int, 12);

typedef struct WinOutput WinOutput;
typedef struct WinOutputCalls {
    int (WINAPI *QueryInterface)(WinOutput *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(WinOutput *self);
    unsigned int (WINAPI *Release)(WinOutput *self);
    void *others[24];
    int (WINAPI *GetDesc1)(WinOutput *self, WinOutputDescription *description);
} WinOutputCalls;

struct WinOutput {
    const WinOutputCalls *calls;
};

SAME(WinOutputCalls, GetDesc1, IDXGIOutput6Vtbl, GetDesc1);

typedef struct WinAdapter WinAdapter;
typedef struct WinAdapterCalls {
    int (WINAPI *QueryInterface)(WinAdapter *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(WinAdapter *self);
    unsigned int (WINAPI *Release)(WinAdapter *self);
    void *others[4];
    int (WINAPI *EnumOutputs)(WinAdapter *self, unsigned int index, WinOutput **output);
} WinAdapterCalls;

struct WinAdapter {
    const WinAdapterCalls *calls;
};

SAME(WinAdapterCalls, EnumOutputs, IDXGIAdapter1Vtbl, EnumOutputs);

typedef struct WinFactory WinFactory;
typedef struct WinFactoryCalls {
    int (WINAPI *QueryInterface)(WinFactory *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(WinFactory *self);
    unsigned int (WINAPI *Release)(WinFactory *self);
    void *others[9];
    int (WINAPI *EnumAdapters1)(WinFactory *self, unsigned int index, WinAdapter **adapter);
} WinFactoryCalls;

struct WinFactory {
    const WinFactoryCalls *calls;
};

SAME(WinFactoryCalls, EnumAdapters1, IDXGIFactory1Vtbl, EnumAdapters1);

HRESULT WINAPI CreateDXGIFactory1(REFIID id, void **factory);

/* Windows. */
DPI_AWARENESS_CONTEXT WINAPI SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT context);
BOOL WINAPI IsValidDpiAwarenessContext(DPI_AWARENESS_CONTEXT context);
UINT WINAPI GetDpiForWindow(HWND window);
BOOL WINAPI AdjustWindowRectExForDpi(LPRECT rectangle, DWORD style, BOOL hasMenu, DWORD more, UINT dpi);
HMODULE WINAPI GetModuleHandleW(LPCWSTR name);
DWORD WINAPI GetTickCount(void);
DWORD WINAPI GetLastError(void);
DWORD WINAPI GetCurrentThreadId(void);
DWORD WINAPI GetCurrentProcessId(void);
HANDLE WINAPI OpenThread(DWORD access, BOOL isInherited, DWORD thread);
DWORD WINAPI GetProcessIdOfThread(HANDLE thread);
BOOL WINAPI CloseHandle(HANDLE object);
CONSTANT(THREAD_QUERY_LIMITED_INFORMATION, unsigned int, 0x0800);
int WINAPI GetSystemMetrics(int index);
LONG_PTR WINAPI GetWindowLongPtrW(HWND window, int index);
LONG_PTR WINAPI SetWindowLongPtrW(HWND window, int index, LONG_PTR value);

CONSTANT(GWL_STYLE, int, -16);
CONSTANT(GWL_EXSTYLE, int, -20);
CONSTANT(GWLP_USERDATA, int, -21);
CONSTANT(WS_POPUP, unsigned int, 0x80000000u);
CONSTANT(WS_MINIMIZE, unsigned int, 0x20000000u);
CONSTANT(WS_VISIBLE, unsigned int, 0x10000000u);
CONSTANT(WS_CLIPSIBLINGS, unsigned int, 0x04000000u);
CONSTANT(WS_CLIPCHILDREN, unsigned int, 0x02000000u);
CONSTANT(WS_MAXIMIZE, unsigned int, 0x01000000u);
CONSTANT(WS_CAPTION, unsigned int, 0x00C00000u);
CONSTANT(WS_SYSMENU, unsigned int, 0x00080000u);
CONSTANT(WS_THICKFRAME, unsigned int, 0x00040000u);
CONSTANT(WS_MINIMIZEBOX, unsigned int, 0x00020000u);
CONSTANT(WS_MAXIMIZEBOX, unsigned int, 0x00010000u);
CONSTANT(WS_EX_TOPMOST, unsigned int, 0x00000008u);
CONSTANT(WS_EX_TRANSPARENT, unsigned int, 0x00000020u);
CONSTANT(WS_EX_TOOLWINDOW, unsigned int, 0x00000080u);
CONSTANT(WS_EX_NOACTIVATE, unsigned int, 0x08000000u);
CONSTANT(WS_EX_LAYERED, unsigned int, 0x00080000u);
CONSTANT(CS_OWNDC, unsigned int, 0x20);
CONSTANT(SW_HIDE, int, 0);
CONSTANT(SW_SHOWNORMAL, int, 1);
CONSTANT(SW_SHOWMAXIMIZED, int, 3);
CONSTANT(SW_SHOW, int, 5);
CONSTANT(SW_MINIMIZE, int, 6);
CONSTANT(SW_SHOWMINNOACTIVE, int, 7);
CONSTANT(SW_SHOWNA, int, 8);
CONSTANT(SW_RESTORE, int, 9);
CONSTANT(SC_MINIMIZE, int, 0xF020);
CONSTANT(SC_KEYMENU, int, 0xF100);
CONSTANT(SC_RESTORE, int, 0xF120);
CONSTANT(SC_SCREENSAVE, int, 0xF140);
CONSTANT(SC_MONITORPOWER, int, 0xF170);
CONSTANT(SM_CXSCREEN, int, 0);
CONSTANT(SM_CYSCREEN, int, 1);
CONSTANT(SM_CXDOUBLECLK, int, 36);
CONSTANT(SM_CYDOUBLECLK, int, 37);
CONSTANT(SM_CXVIRTUALSCREEN, int, 78);
CONSTANT(SM_CYVIRTUALSCREEN, int, 79);
CONSTANT(WM_POINTERUPDATE, int, 0x0245);
CONSTANT(WM_POINTERDOWN, int, 0x0246);
CONSTANT(WM_POINTERUP, int, 0x0247);
CONSTANT(WM_POINTERCAPTURECHANGED, int, 0x024C);

/* The keys Windows numbers that are asked for. */
CONSTANT(VK_SHIFT, int, 0x10);
CONSTANT(VK_CONTROL, int, 0x11);
CONSTANT(VK_MENU, int, 0x12);
CONSTANT(VK_CAPITAL, int, 0x14);
CONSTANT(VK_LWIN, int, 0x5B);
CONSTANT(VK_RWIN, int, 0x5C);
CONSTANT(VK_NUMLOCK, int, 0x90);
CONSTANT(VK_LSHIFT, int, 0xA0);
CONSTANT(VK_RSHIFT, int, 0xA1);
CONSTANT(VK_LCONTROL, int, 0xA2);
CONSTANT(VK_RCONTROL, int, 0xA3);
CONSTANT(VK_LMENU, int, 0xA4);
CONSTANT(VK_RMENU, int, 0xA5);
CONSTANT(VK_PROCESSKEY, int, 0xE5);
CONSTANT(VK_PACKET, int, 0xE7);
CONSTANT(VK_F4, int, 0x73);

/* Touch. */
typedef struct WinPointer {
    unsigned int type;
    unsigned int id;
    unsigned int frame;
    unsigned int flags;
    void *device;
    void *window;
    int x;
    int y;
    int otherPlaces[6];
    unsigned int time;
    unsigned int historyCount;
    int input;
    unsigned int keys;
    unsigned long long counter;
    int change;
} WinPointer;

SIZED(WinPointer, POINTER_INFO);
SAME(WinPointer, flags, POINTER_INFO, pointerFlags);
SAME(WinPointer, x, POINTER_INFO, ptPixelLocation);
SAME(WinPointer, time, POINTER_INFO, dwTime);

typedef struct WinTouch {
    WinPointer pointer;
    unsigned int flags;
    unsigned int mask;
    int contact[4];
    int rawContact[4];
    unsigned int orientation;
    unsigned int pressure;
} WinTouch;

SIZED(WinTouch, POINTER_TOUCH_INFO);
SAME(WinTouch, mask, POINTER_TOUCH_INFO, touchMask);
SAME(WinTouch, pressure, POINTER_TOUCH_INFO, pressure);

BOOL WINAPI GetPointerType(UINT32 pointer, POINTER_INPUT_TYPE *type);
BOOL WINAPI GetPointerTouchInfo(UINT32 pointer, POINTER_TOUCH_INFO *info);

CONSTANT(PT_TOUCH, unsigned int, 2);
CONSTANT(POINTER_FLAG_CANCELED, unsigned int, 0x8000);
CONSTANT(TOUCH_MASK_PRESSURE, unsigned int, 4);

/* Pixels. */
typedef struct WinBitmap {
    unsigned int size;
    int width;
    int height;
    unsigned short planes;
    unsigned short bits;
    unsigned int compression;
    unsigned int imageSize;
    int pixelsPerMeterX;
    int pixelsPerMeterY;
    unsigned int colorsUsed;
    unsigned int colorsImportant;
    unsigned int red;
    unsigned int green;
    unsigned int blue;
} WinBitmap;

SAME(WinBitmap, red, BITMAPINFO, bmiColors);
SAME(WinBitmap, bits, BITMAPINFOHEADER, biBitCount);
SAME(WinBitmap, compression, BITMAPINFOHEADER, biCompression);
CONSTANT(BI_RGB, unsigned int, 0);
CONSTANT(BI_BITFIELDS, unsigned int, 3);

int WINAPI SetDIBitsToDevice(HDC device, int x, int y, DWORD width, DWORD height, int fromX, int fromY, UINT first, UINT lines, const void *bits, const BITMAPINFO *info, UINT colors);
HBITMAP WINAPI CreateDIBSection(HDC device, const BITMAPINFO *info, UINT usage, void **bits, HANDLE section, DWORD offset);
HBITMAP WINAPI CreateBitmap(int width, int height, UINT planes, UINT bits, const void *pixels);
BOOL WINAPI DeleteObject(HGDIOBJ object);
HDC WINAPI CreateCompatibleDC(HDC device);
BOOL WINAPI DeleteDC(HDC device);
HGDIOBJ WINAPI SelectObject(HDC device, HGDIOBJ object);
HGDIOBJ WINAPI GetStockObject(int index);
CONSTANT(BLACK_BRUSH, int, 4);

/* OpenGL. */
typedef struct WinPixelFormat {
    unsigned short size;
    unsigned short version;
    unsigned int flags;
    unsigned char type;
    unsigned char colorBits;
    unsigned char channels[6];
    unsigned char alphaBits;
    unsigned char alphaShift;
    unsigned char accumulation[5];
    unsigned char depthBits;
    unsigned char stencilBits;
    unsigned char auxiliary;
    unsigned char layer;
    unsigned char reserved;
    unsigned int masks[3];
} WinPixelFormat;

SIZED(WinPixelFormat, PIXELFORMATDESCRIPTOR);
SAME(WinPixelFormat, colorBits, PIXELFORMATDESCRIPTOR, cColorBits);
SAME(WinPixelFormat, alphaBits, PIXELFORMATDESCRIPTOR, cAlphaBits);
SAME(WinPixelFormat, depthBits, PIXELFORMATDESCRIPTOR, cDepthBits);

CONSTANT(PFD_DOUBLEBUFFER, unsigned int, 1);
CONSTANT(PFD_DRAW_TO_WINDOW, unsigned int, 4);
CONSTANT(PFD_SUPPORT_OPENGL, unsigned int, 0x20);

int WINAPI ChoosePixelFormat(HDC device, const PIXELFORMATDESCRIPTOR *wanted);
int WINAPI GetPixelFormat(HDC device);
BOOL WINAPI SetPixelFormat(HDC device, int format, const PIXELFORMATDESCRIPTOR *wanted);
BOOL WINAPI SwapBuffers(HDC device);
HGLRC WINAPI wglCreateContext(HDC device);
BOOL WINAPI wglDeleteContext(HGLRC context);
HGLRC WINAPI wglGetCurrentContext(void);
HDC WINAPI wglGetCurrentDC(void);
BOOL WINAPI wglMakeCurrent(HDC device, HGLRC context);
#ifndef PLATFORM_WINDOWS_SDK
PROC WINAPI wglGetProcAddress(LPCSTR name);
#endif

/* The input methods. */
typedef struct WinComposition {
    unsigned int style;
    int x;
    int y;
    int area[4];
} WinComposition;

SIZED(WinComposition, COMPOSITIONFORM);
SAME(WinComposition, x, COMPOSITIONFORM, ptCurrentPos);

typedef struct WinCandidates {
    unsigned int index;
    unsigned int style;
    int x;
    int y;
    int area[4];
} WinCandidates;

SIZED(WinCandidates, CANDIDATEFORM);
SAME(WinCandidates, x, CANDIDATEFORM, ptCurrentPos);
SAME(WinCandidates, area, CANDIDATEFORM, rcArea);

HIMC WINAPI ImmGetContext(HWND window);
BOOL WINAPI ImmReleaseContext(HWND window, HIMC context);
BOOL WINAPI ImmAssociateContextEx(HWND window, HIMC context, DWORD flags);
long WINAPI ImmGetCompositionStringW(HIMC context, DWORD what, LPVOID text, DWORD bytes);
BOOL WINAPI ImmNotifyIME(HIMC context, DWORD action, DWORD index, DWORD value);
BOOL WINAPI ImmSetCandidateWindow(HIMC context, CANDIDATEFORM *form);
BOOL WINAPI ImmSetCompositionWindow(HIMC context, COMPOSITIONFORM *form);

CONSTANT(IACE_DEFAULT, unsigned int, 0x10);
CONSTANT(GCS_COMPSTR, unsigned int, 8);
CONSTANT(GCS_COMPATTR, unsigned int, 0x10);
CONSTANT(GCS_CURSORPOS, unsigned int, 0x80);
CONSTANT(GCS_RESULTSTR, unsigned int, 0x800);
CONSTANT(ATTR_TARGET_CONVERTED, unsigned int, 1);
CONSTANT(ATTR_TARGET_NOTCONVERTED, unsigned int, 3);
CONSTANT(NI_COMPOSITIONSTR, unsigned int, 0x15);
CONSTANT(CPS_CANCEL, unsigned int, 4);
CONSTANT(CFS_POINT, unsigned int, 2);
CONSTANT(CFS_EXCLUDE, unsigned int, 0x80);
CONSTANT(ISC_SHOWUICOMPOSITIONWINDOW, unsigned int, 0x80000000u);

/* The clipboard, and what is dragged. */
BOOL WINAPI EmptyClipboard(void);
BOOL WINAPI AddClipboardFormatListener(HWND window);
BOOL WINAPI RemoveClipboardFormatListener(HWND window);
UINT WINAPI RegisterClipboardFormatW(LPCWSTR name);
SIZE_T WINAPI GlobalSize(HGLOBAL memory);
HRESULT WINAPI OleInitialize(LPVOID reserved);
void WINAPI OleUninitialize(void);
HRESULT WINAPI RegisterDragDrop(HWND window, LPDROPTARGET target);
HRESULT WINAPI RevokeDragDrop(HWND window);
HWND WINAPI GetClipboardOwner(void);

CONSTANT(CF_DIB, UINT, 8u);
CONSTANT(CF_UNICODETEXT, UINT, 13u);
CONSTANT(DROPEFFECT_NONE, unsigned int, 0);
CONSTANT(DROPEFFECT_COPY, unsigned int, 1);
CONSTANT(DROPEFFECT_MOVE, unsigned int, 2);
CONSTANT(DROPEFFECT_LINK, unsigned int, 4);
CONSTANT(DRAGDROP_S_DROP, int, 0x40100);
CONSTANT(TYMED_HGLOBAL, unsigned int, 1);
CONSTANT(DVASPECT_CONTENT, unsigned int, 1);

typedef struct WinMedium {
    unsigned int kind;
    void *memory;
    void *owner;
} WinMedium;

SIZED(WinMedium, STGMEDIUM);
SAME(WinMedium, memory, STGMEDIUM, hGlobal);

void WINAPI ReleaseStgMedium(STGMEDIUM *medium);

typedef struct WinFormat {
    unsigned short format;
    void *device;
    unsigned int aspect;
    int index;
    unsigned int medium;
} WinFormat;

SIZED(WinFormat, FORMATETC);
SAME(WinFormat, aspect, FORMATETC, dwAspect);
SAME(WinFormat, medium, FORMATETC, tymed);

typedef struct WinData WinData;
typedef struct WinDataCalls {
    int (WINAPI *QueryInterface)(WinData *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(WinData *self);
    unsigned int (WINAPI *Release)(WinData *self);
    int (WINAPI *GetData)(WinData *self, WinFormat *format, WinMedium *medium);
    void *GetDataHere;
    int (WINAPI *QueryGetData)(WinData *self, WinFormat *format);
    void *GetCanonicalFormatEtc;
    int (WINAPI *SetData)(WinData *self, WinFormat *format, WinMedium *medium, int isGiven);
} WinDataCalls;

struct WinData {
    const WinDataCalls *calls;
};

SAME(WinDataCalls, GetData, IDataObjectVtbl, GetData);
SAME(WinDataCalls, QueryGetData, IDataObjectVtbl, QueryGetData);
SAME(WinDataCalls, SetData, IDataObjectVtbl, SetData);

/* What is dragged out: the shell's own data object and drop source. */
HRESULT WINAPI SHCreateDataObject(PCIDLIST_ABSOLUTE folder, UINT count, PCUITEMID_CHILD_ARRAY items, IDataObject *inner, REFIID id, void **made);
HRESULT WINAPI SHDoDragDrop(HWND window, IDataObject *data, IDropSource *source, DWORD allowed, DWORD *effect);

typedef struct WinDragImage {
    int width;
    int height;
    int x;
    int y;
    void *bitmap;
    unsigned int colorKey;
} WinDragImage;

SIZED(WinDragImage, SHDRAGIMAGE);
SAME(WinDragImage, x, SHDRAGIMAGE, ptOffset);
SAME(WinDragImage, bitmap, SHDRAGIMAGE, hbmpDragImage);
SAME(WinDragImage, colorKey, SHDRAGIMAGE, crColorKey);

typedef struct WinDragHelper WinDragHelper;
typedef struct WinDragHelperCalls {
    void *others[2];
    unsigned int (WINAPI *Release)(WinDragHelper *self);
    int (WINAPI *InitializeFromBitmap)(WinDragHelper *self, WinDragImage *image, WinData *data);
} WinDragHelperCalls;

struct WinDragHelper {
    const WinDragHelperCalls *calls;
};

SAME(WinDragHelperCalls, InitializeFromBitmap, IDragSourceHelperVtbl, InitializeFromBitmap);

/* Where a drag is comes by value: a POINTL, whose two numbers are one of
   eight bytes to the machine. */
typedef struct WinDropTarget WinDropTarget;
typedef struct WinDropTargetCalls {
    int (WINAPI *QueryInterface)(WinDropTarget *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(WinDropTarget *self);
    unsigned int (WINAPI *Release)(WinDropTarget *self);
    int (WINAPI *DragEnter)(WinDropTarget *self, WinData *data, unsigned int keys, long long place, unsigned int *effect);
    int (WINAPI *DragOver)(WinDropTarget *self, unsigned int keys, long long place, unsigned int *effect);
    int (WINAPI *DragLeave)(WinDropTarget *self);
    int (WINAPI *Drop)(WinDropTarget *self, WinData *data, unsigned int keys, long long place, unsigned int *effect);
} WinDropTargetCalls;

struct WinDropTarget {
    const WinDropTargetCalls *calls;
};

SIZED(WinDropTargetCalls, IDropTargetVtbl);
SAME(WinDropTargetCalls, DragEnter, IDropTargetVtbl, DragEnter);
SAME(WinDropTargetCalls, DragOver, IDropTargetVtbl, DragOver);
SAME(WinDropTargetCalls, DragLeave, IDropTargetVtbl, DragLeave);
SAME(WinDropTargetCalls, Drop, IDropTargetVtbl, Drop);

/* The pickers. */
typedef struct WinFilter {
    const unsigned short *name;
    const unsigned short *pattern;
} WinFilter;

SIZED(WinFilter, COMDLG_FILTERSPEC);

typedef struct WinItems WinItems;
typedef struct WinItemsCalls {
    int (WINAPI *QueryInterface)(WinItems *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(WinItems *self);
    unsigned int (WINAPI *Release)(WinItems *self);
    void *others[4];
    int (WINAPI *GetCount)(WinItems *self, unsigned int *count);
    int (WINAPI *GetItemAt)(WinItems *self, unsigned int index, void **item);
} WinItemsCalls;

struct WinItems {
    const WinItemsCalls *calls;
};

SAME(WinItemsCalls, GetCount, IShellItemArrayVtbl, GetCount);
SAME(WinItemsCalls, GetItemAt, IShellItemArrayVtbl, GetItemAt);

/* IFileOpenDialog, and IFileSaveDialog as far as GetResult. */
typedef struct WinPicker WinPicker;
typedef struct WinPickerCalls {
    int (WINAPI *QueryInterface)(WinPicker *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(WinPicker *self);
    unsigned int (WINAPI *Release)(WinPicker *self);
    int (WINAPI *Show)(WinPicker *self, void *owner);
    int (WINAPI *SetFileTypes)(WinPicker *self, unsigned int count, const WinFilter *filters);
    void *beforeOptions[4];
    int (WINAPI *SetOptions)(WinPicker *self, unsigned int options);
    int (WINAPI *GetOptions)(WinPicker *self, unsigned int *options);
    void *SetDefaultFolder;
    int (WINAPI *SetFolder)(WinPicker *self, void *item);
    void *beforeName[2];
    int (WINAPI *SetFileName)(WinPicker *self, const unsigned short *name);
    void *GetFileName;
    int (WINAPI *SetTitle)(WinPicker *self, const unsigned short *title);
    void *beforeResult[2];
    int (WINAPI *GetResult)(WinPicker *self, void **item);
    void *AddPlace;
    int (WINAPI *SetDefaultExtension)(WinPicker *self, const unsigned short *extension);
    void *beforeResults[4];
    int (WINAPI *GetResults)(WinPicker *self, WinItems **items);
} WinPickerCalls;

struct WinPicker {
    const WinPickerCalls *calls;
};

SAME(WinPickerCalls, Show, IFileOpenDialogVtbl, Show);
SAME(WinPickerCalls, SetFileTypes, IFileOpenDialogVtbl, SetFileTypes);
SAME(WinPickerCalls, SetOptions, IFileOpenDialogVtbl, SetOptions);
SAME(WinPickerCalls, GetOptions, IFileOpenDialogVtbl, GetOptions);
SAME(WinPickerCalls, SetFolder, IFileOpenDialogVtbl, SetFolder);
SAME(WinPickerCalls, SetFileName, IFileOpenDialogVtbl, SetFileName);
SAME(WinPickerCalls, SetTitle, IFileOpenDialogVtbl, SetTitle);
SAME(WinPickerCalls, GetResult, IFileOpenDialogVtbl, GetResult);
SAME(WinPickerCalls, SetDefaultExtension, IFileOpenDialogVtbl, SetDefaultExtension);
SAME(WinPickerCalls, GetResults, IFileOpenDialogVtbl, GetResults);
SAME(WinPickerCalls, GetResult, IFileSaveDialogVtbl, GetResult);

CONSTANT(FOS_OVERWRITEPROMPT, unsigned int, 2);
CONSTANT(FOS_PICKFOLDERS, unsigned int, 0x20);
CONSTANT(FOS_FORCEFILESYSTEM, unsigned int, 0x40);
CONSTANT(FOS_ALLOWMULTISELECT, unsigned int, 0x200);
CONSTANT(FOS_FILEMUSTEXIST, unsigned int, 0x1000);

/* The message box. */
int WINAPI MessageBoxW(HWND owner, LPCWSTR text, LPCWSTR title, UINT type);
CONSTANT(MB_OK, unsigned int, 0);
CONSTANT(MB_OKCANCEL, unsigned int, 1);
CONSTANT(MB_YESNOCANCEL, unsigned int, 3);
CONSTANT(MB_YESNO, unsigned int, 4);
CONSTANT(MB_ICONERROR, unsigned int, 0x10);
CONSTANT(MB_ICONWARNING, unsigned int, 0x30);
CONSTANT(MB_ICONINFORMATION, unsigned int, 0x40);

#pragma pack(push, 1)
typedef struct WinTaskButton {
    int id;
    const unsigned short *text;
} WinTaskButton;

typedef struct WinTaskDialog {
    unsigned int size;
    void *owner;
    void *instance;
    unsigned int flags;
    unsigned int commonButtons;
    const unsigned short *title;
    void *icon;
    const unsigned short *instruction;
    const unsigned short *content;
    unsigned int buttonCount;
    const WinTaskButton *buttons;
    int defaultButton;
    unsigned int radioCount;
    void *radios;
    int defaultRadio;
    const unsigned short *verification;
    const unsigned short *expanded;
    const unsigned short *expandedControl;
    const unsigned short *collapsedControl;
    void *footerIcon;
    const unsigned short *footer;
    void *callback;
    long long callbackData;
    unsigned int width;
} WinTaskDialog;
#pragma pack(pop)

SIZED(WinTaskButton, TASKDIALOG_BUTTON);
SIZED(WinTaskDialog, TASKDIALOGCONFIG);
SAME(WinTaskDialog, icon, TASKDIALOGCONFIG, pszMainIcon);
SAME(WinTaskDialog, buttons, TASKDIALOGCONFIG, pButtons);
SAME(WinTaskDialog, defaultButton, TASKDIALOGCONFIG, nDefaultButton);
SAME(WinTaskDialog, width, TASKDIALOGCONFIG, cxWidth);

HRESULT WINAPI TaskDialogIndirect(const TASKDIALOGCONFIG *config, int *button, int *radio, BOOL *verified);
CONSTANT(TDF_ALLOW_DIALOG_CANCELLATION, unsigned int, 8);
CONSTANT(TDF_POSITION_RELATIVE_TO_WINDOW, unsigned int, 0x1000);

/* The taskbar's button of a window. */
typedef struct WinTaskbar WinTaskbar;
typedef struct WinTaskbarCalls {
    int (WINAPI *QueryInterface)(WinTaskbar *self, const void *id, void **made);
    unsigned int (WINAPI *AddRef)(WinTaskbar *self);
    unsigned int (WINAPI *Release)(WinTaskbar *self);
    int (WINAPI *HrInit)(WinTaskbar *self);
    void *others[5];
    int (WINAPI *SetProgressValue)(WinTaskbar *self, void *window, unsigned long long done, unsigned long long all);
    int (WINAPI *SetProgressState)(WinTaskbar *self, void *window, int state);
} WinTaskbarCalls;

struct WinTaskbar {
    const WinTaskbarCalls *calls;
};

SAME(WinTaskbarCalls, HrInit, ITaskbarList3Vtbl, HrInit);
SAME(WinTaskbarCalls, SetProgressValue, ITaskbarList3Vtbl, SetProgressValue);
SAME(WinTaskbarCalls, SetProgressState, ITaskbarList3Vtbl, SetProgressState);
CONSTANT(TBPF_NOPROGRESS, int, 0);
