/* What Platform.Video.MediaFoundation calls of Windows: Media Foundation's
   decoders and encoders, and of Direct3D 11 and DXGI the device they decode on and the
   textures they decode into. Only src/generate.sh reads this; no C is compiled
   into the package.

   The Windows SDK is not on every machine this package is written on. So this
   stands in for it, as packages/audio-wasapi/include/wasapi.h does: its own
   handles and integers, of the widths Win32 gives them, and its own names for
   the interfaces' tables. On Windows, with PLATFORM_WINDOWS_SDK defined, the
   SDK's headers are included instead, and clang then checks every function,
   constant, struct and method's place here against them (generate.sh check;
   CI's Windows job runs it). The GUIDs are not here but in src/MediaIds.sb, and
   tools/win32-guids.sh compares those. */
#pragma once

#include <stddef.h>

#ifdef PLATFORM_WINDOWS_SDK
#define COBJMACROS
/* A VARIANT's fields by their own names, in C too. */
#define _FORCENAMELESSUNION
#include <windows.h>
/* codecapi.h names its GUIDs with this, and includes nothing that has it. */
#ifndef DEFINE_GUIDSTRUCT
#define DEFINE_GUIDSTRUCT(text, name) extern const GUID name
#endif
#include <codecapi.h>
#include <mfapi.h>
#include <mferror.h>
#include <mfidl.h>
#include <mfobjects.h>
#include <mftransform.h>
#include <d3d11.h>
#include <d3d11_4.h>
#include <dxgi1_2.h>
#include <strmif.h>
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
typedef int LONG;
typedef unsigned char BYTE;
typedef unsigned short WORD;
typedef unsigned short WCHAR;
typedef unsigned int DWORD;
typedef unsigned int ULONG;
typedef unsigned int UINT;
typedef unsigned int UINT32;
typedef unsigned long long UINT64;
typedef unsigned long long ULONG_PTR;
typedef long long LONGLONG;
typedef int HRESULT;
typedef void *LPVOID;
typedef void *HANDLE;
typedef const WCHAR *LPCWSTR;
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
typedef const GUID *REFGUID;
typedef const GUID *REFIID;
#endif

/* The interfaces, each a pointer to its table of functions, as C has them. A
   table is as long as what is called of it, and what is not called is a
   pointer, or several. */
typedef struct ComObject ComObject;
typedef struct ComObjectCalls {
    HRESULT (WINAPI *QueryInterface)(ComObject *self, REFIID id, void **made);
    ULONG (WINAPI *AddRef)(ComObject *self);
    ULONG (WINAPI *Release)(ComObject *self);
} ComObjectCalls;

struct ComObject {
    const ComObjectCalls *calls;
};

SIZED(ComObjectCalls, IUnknownVtbl);
SAME(ComObjectCalls, Release, IUnknownVtbl, Release);

/* IMFAttributes, which a type, a sample and what makes a decoder are too. */
typedef struct Attributes Attributes;
typedef struct AttributesCalls {
    ComObjectCalls unknown;
    void *getItem[4];
    HRESULT (WINAPI *GetUINT32)(Attributes *self, REFGUID key, UINT32 *value);
    HRESULT (WINAPI *GetUINT64)(Attributes *self, REFGUID key, UINT64 *value);
    void *getDouble;
    HRESULT (WINAPI *GetGUID)(Attributes *self, REFGUID key, GUID *value);
    void *getString[4];
    HRESULT (WINAPI *GetBlob)(Attributes *self, REFGUID key, BYTE *value, UINT32 size, UINT32 *written);
    void *getOthers[5];
    HRESULT (WINAPI *SetUINT32)(Attributes *self, REFGUID key, UINT32 value);
    HRESULT (WINAPI *SetUINT64)(Attributes *self, REFGUID key, UINT64 value);
    void *setDouble;
    HRESULT (WINAPI *SetGUID)(Attributes *self, REFGUID key, REFGUID value);
    void *setOthers[8];
} AttributesCalls;

struct Attributes {
    const AttributesCalls *calls;
};

SIZED(AttributesCalls, IMFAttributesVtbl);
SAME(AttributesCalls, GetUINT32, IMFAttributesVtbl, GetUINT32);
SAME(AttributesCalls, GetUINT64, IMFAttributesVtbl, GetUINT64);
SAME(AttributesCalls, GetGUID, IMFAttributesVtbl, GetGUID);
SAME(AttributesCalls, GetBlob, IMFAttributesVtbl, GetBlob);
SAME(AttributesCalls, SetUINT32, IMFAttributesVtbl, SetUINT32);
SAME(AttributesCalls, SetUINT64, IMFAttributesVtbl, SetUINT64);
SAME(AttributesCalls, SetGUID, IMFAttributesVtbl, SetGUID);

/* IMFActivate. */
typedef struct Activator Activator;
typedef struct ActivatorCalls {
    AttributesCalls attributes;
    HRESULT (WINAPI *ActivateObject)(Activator *self, REFIID id, void **made);
} ActivatorCalls;

struct Activator {
    const ActivatorCalls *calls;
};

SAME(ActivatorCalls, ActivateObject, IMFActivateVtbl, ActivateObject);

/* IMFMediaBuffer. */
typedef struct MediaBuffer MediaBuffer;
typedef struct MediaBufferCalls {
    ComObjectCalls unknown;
    HRESULT (WINAPI *Lock)(MediaBuffer *self, BYTE **bytes, DWORD *most, DWORD *length);
    HRESULT (WINAPI *Unlock)(MediaBuffer *self);
    HRESULT (WINAPI *GetCurrentLength)(MediaBuffer *self, DWORD *length);
    HRESULT (WINAPI *SetCurrentLength)(MediaBuffer *self, DWORD length);
} MediaBufferCalls;

struct MediaBuffer {
    const MediaBufferCalls *calls;
};

SAME(MediaBufferCalls, Lock, IMFMediaBufferVtbl, Lock);
SAME(MediaBufferCalls, Unlock, IMFMediaBufferVtbl, Unlock);
SAME(MediaBufferCalls, SetCurrentLength, IMFMediaBufferVtbl, SetCurrentLength);

/* IMFSample. */
typedef struct Sample Sample;
typedef struct SampleCalls {
    AttributesCalls attributes;
    void *flags[2];
    HRESULT (WINAPI *GetSampleTime)(Sample *self, LONGLONG *time);
    HRESULT (WINAPI *SetSampleTime)(Sample *self, LONGLONG time);
    void *getSampleDuration;
    HRESULT (WINAPI *SetSampleDuration)(Sample *self, LONGLONG duration);
    void *getBufferCount;
    HRESULT (WINAPI *GetBufferByIndex)(Sample *self, DWORD index, MediaBuffer **buffer);
    void *convertToContiguousBuffer;
    HRESULT (WINAPI *AddBuffer)(Sample *self, MediaBuffer *buffer);
} SampleCalls;

struct Sample {
    const SampleCalls *calls;
};

SAME(SampleCalls, GetSampleTime, IMFSampleVtbl, GetSampleTime);
SAME(SampleCalls, SetSampleTime, IMFSampleVtbl, SetSampleTime);
SAME(SampleCalls, SetSampleDuration, IMFSampleVtbl, SetSampleDuration);
SAME(SampleCalls, GetBufferByIndex, IMFSampleVtbl, GetBufferByIndex);
SAME(SampleCalls, AddBuffer, IMFSampleVtbl, AddBuffer);

/* MFT_OUTPUT_DATA_BUFFER. */
typedef struct DecodedSample {
    DWORD stream;
    Sample *sample;
    DWORD status;
    ComObject *events;
} DecodedSample;

SIZED(DecodedSample, MFT_OUTPUT_DATA_BUFFER);
SAME(DecodedSample, sample, MFT_OUTPUT_DATA_BUFFER, pSample);
SAME(DecodedSample, status, MFT_OUTPUT_DATA_BUFFER, dwStatus);
SAME(DecodedSample, events, MFT_OUTPUT_DATA_BUFFER, pEvents);

/* MFT_OUTPUT_STREAM_INFO. */
typedef struct OutputNeeds {
    DWORD flags;
    DWORD size;
    DWORD alignment;
} OutputNeeds;

SIZED(OutputNeeds, MFT_OUTPUT_STREAM_INFO);
SAME(OutputNeeds, size, MFT_OUTPUT_STREAM_INFO, cbSize);

/* IMFTransform. */
typedef struct Transform Transform;
typedef struct TransformCalls {
    ComObjectCalls unknown;
    void *streams[4];
    HRESULT (WINAPI *GetOutputStreamInfo)(Transform *self, DWORD stream, OutputNeeds *needs);
    HRESULT (WINAPI *GetAttributes)(Transform *self, Attributes **attributes);
    void *inputs[5];
    HRESULT (WINAPI *GetOutputAvailableType)(Transform *self, DWORD stream, DWORD index, Attributes **type);
    HRESULT (WINAPI *SetInputType)(Transform *self, DWORD stream, Attributes *type, DWORD flags);
    HRESULT (WINAPI *SetOutputType)(Transform *self, DWORD stream, Attributes *type, DWORD flags);
    void *others[6];
    HRESULT (WINAPI *ProcessMessage)(Transform *self, int message, ULONG_PTR parameter);
    HRESULT (WINAPI *ProcessInput)(Transform *self, DWORD stream, Sample *sample, DWORD flags);
    HRESULT (WINAPI *ProcessOutput)(Transform *self, DWORD flags, DWORD count, DecodedSample *samples, DWORD *status);
} TransformCalls;

struct Transform {
    const TransformCalls *calls;
};

SIZED(TransformCalls, IMFTransformVtbl);
SAME(TransformCalls, GetOutputStreamInfo, IMFTransformVtbl, GetOutputStreamInfo);
SAME(TransformCalls, GetAttributes, IMFTransformVtbl, GetAttributes);
SAME(TransformCalls, GetOutputAvailableType, IMFTransformVtbl, GetOutputAvailableType);
SAME(TransformCalls, SetInputType, IMFTransformVtbl, SetInputType);
SAME(TransformCalls, SetOutputType, IMFTransformVtbl, SetOutputType);
SAME(TransformCalls, ProcessMessage, IMFTransformVtbl, ProcessMessage);
SAME(TransformCalls, ProcessInput, IMFTransformVtbl, ProcessInput);
SAME(TransformCalls, ProcessOutput, IMFTransformVtbl, ProcessOutput);

/* VARIANT, of a number or a truth. */
typedef struct Setting {
    WORD kind;
    WORD spare0;
    WORD spare1;
    WORD spare2;
    UINT64 value;
    UINT64 rest;
} Setting;

SIZED(Setting, VARIANT);
SAME(Setting, kind, VARIANT, vt);
SAME(Setting, value, VARIANT, ulVal);

/* ICodecAPI: what an encoder is told. */
typedef struct CodecSettings CodecSettings;
typedef struct CodecSettingsCalls {
    ComObjectCalls unknown;
    void *others[6];
    HRESULT (WINAPI *SetValue)(CodecSettings *self, REFGUID key, Setting *value);
} CodecSettingsCalls;

struct CodecSettings {
    const CodecSettingsCalls *calls;
};

SAME(CodecSettingsCalls, SetValue, ICodecAPIVtbl, SetValue);

/* IMFDXGIBuffer: where in a texture a sample's picture is. */
typedef struct TextureBuffer TextureBuffer;
typedef struct TextureBufferCalls {
    ComObjectCalls unknown;
    HRESULT (WINAPI *GetResource)(TextureBuffer *self, REFIID id, void **texture);
    HRESULT (WINAPI *GetSubresourceIndex)(TextureBuffer *self, UINT *index);
} TextureBufferCalls;

struct TextureBuffer {
    const TextureBufferCalls *calls;
};

SAME(TextureBufferCalls, GetResource, IMFDXGIBufferVtbl, GetResource);
SAME(TextureBufferCalls, GetSubresourceIndex, IMFDXGIBufferVtbl, GetSubresourceIndex);

/* IMFDXGIDeviceManager. */
typedef struct DeviceManager DeviceManager;
typedef struct DeviceManagerCalls {
    ComObjectCalls unknown;
    void *handles[4];
    HRESULT (WINAPI *ResetDevice)(DeviceManager *self, ComObject *device, UINT token);
} DeviceManagerCalls;

struct DeviceManager {
    const DeviceManagerCalls *calls;
};

SAME(DeviceManagerCalls, ResetDevice, IMFDXGIDeviceManagerVtbl, ResetDevice);

/* D3D11_TEXTURE2D_DESC. */
typedef struct TextureShape {
    UINT width;
    UINT height;
    UINT levels;
    UINT layers;
    UINT format;
    UINT samples;
    UINT quality;
    UINT usage;
    UINT bind;
    UINT access;
    UINT misc;
} TextureShape;

SIZED(TextureShape, D3D11_TEXTURE2D_DESC);
SAME(TextureShape, layers, D3D11_TEXTURE2D_DESC, ArraySize);
SAME(TextureShape, format, D3D11_TEXTURE2D_DESC, Format);
SAME(TextureShape, samples, D3D11_TEXTURE2D_DESC, SampleDesc);
SAME(TextureShape, usage, D3D11_TEXTURE2D_DESC, Usage);
SAME(TextureShape, bind, D3D11_TEXTURE2D_DESC, BindFlags);
SAME(TextureShape, access, D3D11_TEXTURE2D_DESC, CPUAccessFlags);
SAME(TextureShape, misc, D3D11_TEXTURE2D_DESC, MiscFlags);

/* D3D11_QUERY_DESC. */
typedef struct QueryShape {
    int kind;
    UINT flags;
} QueryShape;

SIZED(QueryShape, D3D11_QUERY_DESC);

/* D3D11_BOX. */
typedef struct TextureBox {
    UINT left;
    UINT top;
    UINT front;
    UINT right;
    UINT bottom;
    UINT back;
} TextureBox;

SIZED(TextureBox, D3D11_BOX);
SAME(TextureBox, front, D3D11_BOX, front);
SAME(TextureBox, right, D3D11_BOX, right);

/* D3D11_MAPPED_SUBRESOURCE. */
typedef struct MappedTexture {
    BYTE *bytes;
    UINT rowPitch;
    UINT depthPitch;
} MappedTexture;

SIZED(MappedTexture, D3D11_MAPPED_SUBRESOURCE);
SAME(MappedTexture, rowPitch, D3D11_MAPPED_SUBRESOURCE, RowPitch);

/* D3D11_SHADER_RESOURCE_VIEW_DESC, of a texture with one layer. */
typedef struct SourceShape {
    UINT format;
    int dimension;
    UINT firstLevel;
    UINT levels;
    UINT others[2];
} SourceShape;

SIZED(SourceShape, D3D11_SHADER_RESOURCE_VIEW_DESC);
SAME(SourceShape, dimension, D3D11_SHADER_RESOURCE_VIEW_DESC, ViewDimension);
SAME(SourceShape, firstLevel, D3D11_SHADER_RESOURCE_VIEW_DESC, Texture2D);

/* D3D11_VIEWPORT. */
typedef struct DrawArea {
    float left;
    float top;
    float width;
    float height;
    float nearest;
    float farthest;
} DrawArea;

SIZED(DrawArea, D3D11_VIEWPORT);
SAME(DrawArea, width, D3D11_VIEWPORT, Width);
SAME(DrawArea, farthest, D3D11_VIEWPORT, MaxDepth);

/* ID3D11Texture2D. */
typedef struct Texture Texture;
typedef struct TextureCalls {
    ComObjectCalls unknown;
    void *resource[7];
    void (WINAPI *GetDesc)(Texture *self, TextureShape *shape);
} TextureCalls;

struct Texture {
    const TextureCalls *calls;
};

SIZED(TextureCalls, ID3D11Texture2DVtbl);
SAME(TextureCalls, GetDesc, ID3D11Texture2DVtbl, GetDesc);

/* ID3D11DeviceContext. */
typedef struct Context Context;
typedef struct ContextCalls {
    ComObjectCalls unknown;
    void *before[5];
    void (WINAPI *PSSetShaderResources)(Context *self, UINT first, UINT count, ComObject *const *views);
    void (WINAPI *PSSetShader)(Context *self, ComObject *shader, const void *classes, UINT classCount);
    void *setSamplers;
    void (WINAPI *VSSetShader)(Context *self, ComObject *shader, const void *classes, UINT classCount);
    void *drawIndexed;
    void (WINAPI *Draw)(Context *self, UINT count, UINT first);
    HRESULT (WINAPI *Map)(Context *self, Texture *texture, UINT subresource, int how, UINT flags, MappedTexture *mapped);
    void (WINAPI *Unmap)(Context *self, Texture *texture, UINT subresource);
    void *between[8];
    void (WINAPI *IASetPrimitiveTopology)(Context *self, int topology);
    void *vertexInputs[3];
    void (WINAPI *End)(Context *self, ComObject *query);
    HRESULT (WINAPI *GetData)(Context *self, ComObject *query, void *answer, UINT size, UINT flags);
    void *geometry[3];
    void (WINAPI *OMSetRenderTargets)(Context *self, UINT count, ComObject *const *targets, ComObject *depth);
    void *pipeline[10];
    void (WINAPI *RSSetViewports)(Context *self, UINT count, const DrawArea *areas);
    void *scissor;
    void (WINAPI *CopySubresourceRegion)(Context *self, Texture *to, UINT toSubresource, UINT x, UINT y, UINT z, Texture *from, UINT fromSubresource, const TextureBox *box);
    void *after[63];
    void (WINAPI *ClearState)(Context *self);
    void (WINAPI *Flush)(Context *self);
} ContextCalls;

struct Context {
    const ContextCalls *calls;
};

SAME(ContextCalls, PSSetShaderResources, ID3D11DeviceContextVtbl, PSSetShaderResources);
SAME(ContextCalls, PSSetShader, ID3D11DeviceContextVtbl, PSSetShader);
SAME(ContextCalls, VSSetShader, ID3D11DeviceContextVtbl, VSSetShader);
SAME(ContextCalls, Draw, ID3D11DeviceContextVtbl, Draw);
SAME(ContextCalls, IASetPrimitiveTopology, ID3D11DeviceContextVtbl, IASetPrimitiveTopology);
SAME(ContextCalls, OMSetRenderTargets, ID3D11DeviceContextVtbl, OMSetRenderTargets);
SAME(ContextCalls, RSSetViewports, ID3D11DeviceContextVtbl, RSSetViewports);
SAME(ContextCalls, ClearState, ID3D11DeviceContextVtbl, ClearState);
SAME(ContextCalls, Map, ID3D11DeviceContextVtbl, Map);
SAME(ContextCalls, Unmap, ID3D11DeviceContextVtbl, Unmap);
SAME(ContextCalls, End, ID3D11DeviceContextVtbl, End);
SAME(ContextCalls, GetData, ID3D11DeviceContextVtbl, GetData);
SAME(ContextCalls, CopySubresourceRegion, ID3D11DeviceContextVtbl, CopySubresourceRegion);
SAME(ContextCalls, Flush, ID3D11DeviceContextVtbl, Flush);

/* ID3D11Device. */
typedef struct Device Device;
typedef struct DeviceCalls {
    ComObjectCalls unknown;
    void *before[2];
    HRESULT (WINAPI *CreateTexture2D)(Device *self, const TextureShape *shape, const void *data, Texture **texture);
    void *volumes;
    HRESULT (WINAPI *CreateShaderResourceView)(Device *self, Texture *texture, const SourceShape *shape, ComObject **view);
    void *writableView;
    HRESULT (WINAPI *CreateRenderTargetView)(Device *self, Texture *texture, const void *shape, ComObject **view);
    void *between[2];
    HRESULT (WINAPI *CreateVertexShader)(Device *self, const void *code, size_t size, void *linkage, ComObject **shader);
    void *geometry[2];
    HRESULT (WINAPI *CreatePixelShader)(Device *self, const void *code, size_t size, void *linkage, ComObject **shader);
    void *others[8];
    HRESULT (WINAPI *CreateQuery)(Device *self, const QueryShape *shape, ComObject **query);
    void *fromCreatePredicate[14];
    HRESULT (WINAPI *GetDeviceRemovedReason)(Device *self);
} DeviceCalls;

struct Device {
    const DeviceCalls *calls;
};

SAME(DeviceCalls, CreateTexture2D, ID3D11DeviceVtbl, CreateTexture2D);
SAME(DeviceCalls, CreateShaderResourceView, ID3D11DeviceVtbl, CreateShaderResourceView);
SAME(DeviceCalls, CreateRenderTargetView, ID3D11DeviceVtbl, CreateRenderTargetView);
SAME(DeviceCalls, CreateVertexShader, ID3D11DeviceVtbl, CreateVertexShader);
SAME(DeviceCalls, CreatePixelShader, ID3D11DeviceVtbl, CreatePixelShader);
SAME(DeviceCalls, CreateQuery, ID3D11DeviceVtbl, CreateQuery);
SAME(DeviceCalls, GetDeviceRemovedReason, ID3D11DeviceVtbl, GetDeviceRemovedReason);

/* ID3D11Multithread. */
typedef struct Multithread Multithread;
typedef struct MultithreadCalls {
    ComObjectCalls unknown;
    void *enter[2];
    BOOL (WINAPI *SetMultithreadProtected)(Multithread *self, BOOL isProtected);
} MultithreadCalls;

struct Multithread {
    const MultithreadCalls *calls;
};

SAME(MultithreadCalls, SetMultithreadProtected, ID3D11MultithreadVtbl, SetMultithreadProtected);

/* D3D11_VIDEO_DECODER_DESC. */
typedef struct DecoderShape {
    GUID profile;
    UINT width;
    UINT height;
    UINT format;
} DecoderShape;

SIZED(DecoderShape, D3D11_VIDEO_DECODER_DESC);
SAME(DecoderShape, width, D3D11_VIDEO_DECODER_DESC, SampleWidth);
SAME(DecoderShape, format, D3D11_VIDEO_DECODER_DESC, OutputFormat);

/* ID3D11VideoDevice. */
typedef struct VideoDevice VideoDevice;
typedef struct VideoDeviceCalls {
    ComObjectCalls unknown;
    void *before[8];
    UINT (WINAPI *GetVideoDecoderProfileCount)(VideoDevice *self);
    HRESULT (WINAPI *GetVideoDecoderProfile)(VideoDevice *self, UINT index, GUID *profile);
    HRESULT (WINAPI *CheckVideoDecoderFormat)(VideoDevice *self, const GUID *profile, UINT format, BOOL *isSupported);
    HRESULT (WINAPI *GetVideoDecoderConfigCount)(VideoDevice *self, const DecoderShape *shape, UINT *count);
} VideoDeviceCalls;

struct VideoDevice {
    const VideoDeviceCalls *calls;
};

SAME(VideoDeviceCalls, GetVideoDecoderProfileCount, ID3D11VideoDeviceVtbl, GetVideoDecoderProfileCount);
SAME(VideoDeviceCalls, GetVideoDecoderProfile, ID3D11VideoDeviceVtbl, GetVideoDecoderProfile);
SAME(VideoDeviceCalls, CheckVideoDecoderFormat, ID3D11VideoDeviceVtbl, CheckVideoDecoderFormat);
SAME(VideoDeviceCalls, GetVideoDecoderConfigCount, ID3D11VideoDeviceVtbl, GetVideoDecoderConfigCount);

/* IDXGIResource1. */
typedef struct SharedResource SharedResource;
typedef struct SharedResourceCalls {
    ComObjectCalls unknown;
    void *before[10];
    HRESULT (WINAPI *CreateSharedHandle)(SharedResource *self, const void *security, DWORD access, LPCWSTR name, HANDLE *handle);
} SharedResourceCalls;

struct SharedResource {
    const SharedResourceCalls *calls;
};

SAME(SharedResourceCalls, CreateSharedHandle, IDXGIResource1Vtbl, CreateSharedHandle);

/* DXGI_ADAPTER_DESC. */
typedef struct AdapterShape {
    WCHAR name[128];
    UINT vendor;
    UINT device;
    UINT system;
    UINT revision;
    size_t videoMemory;
    size_t systemMemory;
    size_t sharedMemory;
    DWORD numberLow;
    LONG numberHigh;
} AdapterShape;

SIZED(AdapterShape, DXGI_ADAPTER_DESC);
SAME(AdapterShape, numberLow, DXGI_ADAPTER_DESC, AdapterLuid);

/* IDXGIAdapter. */
typedef struct Adapter Adapter;
typedef struct AdapterCalls {
    ComObjectCalls unknown;
    void *before[5];
    HRESULT (WINAPI *GetDesc)(Adapter *self, AdapterShape *shape);
} AdapterCalls;

struct Adapter {
    const AdapterCalls *calls;
};

SAME(AdapterCalls, GetDesc, IDXGIAdapterVtbl, GetDesc);

/* IDXGIFactory1. */
typedef struct AdapterList AdapterList;
typedef struct AdapterListCalls {
    ComObjectCalls unknown;
    void *before[4];
    HRESULT (WINAPI *EnumAdapters)(AdapterList *self, UINT index, Adapter **adapter);
} AdapterListCalls;

struct AdapterList {
    const AdapterListCalls *calls;
};

SAME(AdapterListCalls, EnumAdapters, IDXGIFactory1Vtbl, EnumAdapters);

/* MFT_REGISTER_TYPE_INFO. */
typedef struct CodecKind {
    GUID major;
    GUID subtype;
} CodecKind;

SIZED(CodecKind, MFT_REGISTER_TYPE_INFO);

/* MFVideoArea. */
typedef struct PictureArea {
    WORD leftFraction;
    short left;
    WORD topFraction;
    short top;
    LONG width;
    LONG height;
} PictureArea;

SIZED(PictureArea, MFVideoArea);
SAME(PictureArea, topFraction, MFVideoArea, OffsetY);
SAME(PictureArea, width, MFVideoArea, Area);

/* The functions. The SDK's own declarations, with its interfaces in them,
   stand on Windows, and are held to what is declared here for elsewhere. */
#ifdef PLATFORM_WINDOWS_SDK
#define CALLED(name, result, ...) _Static_assert(_Generic(&name, result(WINAPI *) __VA_ARGS__: 1, default: 0), #name " is not declared so")
CALLED(MFStartup, HRESULT, (ULONG, DWORD));
CALLED(MFCreateMediaType, HRESULT, (IMFMediaType **));
CALLED(MFCreateSample, HRESULT, (IMFSample **));
CALLED(MFCreateMemoryBuffer, HRESULT, (DWORD, IMFMediaBuffer **));
CALLED(MFCreateDXGIDeviceManager, HRESULT, (UINT *, IMFDXGIDeviceManager **));
CALLED(MFTEnumEx, HRESULT, (GUID, UINT32, const MFT_REGISTER_TYPE_INFO *, const MFT_REGISTER_TYPE_INFO *, IMFActivate ***, UINT32 *));
CALLED(D3D11CreateDevice, HRESULT, (IDXGIAdapter *, D3D_DRIVER_TYPE, HMODULE, UINT, const D3D_FEATURE_LEVEL *, UINT, UINT, ID3D11Device **, D3D_FEATURE_LEVEL *, ID3D11DeviceContext **));
CALLED(CreateDXGIFactory1, HRESULT, (REFIID, void **));
CALLED(CoIncrementMTAUsage, HRESULT, (CO_MTA_USAGE_COOKIE *));
CALLED(CoTaskMemFree, void, (LPVOID));
CALLED(CloseHandle, BOOL, (HANDLE));
#else
HRESULT WINAPI MFStartup(ULONG version, DWORD flags);
HRESULT WINAPI MFCreateMediaType(Attributes **type);
HRESULT WINAPI MFCreateSample(Sample **sample);
HRESULT WINAPI MFCreateMemoryBuffer(DWORD most, MediaBuffer **buffer);
HRESULT WINAPI MFCreateDXGIDeviceManager(UINT *token, DeviceManager **manager);
HRESULT WINAPI MFTEnumEx(GUID category, UINT32 flags, const CodecKind *input, const CodecKind *output, Activator ***found, UINT32 *count);
HRESULT WINAPI D3D11CreateDevice(Adapter *adapter, int kind, void *software, UINT flags, const int *levels, UINT levelCount, UINT version, Device **device, int *level, Context **context);
HRESULT WINAPI CreateDXGIFactory1(REFIID id, void **made);
HRESULT WINAPI CoIncrementMTAUsage(void **cookie);
void WINAPI CoTaskMemFree(LPVOID memory);
BOOL WINAPI CloseHandle(HANDLE handle);
#endif

CONSTANT(MF_VERSION, ULONG, 0x00020070u);
CONSTANT(E_OUTOFMEMORY, HRESULT, (HRESULT)0x8007000E);
CONSTANT(MF_E_NOTACCEPTING, HRESULT, (HRESULT)0xC00D36B5);
CONSTANT(MF_E_TRANSFORM_STREAM_CHANGE, HRESULT, (HRESULT)0xC00D6D61);
CONSTANT(MF_E_TRANSFORM_NEED_MORE_INPUT, HRESULT, (HRESULT)0xC00D6D72);
CONSTANT(MFT_ENUM_FLAG_SYNCMFT, UINT32, 1u);
CONSTANT(MFT_ENUM_FLAG_SORTANDFILTER, UINT32, 0x40u);
CONSTANT(MFT_MESSAGE_COMMAND_FLUSH, int, 0);
CONSTANT(MFT_MESSAGE_COMMAND_DRAIN, int, 1);
CONSTANT(MFT_MESSAGE_SET_D3D_MANAGER, int, 2);
CONSTANT(MFT_MESSAGE_NOTIFY_BEGIN_STREAMING, int, 0x10000000);
CONSTANT(MFT_MESSAGE_NOTIFY_START_OF_STREAM, int, 0x10000003);
CONSTANT(MFT_MESSAGE_NOTIFY_END_OF_STREAM, int, 0x10000002);
CONSTANT(MFVideoInterlace_Progressive, UINT32, 2u);
CONSTANT(MFNominalRange_0_255, UINT32, 1u);
CONSTANT(MFNominalRange_16_235, UINT32, 2u);
CONSTANT(MFVideoTransferMatrix_BT709, UINT32, 1u);
CONSTANT(MFVideoTransferMatrix_BT601, UINT32, 2u);
CONSTANT(MFVideoTransferMatrix_BT2020_10, UINT32, 4u);
CONSTANT(eAVEncH264VProfile_High, UINT32, 100u);
CONSTANT(eAVEncCommonRateControlMode_UnconstrainedVBR, UINT32, 2u);
CONSTANT(VT_BOOL, WORD, 11);
CONSTANT(VT_UI4, WORD, 19);
CONSTANT(MFVideoInterlace_MixedInterlaceOrProgressive, UINT32, 7u);
CONSTANT(D3D11_SDK_VERSION, UINT, 7u);
CONSTANT(D3D11_CREATE_DEVICE_VIDEO_SUPPORT, UINT, 0x800u);
CONSTANT(D3D_DRIVER_TYPE_UNKNOWN, int, 0);
CONSTANT(D3D_DRIVER_TYPE_HARDWARE, int, 1);
CONSTANT(D3D11_BIND_SHADER_RESOURCE, UINT, 8u);
CONSTANT(D3D11_BIND_RENDER_TARGET, UINT, 0x20u);
CONSTANT(D3D11_SRV_DIMENSION_TEXTURE2D, int, 4);
CONSTANT(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST, int, 4);
CONSTANT(D3D11_USAGE_DEFAULT, UINT, 0u);
CONSTANT(D3D11_USAGE_STAGING, UINT, 3u);
CONSTANT(D3D11_CPU_ACCESS_READ, UINT, 0x20000u);
CONSTANT(D3D11_RESOURCE_MISC_SHARED, UINT, 2u);
CONSTANT(D3D11_RESOURCE_MISC_SHARED_NTHANDLE, UINT, 0x800u);
CONSTANT(D3D11_MAP_READ, int, 1);
CONSTANT(D3D11_QUERY_EVENT, int, 0);
CONSTANT(DXGI_FORMAT_R16G16_UNORM, UINT, 35u);
CONSTANT(DXGI_FORMAT_R8G8_UNORM, UINT, 49u);
CONSTANT(DXGI_FORMAT_R16_UNORM, UINT, 56u);
CONSTANT(DXGI_FORMAT_R8_UNORM, UINT, 61u);
CONSTANT(DXGI_FORMAT_NV12, UINT, 103u);
CONSTANT(DXGI_FORMAT_P010, UINT, 104u);
CONSTANT(DXGI_SHARED_RESOURCE_READ, DWORD, 0x80000000u);
