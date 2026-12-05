/* What Xlib's own X11/Xlib.h would give vulkan_xlib.h, which is not on the
   machine the binding is generated on: the display, used through a pointer
   alone, and the integers Xlib names a window and a visual by. Only
   generate.sh reads it, with VK_USE_PLATFORM_XLIB_KHR defined. */
#pragma once

typedef struct _XDisplay Display;
typedef unsigned long Window;
typedef unsigned long VisualID;
