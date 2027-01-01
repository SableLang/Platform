/* What Win32's own windows.h would give the Windows part of
   openxr_platform.h, which is not on the machine the binding is generated on.
   Only generate.sh reads it, with XR_USE_PLATFORM_WIN32 defined, and binds it
   with OpenXR. A LARGE_INTEGER is a union of a 64-bit number and its halves:
   its number is enough. */
#pragma once

typedef struct LARGE_INTEGER {
    long long QuadPart;
} LARGE_INTEGER;
typedef struct IUnknown IUnknown;
