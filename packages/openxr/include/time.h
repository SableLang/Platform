/* What Linux' own time.h would give openxr_platform.h's conversion of a
   timespec, on any machine the binding is generated on: 64-bit Linux' layout.
   Only generate.sh reads it, and binds it with OpenXR. */
#pragma once

struct timespec {
    long long tv_sec;
    long long tv_nsec;
};
