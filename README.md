# Platform

The platform layer of the [Vixen](https://github.com/Rikarin/Vixen) port to
[Sable](https://github.com/Rikarin/Sable): windows, input devices, the
graphics interface and its backends, audio devices and XR.

It is a Sable workspace of one interface package and one package per
backend, so that a consumer builds only what it uses: a headless test never
links Vulkan, and a web build never links Win32. Every backend depends on the
interface package and on nothing else in this repository; the interface
package depends on nothing but the Sable toolchain.

It is being ported from Vixen's `Platform/` and the interfaces in its `Core/`
(`Vixen.Platform`, `Vixen.Graphics`, `Vixen.Graphics.RenderGraph`), about
104,000 lines of C# with their tests (Vixen's golden-image tests excluded). Each API is called from Sable through C
([Rikarin/Sable#314](https://github.com/Rikarin/Sable/issues/314)), not
through Silk.NET. Tracked upstream as Sable
[#360](https://github.com/Rikarin/Sable/issues/360), part of the port plan in
[#328](https://github.com/Rikarin/Sable/issues/328).

## Status

The `Platform` module and the headless backend are ported, with their
tests: windows, events, input, displays, the clipboard, dialogs, appearance
and the lifecycle, and the platform every test runs on. The rest of the
interface package is seeded, and the other backends are empty packages or
planned. [#1](https://github.com/SableLang/Platform/issues/1) tracks the
The workspace, and the graphics interface (`Platform.Graphics`), are in;
The workspace, the graphics interface (`Platform.Graphics`) and its Null backend are in;
The workspace, the graphics interface (`Platform.Graphics`), its render graph and its Null backend are in;
the rest of the interface package and the backends are being ported. [#1](https://github.com/SableLang/Platform/issues/1) tracks the
The `Platform` module and the headless backend, the graphics interface
(`Platform.Graphics`), its render graph and its Null backend are ported, with
their tests. The rest of the interface package is seeded, and the other
backends are empty packages or planned. [#1](https://github.com/SableLang/Platform/issues/1) tracks the
work package by package, in the order it has to happen, and lists what is
waiting on Sable.

## The packages

| Package | Modules | What it is | Ported from | |
|---|---|---|---|---|
| `platform` | `Platform` | windows, events, input devices, displays, clipboard, dialogs, appearance, lifecycle | `Vixen.Platform` (4.0k lines) | ported |
| | `Platform.Graphics` | the graphics interface | `Vixen.Graphics` (5.5k) | ported |
| | `Platform.Graphics.RenderGraph` | passes, barriers, queue scheduling, transient aliasing | `Vixen.Graphics.RenderGraph` (3.2k) | ported |
| | `Platform.Audio` | an audio device and its streams | the seam under `Vixen.Audio` | index |
| | `Platform.Xr` | an XR session, its views and swapchains | the engine-free part of `Vixen.Xr` | index |
| | `Platform.Native` | finding and opening the system libraries the backends call, or saying what to install | `Vixen.Platform.Native` (0.4k) | ported |
| `platform-headless` | `Platform.Headless` | no operating system: what tests run on | `Vixen.Platform.Headless` (1.1k) | ported |
| `graphics-null` | `Platform.Graphics.Null`, `.Testing` | no GPU: every command recorded, and assertions over the record | `Vixen.Graphics.Null` (2.1k), `Vixen.Testing`'s `RecordingBackend` | ported |
| `platform-desktop` | `Platform.Desktop` | windows and input on macOS, Linux and Windows | `Vixen.Platform.Desktop`, `.Windows`, `.Linux`, `.MacOS` (8.4k) | planned |
| `platform-web` | `Platform.Web` | the browser | `Vixen.Platform.Web` (4.8k) | planned |
| `platform-android`, `platform-ios` | `Platform.Android`, `Platform.iOS` | phones | `Vixen.Platform.Android`, `.iOS` (3.1k) | planned |
| `graphics-vulkan` | `Platform.Graphics.Vulkan` | Vulkan, and MoltenVK on Apple | `Vixen.Graphics.Vulkan` (10.3k) | planned |
| `graphics-opengl` | `Platform.Graphics.OpenGL` | OpenGL and GLES | `Vixen.Graphics.OpenGL` (9.4k) | planned |
| `graphics-webgpu` | `Platform.Graphics.WebGPU` | WebGPU, native and in the browser | `Vixen.Graphics.WebGPU`, `.Browser` (9.7k) | planned |
| `audio-openal`, `audio-webaudio` | `Platform.Audio.OpenAL`, `.WebAudio` | audio devices | `Vixen.Audio.Backend.*` (1.4k) | planned |
| `xr-openxr` | `Platform.Xr.OpenXR` | OpenXR | `Vixen.Xr.OpenXR` (2.0k) | planned |
| `platform-ui` | `Platform.Ui` | the window host for [Anbu](https://github.com/SableLang/Anbu) | `Vixen.Platform.Ui`, `Vixen.Ui.Desktop` without its renderer (4.1k) | planned |

What is in Vixen's `Platform/` and is **not** ported here: the golden-image
tests (`Vixen.Graphics.Golden.Tests`, 47k lines) and the GPU tests of Raven
and VFX, which test the renderer and go with it to vixen-engine; the mixer,
spatial audio and ECS systems of `Vixen.Audio`, and the components of
`Vixen.Xr`, which depend on the engine and go there too; and `Vixen.Input`,
the engine's input management (action maps, bindings, rebinding), which is
the engine's own.

Nothing here depends on Anbu except `platform-ui`, its window host, which
translates the platform's events into `Anbu.Input`'s.

## Building

The toolchain version is pinned in `sable-toolchain`.

```bash
sable fmt --check
```

```bash
sable check
```

```bash
tools/each.sh test
```

```bash
tools/each.sh test --doc
```

`sable check` and `sable fmt` cover every member from the root; the tests
are run member by member, which is what `tools/each.sh` does. A library
package is run in three modes, which CI does: the default,
`SABLE_GENERICS=unspecialised`, and `SABLE_CHECK_SHARED=1`.

## What is waiting on Sable

Some of the port cannot be finished until the toolchain catches up
(Objective-C and JNI calls, the phone targets, a Windows release). Each is an
issue here, noting the workaround and where it is used, so it can be taken
out when the gap closes. See the `blocked: sable` label.

## Licence

Apache-2.0, as Vixen is.
