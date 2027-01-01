/* What Platform.Audio.Wasapi calls of Windows: the audio devices there are
   (MMDevice), a stream on one (WASAPI), and what of COM they need. Only
   src/generate.sh reads this; no C is compiled into the package.

   The Windows SDK is not on the machines this package is written on. So this
   stands in for it, as packages/platform-terminal/include/win32.h does: its own
   handles and integers, of the widths Win32 gives them, and its own names for
   the interfaces' tables. On Windows, with PLATFORM_WINDOWS_SDK defined, the
   SDK's headers are included instead, and clang then checks every function,
   constant, struct and method's place here against them (generate.sh check;
   CI's Windows job runs it). */
#pragma once

#include <stddef.h>

#ifdef PLATFORM_WINDOWS_SDK
#include <windows.h>
#include <mmreg.h>
#include <propsys.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <avrt.h>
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
typedef unsigned char BYTE;
typedef unsigned short WORD;
typedef unsigned short WCHAR;
typedef unsigned int DWORD;
typedef unsigned int ULONG;
typedef unsigned int UINT;
typedef unsigned int UINT32;
typedef unsigned long long UINT64;
typedef long long LONGLONG;
typedef int HRESULT;
typedef void *LPVOID;
typedef const void *LPCVOID;
typedef __builtin_va_list va_list;
typedef void *HANDLE;
typedef const WCHAR *LPCWSTR;
typedef WCHAR *LPWSTR;
typedef struct IUnknown *LPUNKNOWN;
typedef struct _SECURITY_ATTRIBUTES *LPSECURITY_ATTRIBUTES;
typedef struct _GUID {
    DWORD Data1;
    WORD Data2;
    WORD Data3;
    BYTE b0;
    BYTE b1;
    BYTE b2;
    BYTE b3;
    BYTE b4;
    BYTE b5;
    BYTE b6;
    BYTE b7;
} GUID;
typedef const GUID *REFIID;
typedef const GUID *REFCLSID;
#endif

/* WAVEFORMATEX, which is two bytes shorter, as it is packed. */
typedef struct WaveFormat {
    WORD tag;
    WORD channels;
    DWORD rate;
    DWORD bytesPerSecond;
    WORD blockAlign;
    WORD bitsPerSample;
    WORD extra;
} WaveFormat;

SAME(WaveFormat, channels, WAVEFORMATEX, nChannels);
SAME(WaveFormat, rate, WAVEFORMATEX, nSamplesPerSec);
SAME(WaveFormat, bytesPerSecond, WAVEFORMATEX, nAvgBytesPerSec);
SAME(WaveFormat, blockAlign, WAVEFORMATEX, nBlockAlign);
SAME(WaveFormat, bitsPerSample, WAVEFORMATEX, wBitsPerSample);
SAME(WaveFormat, extra, WAVEFORMATEX, cbSize);

/* PROPERTYKEY. */
typedef struct PropertyKey {
    GUID format;
    DWORD property;
} PropertyKey;

SIZED(PropertyKey, PROPERTYKEY);
SAME(PropertyKey, property, PROPERTYKEY, pid);

/* PROPVARIANT, its union read as a string's. */
typedef struct PropertyValue {
    WORD kind;
    WORD reserved1;
    WORD reserved2;
    WORD reserved3;
    LPWSTR text;
    void *rest;
} PropertyValue;

SIZED(PropertyValue, PROPVARIANT);
SAME(PropertyValue, text, PROPVARIANT, pwszVal);

/* The same, its union read as a blob's. */
typedef struct PropertyBlob {
    WORD kind;
    WORD reserved1;
    WORD reserved2;
    WORD reserved3;
    DWORD size;
    BYTE *bytes;
} PropertyBlob;

SIZED(PropertyBlob, PROPVARIANT);
SAME(PropertyBlob, size, PROPVARIANT, blob.cbSize);
SAME(PropertyBlob, bytes, PROPVARIANT, blob.pBlobData);

/* Windows' words for a number of an error's. */
DWORD WINAPI FormatMessageW(DWORD flags, LPCVOID source, DWORD message, DWORD language, LPWSTR text, DWORD room, va_list *arguments);

/* COM, and the event a stream signals. */
HRESULT WINAPI CoInitializeEx(LPVOID reserved, DWORD apartment);
void WINAPI CoUninitialize(void);
HRESULT WINAPI CoCreateInstance(REFCLSID kind, LPUNKNOWN outer, DWORD context, REFIID id, LPVOID *made);
void WINAPI CoTaskMemFree(LPVOID memory);
HANDLE WINAPI CreateEventW(LPSECURITY_ATTRIBUTES security, BOOL manual, BOOL signaled, LPCWSTR name);
BOOL WINAPI CloseHandle(HANDLE handle);
DWORD WINAPI WaitForSingleObject(HANDLE handle, DWORD milliseconds);

/* The service that keeps an audio thread on time (avrt.dll). */
HANDLE WINAPI AvSetMmThreadCharacteristicsW(LPCWSTR task, DWORD *index);
BOOL WINAPI AvRevertMmThreadCharacteristics(HANDLE handle);

/* The interfaces, each a pointer to its table of functions, as C has them;
   what a method's argument is that nothing here gives is a void *. */
typedef struct PropertyStore PropertyStore;
typedef struct PropertyStoreCalls {
    HRESULT (WINAPI *QueryInterface)(PropertyStore *self, REFIID id, void **made);
    ULONG (WINAPI *AddRef)(PropertyStore *self);
    ULONG (WINAPI *Release)(PropertyStore *self);
    HRESULT (WINAPI *GetCount)(PropertyStore *self, DWORD *count);
    HRESULT (WINAPI *GetAt)(PropertyStore *self, DWORD index, PropertyKey *key);
    HRESULT (WINAPI *GetValue)(PropertyStore *self, const PropertyKey *key, PropertyValue *value);
    HRESULT (WINAPI *SetValue)(PropertyStore *self, const PropertyKey *key, const PropertyValue *value);
    HRESULT (WINAPI *Commit)(PropertyStore *self);
} PropertyStoreCalls;

struct PropertyStore {
    const PropertyStoreCalls *calls;
};

SIZED(PropertyStoreCalls, IPropertyStoreVtbl);
SAME(PropertyStoreCalls, Release, IPropertyStoreVtbl, Release);
SAME(PropertyStoreCalls, GetCount, IPropertyStoreVtbl, GetCount);
SAME(PropertyStoreCalls, GetAt, IPropertyStoreVtbl, GetAt);
SAME(PropertyStoreCalls, GetValue, IPropertyStoreVtbl, GetValue);
SAME(PropertyStoreCalls, SetValue, IPropertyStoreVtbl, SetValue);
SAME(PropertyStoreCalls, Commit, IPropertyStoreVtbl, Commit);

typedef struct Endpoint Endpoint;
typedef struct EndpointCalls {
    HRESULT (WINAPI *QueryInterface)(Endpoint *self, REFIID id, void **made);
    ULONG (WINAPI *AddRef)(Endpoint *self);
    ULONG (WINAPI *Release)(Endpoint *self);
    HRESULT (WINAPI *Activate)(Endpoint *self, REFIID id, DWORD context, void *parameters, void **made);
    HRESULT (WINAPI *OpenPropertyStore)(Endpoint *self, DWORD access, PropertyStore **store);
    HRESULT (WINAPI *GetId)(Endpoint *self, LPWSTR *id);
    HRESULT (WINAPI *GetState)(Endpoint *self, DWORD *state);
} EndpointCalls;

struct Endpoint {
    const EndpointCalls *calls;
};

SIZED(EndpointCalls, IMMDeviceVtbl);
SAME(EndpointCalls, Release, IMMDeviceVtbl, Release);
SAME(EndpointCalls, Activate, IMMDeviceVtbl, Activate);
SAME(EndpointCalls, OpenPropertyStore, IMMDeviceVtbl, OpenPropertyStore);
SAME(EndpointCalls, GetId, IMMDeviceVtbl, GetId);
SAME(EndpointCalls, GetState, IMMDeviceVtbl, GetState);

typedef struct EndpointList EndpointList;
typedef struct EndpointListCalls {
    HRESULT (WINAPI *QueryInterface)(EndpointList *self, REFIID id, void **made);
    ULONG (WINAPI *AddRef)(EndpointList *self);
    ULONG (WINAPI *Release)(EndpointList *self);
    HRESULT (WINAPI *GetCount)(EndpointList *self, UINT *count);
    HRESULT (WINAPI *Item)(EndpointList *self, UINT index, Endpoint **endpoint);
} EndpointListCalls;

struct EndpointList {
    const EndpointListCalls *calls;
};

SIZED(EndpointListCalls, IMMDeviceCollectionVtbl);
SAME(EndpointListCalls, Release, IMMDeviceCollectionVtbl, Release);
SAME(EndpointListCalls, GetCount, IMMDeviceCollectionVtbl, GetCount);
SAME(EndpointListCalls, Item, IMMDeviceCollectionVtbl, Item);

typedef struct EndpointEnumerator EndpointEnumerator;
typedef struct EndpointEnumeratorCalls {
    HRESULT (WINAPI *QueryInterface)(EndpointEnumerator *self, REFIID id, void **made);
    ULONG (WINAPI *AddRef)(EndpointEnumerator *self);
    ULONG (WINAPI *Release)(EndpointEnumerator *self);
    HRESULT (WINAPI *EnumAudioEndpoints)(EndpointEnumerator *self, int flow, DWORD states, EndpointList **list);
    HRESULT (WINAPI *GetDefaultAudioEndpoint)(EndpointEnumerator *self, int flow, int role, Endpoint **endpoint);
    HRESULT (WINAPI *GetDevice)(EndpointEnumerator *self, LPCWSTR id, Endpoint **endpoint);
    HRESULT (WINAPI *RegisterEndpointNotificationCallback)(EndpointEnumerator *self, void *client);
    HRESULT (WINAPI *UnregisterEndpointNotificationCallback)(EndpointEnumerator *self, void *client);
} EndpointEnumeratorCalls;

struct EndpointEnumerator {
    const EndpointEnumeratorCalls *calls;
};

SIZED(EndpointEnumeratorCalls, IMMDeviceEnumeratorVtbl);
SAME(EndpointEnumeratorCalls, Release, IMMDeviceEnumeratorVtbl, Release);
SAME(EndpointEnumeratorCalls, EnumAudioEndpoints, IMMDeviceEnumeratorVtbl, EnumAudioEndpoints);
SAME(EndpointEnumeratorCalls, GetDefaultAudioEndpoint, IMMDeviceEnumeratorVtbl, GetDefaultAudioEndpoint);
SAME(EndpointEnumeratorCalls, GetDevice, IMMDeviceEnumeratorVtbl, GetDevice);
SAME(EndpointEnumeratorCalls, RegisterEndpointNotificationCallback, IMMDeviceEnumeratorVtbl, RegisterEndpointNotificationCallback);
SAME(EndpointEnumeratorCalls, UnregisterEndpointNotificationCallback, IMMDeviceEnumeratorVtbl, UnregisterEndpointNotificationCallback);

typedef struct AudioClient AudioClient;
typedef struct AudioClientCalls {
    HRESULT (WINAPI *QueryInterface)(AudioClient *self, REFIID id, void **made);
    ULONG (WINAPI *AddRef)(AudioClient *self);
    ULONG (WINAPI *Release)(AudioClient *self);
    HRESULT (WINAPI *Initialize)(AudioClient *self, int share, DWORD flags, LONGLONG duration, LONGLONG period, const WaveFormat *format, const GUID *session);
    HRESULT (WINAPI *GetBufferSize)(AudioClient *self, UINT32 *frames);
    HRESULT (WINAPI *GetStreamLatency)(AudioClient *self, LONGLONG *latency);
    HRESULT (WINAPI *GetCurrentPadding)(AudioClient *self, UINT32 *frames);
    HRESULT (WINAPI *IsFormatSupported)(AudioClient *self, int share, const WaveFormat *format, WaveFormat **closest);
    HRESULT (WINAPI *GetMixFormat)(AudioClient *self, WaveFormat **format);
    HRESULT (WINAPI *GetDevicePeriod)(AudioClient *self, LONGLONG *usual, LONGLONG *least);
    HRESULT (WINAPI *Start)(AudioClient *self);
    HRESULT (WINAPI *Stop)(AudioClient *self);
    HRESULT (WINAPI *Reset)(AudioClient *self);
    HRESULT (WINAPI *SetEventHandle)(AudioClient *self, HANDLE event);
    HRESULT (WINAPI *GetService)(AudioClient *self, REFIID id, void **made);
} AudioClientCalls;

struct AudioClient {
    const AudioClientCalls *calls;
};

SIZED(AudioClientCalls, IAudioClientVtbl);
SAME(AudioClientCalls, Release, IAudioClientVtbl, Release);
SAME(AudioClientCalls, Initialize, IAudioClientVtbl, Initialize);
SAME(AudioClientCalls, GetBufferSize, IAudioClientVtbl, GetBufferSize);
SAME(AudioClientCalls, GetStreamLatency, IAudioClientVtbl, GetStreamLatency);
SAME(AudioClientCalls, GetCurrentPadding, IAudioClientVtbl, GetCurrentPadding);
SAME(AudioClientCalls, IsFormatSupported, IAudioClientVtbl, IsFormatSupported);
SAME(AudioClientCalls, GetMixFormat, IAudioClientVtbl, GetMixFormat);
SAME(AudioClientCalls, GetDevicePeriod, IAudioClientVtbl, GetDevicePeriod);
SAME(AudioClientCalls, Start, IAudioClientVtbl, Start);
SAME(AudioClientCalls, Stop, IAudioClientVtbl, Stop);
SAME(AudioClientCalls, Reset, IAudioClientVtbl, Reset);
SAME(AudioClientCalls, SetEventHandle, IAudioClientVtbl, SetEventHandle);
SAME(AudioClientCalls, GetService, IAudioClientVtbl, GetService);

typedef struct RenderClient RenderClient;
typedef struct RenderClientCalls {
    HRESULT (WINAPI *QueryInterface)(RenderClient *self, REFIID id, void **made);
    ULONG (WINAPI *AddRef)(RenderClient *self);
    ULONG (WINAPI *Release)(RenderClient *self);
    HRESULT (WINAPI *GetBuffer)(RenderClient *self, UINT32 frames, BYTE **data);
    HRESULT (WINAPI *ReleaseBuffer)(RenderClient *self, UINT32 frames, DWORD flags);
} RenderClientCalls;

struct RenderClient {
    const RenderClientCalls *calls;
};

SIZED(RenderClientCalls, IAudioRenderClientVtbl);
SAME(RenderClientCalls, Release, IAudioRenderClientVtbl, Release);
SAME(RenderClientCalls, GetBuffer, IAudioRenderClientVtbl, GetBuffer);
SAME(RenderClientCalls, ReleaseBuffer, IAudioRenderClientVtbl, ReleaseBuffer);

typedef struct CaptureClient CaptureClient;
typedef struct CaptureClientCalls {
    HRESULT (WINAPI *QueryInterface)(CaptureClient *self, REFIID id, void **made);
    ULONG (WINAPI *AddRef)(CaptureClient *self);
    ULONG (WINAPI *Release)(CaptureClient *self);
    HRESULT (WINAPI *GetBuffer)(CaptureClient *self, BYTE **data, UINT32 *frames, DWORD *flags, UINT64 *position, UINT64 *time);
    HRESULT (WINAPI *ReleaseBuffer)(CaptureClient *self, UINT32 frames);
    HRESULT (WINAPI *GetNextPacketSize)(CaptureClient *self, UINT32 *frames);
} CaptureClientCalls;

struct CaptureClient {
    const CaptureClientCalls *calls;
};

SIZED(CaptureClientCalls, IAudioCaptureClientVtbl);
SAME(CaptureClientCalls, Release, IAudioCaptureClientVtbl, Release);
SAME(CaptureClientCalls, GetBuffer, IAudioCaptureClientVtbl, GetBuffer);
SAME(CaptureClientCalls, ReleaseBuffer, IAudioCaptureClientVtbl, ReleaseBuffer);
SAME(CaptureClientCalls, GetNextPacketSize, IAudioCaptureClientVtbl, GetNextPacketSize);

CONSTANT(COINIT_MULTITHREADED, DWORD, 0u);
CONSTANT(CLSCTX_ALL, DWORD, 23u);
CONSTANT(STGM_READ, DWORD, 0u);
CONSTANT(VT_LPWSTR, WORD, 31);
CONSTANT(VT_BLOB, WORD, 65);
CONSTANT(FORMAT_MESSAGE_FROM_SYSTEM, DWORD, 0x1000u);
CONSTANT(FORMAT_MESSAGE_IGNORE_INSERTS, DWORD, 0x200u);
CONSTANT(FORMAT_MESSAGE_MAX_WIDTH_MASK, DWORD, 0xFFu);
CONSTANT(DEVICE_STATE_ACTIVE, DWORD, 1u);
CONSTANT(eRender, int, 0);
CONSTANT(eCapture, int, 1);
CONSTANT(eConsole, int, 0);
CONSTANT(WAVE_FORMAT_IEEE_FLOAT, WORD, 3);
CONSTANT(AUDCLNT_SHAREMODE_SHARED, int, 0);
CONSTANT(AUDCLNT_STREAMFLAGS_EVENTCALLBACK, DWORD, 0x00040000u);
CONSTANT(AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM, DWORD, 0x80000000u);
CONSTANT(AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, DWORD, 0x08000000u);
CONSTANT(AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY, DWORD, 1u);
CONSTANT(AUDCLNT_BUFFERFLAGS_SILENT, DWORD, 2u);
