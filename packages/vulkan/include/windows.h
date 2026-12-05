/* What Win32's own windows.h would give vulkan_win32.h, which is not on the
   machine the binding is generated on: opaque handles, and integers of the
   widths Win32 gives them. Only generate.sh reads it, with
   VK_USE_PLATFORM_WIN32_KHR defined, and binds it with Vulkan, so that
   HINSTANCE, HWND and HMONITOR are handles of their own. */
#pragma once

typedef struct HINSTANCE__* HINSTANCE;
typedef struct HWND__* HWND;
typedef struct HMONITOR__* HMONITOR;
typedef void* HANDLE;
typedef unsigned int DWORD;
typedef const unsigned short* LPCWSTR;
typedef struct _SECURITY_ATTRIBUTES SECURITY_ATTRIBUTES;
