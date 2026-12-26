# Platform

The platform layer of the [Vixen](https://github.com/Rikarin/Vixen) port to
[Sable](https://github.com/Rikarin/Sable): windows, input devices, the
graphics interface and its backends, audio devices and XR.

It is a Sable workspace of one interface package and one package per
backend, so that a consumer builds only what it uses: a headless test never
links Vulkan, and a web build never links Win32. Every backend depends on the
interface package and, where its API's binding is a package of its own (as
`vulkan` is), on that, and on nothing else in this repository; the interface
package depends on nothing but the Sable toolchain.

It is being ported from Vixen's `Platform/` and the interfaces in its `Core/`
(`Vixen.Platform`, `Vixen.Graphics`, `Vixen.Graphics.RenderGraph`), about
104,000 lines of C# with their tests (Vixen's golden-image tests excluded). Each API is called from Sable through C
([Rikarin/Sable#314](https://github.com/Rikarin/Sable/issues/314)), not
through Silk.NET. Tracked upstream as Sable
[#360](https://github.com/Rikarin/Sable/issues/360), part of the port plan in
[#328](https://github.com/Rikarin/Sable/issues/328).

## Status

Every package below is ported from Vixen, new, or a generated binding, with
its tests; the last column says where each has been run and where it has not.
[#1](https://github.com/SableLang/Platform/issues/1) tracks what is left of
the port, package by package, and lists what is waiting on Sable.

## The packages

| Package | Modules | What it is | Ported from | |
|---|---|---|---|---|
| `platform` | `Platform` | windows, events, input devices, displays, clipboard, dialogs, trash, recent items, appearance, lifecycle | `Vixen.Platform` (4.0k lines) | ported |
| | `Platform.Graphics` | the graphics interface | `Vixen.Graphics` (5.5k) | ported |
| | `Platform.Graphics.RenderGraph` | passes, barriers, queue scheduling, transient aliasing | `Vixen.Graphics.RenderGraph` (3.2k) | ported |
| | `Platform.Graphics.Testing` | the checks every graphics backend's tests run against the interface: a texture sent up and read back in the copy layout, destroyed or not before the submit (`TextureCopyRoundTrip`), the picture the conventions make (`PictureConventions`), numbers out of range (`NumbersOutOfRange`), how frames are counted (`FrameCounting`), what a rasterizer may ask of a device without it (`RasterizerFeatures`), part of a buffer cleared (`BufferClear`), and frames drawn with no window (`OffscreenFrames`) | none: Vixen's backends each wrote their own | new |
| | `Platform.Audio` | an audio backend, its outputs and microphones, their formats and which channel is which speaker, and the source an output pulls from | the seam under `Vixen.Audio` (its `Devices/`, `AudioFormat`, `AudioRingBuffer`, `SpeakerLayout`) | ported |
| | `Platform.Audio.Streams`, `.Testing` | an audio backend over a system whose devices are blocking streams: the thread that renders and writes, the one that reads into a ring, and the seam the system is behind | — | new |
| | `Platform.Xr` | an XR system and session, its state, views, poses and swapchains, and tracked-controller actions | the engine-free part of `Vixen.Xr` (1.2k) | ported |
| | `Platform.Native` | finding and opening the system libraries the backends call, or saying what to install | `Vixen.Platform.Native` (0.4k) | ported |
| | `Platform.Terminal`, `.Testing` | a terminal a program takes over and gives back: its bytes, its size, being resized, suspended and lent; and a fake one for tests | none: Vixen has no terminal | new |
| `platform-headless` | `Platform.Headless` | no operating system: what tests run on | `Vixen.Platform.Headless` (1.1k) | ported |
| `graphics-null` | `Platform.Graphics.Null`, `.Testing` | no GPU: every command recorded, and assertions over the record | `Vixen.Graphics.Null` (2.1k), `Vixen.Testing`'s `RecordingBackend` | ported |
| `platform-desktop` | `Platform.Desktop` | windows and input on macOS, Linux and Windows through SDL 3, each system's accent, palette, accessibility settings and power, and its trash, file manager, recent items and notifications | `Vixen.Platform.Desktop`, `.Windows`, `.Linux`, `.MacOS` (8.4k) | ported (its live windows required in CI on Linux under Xvfb and weston, on macOS and on Windows) |
| `platform-terminal` | `Platform.Terminal.System` | the terminal a program runs in, on termios and signals (macOS, Linux) and the console's API (Windows), and pseudoterminals | none | new (macOS run, and Linux in CI; running a program with a pseudoterminal as its controlling terminal, or in one on Windows at all, on [Rikarin/Sable#959](https://github.com/Rikarin/Sable/issues/959)) |
| `platform-clipboard` | `Platform.SystemClipboard` | the system's clipboard, text alone, for a program with no window and without SDL: called directly on macOS and Windows, and through `wl-clipboard`, `xclip` or `xsel` on Linux and PowerShell on WSL | none: Vixen's is SDL's | new (macOS run; Windows and X11 in CI; Wayland and WSL not run) |
| `platform-web` | `Platform.Web`, `.Testing` | the browser: a canvas as the window, the DOM's keyboard, mouse, touch and gamepads as the platform's events, the page's visibility as the lifecycle, `requestAnimationFrame` as the frame loop, and its notifications; everything above its seam to JavaScript (`WebHost`) tested on a fake, the JavaScript (`www/platform-web.js`) under Node, and `BrowserWebHost`, the seam over it in a `wasm32-browser` build, in headless Chromium | `Vixen.Platform.Web` (4.8k) | ported (`examples/web-canvas` run in headless Chromium in CI; `BrowserWebHost`'s own tests by `sable test --target wasm32-browser`, under Node) |
| `platform-android` | `Platform.Android`, `.Testing` | an Android phone: a `NativeActivity`'s window as the surface, its touches, keys and on-screen keyboard as the platform's events, and the activity's lifecycle, through the NDK and JNI; everything above its seam to the system (`AndroidHost`) tested on a fake | `Vixen.Platform.Android` (1.5k) | ported (`examples/mobile-window` run on an arm64 emulator of Android 16; no phone run; no composed text, pickers or message boxes, each of which needs a Java class, and no notifications) |
| `platform-ios` | `Platform.iOS`, `.Testing` | an iPhone or iPad: a UIKit window with a Metal layer as the surface, its touches, keys and typed text as the platform's events, the scene's lifecycle, message boxes, file pickers and notifications; everything above its seam to the system (`IosHost`) tested on a fake | `Vixen.Platform.iOS` (1.5k) | ported (`examples/mobile-window` run on a simulator of iOS 26; no phone run) |
| `graphics-vulkan` | `Platform.Graphics.Vulkan`, `.Testing` | Vulkan, and MoltenVK on Apple; its tests required on lavapipe in CI, on Linux and Windows | `Vixen.Graphics.Vulkan` (10.3k) | ported (Linux and Windows on lavapipe and macOS on MoltenVK run) |
| `vulkan` | `Vulkan` | Vulkan's C API, generated by `sable bindgen` from Vulkan-Headers v1.4.363 | Rikarin/Sable's `examples/vulkan` | generated |
| `graphics-opengl` | `Platform.Graphics.OpenGL`, `.Testing` | OpenGL 4.5 core and OpenGL ES 3.0 and 3.2, on a window's context or one EGL makes offscreen; its tests required on llvmpipe in CI | `Vixen.Graphics.OpenGL` (9.4k) | ported (Linux on llvmpipe run; on macOS, whose OpenGL stops at 4.1 and which has no EGL, only the tests against a recorder; Windows, Android and WebGL2 not run) |
| `opengl` | `OpenGL`, `OpenGL.EGL` | OpenGL's and EGL's C APIs, generated by `sable bindgen` from Khronos' `glcorearb.h` and `egl.h` (OpenGL-Registry 6af574a, EGL-Registry aa39a34) | Khronos' headers | generated |
| `graphics-metal` | `Platform.Graphics.Metal`, `.Testing` | Metal, in place of `graphics-vulkan` over MoltenVK on a Mac; shaders in the Metal Shading Language, to the layout `MetalBindings` fixes; macOS 15 and up; its tests required in CI, under Metal's API validation | — | new (Apple silicon and CI's virtual GPU run; no Intel Mac run) |
| `metal` | `Metal` | Metal's Objective-C API, generated by `sable bindgen --objc` from the macOS SDK | — | generated |
| `user-notifications` | `UserNotifications` | the notification center of macOS and iOS (`UNUserNotificationCenter`), which `platform-desktop` and `platform-ios` post through | — | new |
| `graphics-webgpu` | `Platform.Graphics.WebGPU`, `.Testing` | WebGPU on wgpu-native (Metal, Vulkan, D3D12); its tests required on lavapipe in CI | `Vixen.Graphics.WebGPU` (8.3k) | ported (macOS on Metal run; Linux on lavapipe in CI; Windows not run; a browser's is `graphics-webgpu-browser`) |
| `graphics-webgpu-browser` | `Platform.Graphics.WebGPU.Browser`, `.Testing` | the browser's WebGPU: `graphics-webgpu` over a page's `navigator.gpu`, a frame's calls handed to JavaScript together; no reading back, as a page cannot wait | `Vixen.Graphics.WebGPU.Browser` | ported (a triangle in headless Chrome, on SwiftShader, in CI) |
| `webgpu` | `WebGPU` | WebGPU's C API, generated by `sable bindgen` from wgpu-native v29.0.1.1's `webgpu.h` and `wgpu.h` | — | generated |
| `audio-null` | `Platform.Audio.Null` | no sound card: an output a test pumps, frame by frame, and a microphone it pushes into | `Vixen.Audio`'s `NullAudioBackend` (0.3k) | ported |
| `audio-alsa` | `Platform.Audio.Alsa`, `.Testing` | Linux's own audio, with nothing to install on a desktop: ALSA's library, opened as the program runs and called through a binding generated by `sable bindgen`; outputs and microphones by their cards' names, and whatever PipeWire or PulseAudio makes the default | — | new (run in CI on ALSA's `null` device; not with a sound card) |
| `audio-audioqueue` | `Platform.Audio.AudioQueue`, `.Testing` | macOS's and iOS's own audio, with nothing to install: Audio Queue Services, opened as the program runs and called through a binding generated by `sable bindgen` from the SDK; a Mac's outputs and microphones by id, and the route iOS chose | — | new (macOS run on three outputs and a microphone, not listened to; iOS not run) |
| `audio-openal` | `Platform.Audio.OpenAL`, `.Testing` | OpenAL Soft, opened as the program runs and called through a binding generated by `sable bindgen` from its 1.25.2 headers; playback, capture, and a loopback device that runs without a sound card, required in CI | `Vixen.Audio.Backend.OpenAL` (0.9k) | ported (macOS run with a sound card and a microphone; Linux and Windows on its loopback device in CI, and Windows on its null output; neither with a sound card or a microphone) |
| `audio-webaudio` | `Platform.Audio.WebAudio`, `.Testing` | the browser's audio: a queue of blocks scheduled on an `AudioContext`, at the rate the browser grants and silent until the person touches the page, and a microphone through `getUserMedia`; everything above its seam to JavaScript (`WebAudioHost`) tested on a fake, the JavaScript (`www/web-audio.js`) under Node, and `BrowserWebAudioHost`, the seam over it in a `wasm32-browser` build, in headless Chromium | `Vixen.Audio.Backend.WebAudio` (1.1k) | ported (`examples/web-audio` run in headless Chromium in CI; no other browser run) |
| `audio-wasapi` | `Platform.Audio.Wasapi` | Windows' own audio, with nothing to install: WASAPI's shared streams, called through a binding generated by `sable bindgen`; outputs and microphones by the names the settings give them | — | new (listed in CI; not run with a sound card) |
| `xr-null` | `Platform.Xr.Null` | no runtime: a simulated headset, which `Platform.Xr`'s session is tested on | `Vixen.Xr`'s `NullXrBackend` (0.4k) | ported |
| `xr-openxr` | `Platform.Xr.OpenXR`, `.Testing` | OpenXR; its failure paths tested on a fake runtime (`FakeOpenXr`), its live tests run headless (`XR_MND_headless`) on Monado in CI, and `examples/xr-vulkan` draws into its swapchains through graphics-vulkan's `VulkanXrImageImporter` there | `Vixen.Xr.OpenXR` (2.0k) | ported (Monado's simulated headset run in CI; no real headset run; see #15) |
| `openxr` | `OpenXR` | OpenXR's C API, generated by `sable bindgen` from OpenXR-SDK 1.1.65 | | generated |
| `platform-ui` | `Platform.Ui` | the window host for [Anbu](https://github.com/SableLang/Anbu): the platform's events into Anbu's input, and a frame loop drawing a document on the GPU (through `Platform.Graphics`, on a device the application gives it) or with Anbu's software back end | `Vixen.Platform.Ui`, `Vixen.Ui.Desktop` without its renderer (4.1k) | ported, a window for each surface a document asks for; the system's accent color and palette are not taken yet (its live windows required in CI on Linux under Xvfb and weston, on macOS and on Windows) |
| `platform-ui-desktop` | `Platform.Ui.Desktop` | an Anbu application on macOS, Linux and Windows with one call: `platform-ui` on `platform-desktop`, drawn through `graphics-metal` on macOS and `graphics-vulkan` elsewhere, or by software where there is neither | what `Vixen.Ui.Desktop`'s `UiApplication` made for itself | new (its live windows required in CI on macOS and on Linux under Xvfb; Windows not run) |

What is in Vixen's `Platform/` and is **not** ported here: the golden-image
tests (`Vixen.Graphics.Golden.Tests`, 47k lines) and the GPU tests of Raven
and VFX, which test the renderer and go with it to vixen-engine; the mixer,
spatial audio and ECS systems of `Vixen.Audio`, and the components of
`Vixen.Xr`, which depend on the engine and go there too; `Vixen.Audio`'s
signal processing (`Dsp/`) and decoders and streaming (`Streaming/`, but for
its ring buffer), which go with the mixer that uses them; and `Vixen.Input`,
the engine's input management (action maps, bindings, rebinding), which is
the engine's own. Of `Core/Vixen.App.Hosting` only the `FrameLimiter` is
here, in `platform`, and `platform-ui` paces its loop with it.

Nothing here depends on Anbu except `platform-ui`, its window host, which
translates the platform's events into `Anbu.Input`'s, and
`platform-ui-desktop`, through it. `platform-ui` depends on no backend:
`UiApplication.run` is given the platform it runs on, so a UI builds only the
backend its program names. `platform-ui-desktop` names them for a desktop
application, whose `main` is then its options and `DesktopUiApplication.run`.

## Building

The toolchain version is pinned in `sable-toolchain`.

```bash
sable fmt --check
```

```bash
sable check
```

```bash
sable test --doc
```

Each covers every member from the root. `--doc` runs the tests and the doc
examples; `sable test` alone leaves the examples out. It says at the end how
each member did.

`graphics-vulkan`'s tests need a Vulkan loader and driver, and skip with the
reason without one (`PLATFORM_REQUIRE_VULKAN=1` makes that a failure, as the
CI jobs on lavapipe do). They run under the Khronos validation layer
wherever it is installed, and fail on anything it says. On macOS, Homebrew's
`vulkan-loader`, `molten-vk` and `vulkan-validationlayers` will do, with
`VK_LAYER_PATH` pointed at a copy of the layer's manifest that loads
(`tools/vulkan-layer-path.sh` says why):

```bash
export VK_LAYER_PATH="$(tools/vulkan-layer-path.sh)" VK_LAYER_MESSAGE_ID_FILTER=WARNING-CreateDevice-extension-not-found
```

The filter is for the layer from 1.4.370 on, which does not know an extension
MoltenVK requires (CONTRIBUTING.md).

`graphics-metal`'s tests need a Mac with macOS 15 or later and a GPU of the
Mac 2 or Common 3 family, and nothing installed; elsewhere they skip with the
reason (`PLATFORM_REQUIRE_METAL=1` makes that a failure, as the CI job does).
They turn Metal's API validation on themselves and fail on anything it says.
`MTL_SHADER_VALIDATION=1 sable test` checks the shaders as well.

`graphics-opengl`'s tests of its translation run everywhere, against a
recorder of the GL calls. Its tests on a driver need EGL (Mesa's, on Linux:
`apt install libegl1 libegl-mesa0 libgl1-mesa-dri libgles2`), make their
contexts offscreen on Mesa's surfaceless platform, and skip with the reason
without one (`PLATFORM_REQUIRE_OPENGL=1` makes that a failure, as the CI job on
llvmpipe does). macOS has no EGL, and its OpenGL stops at 4.1, below the 4.5
this backend needs for `glClipControl`, so only the recorder's tests run there.
The GLSL ES the translator writes is checked by `glslangValidator` where it is
installed (`brew install glslang`, `apt install glslang-tools`).

`graphics-webgpu`'s tests that need wgpu-native skip with the reason without
it (`PLATFORM_REQUIRE_WEBGPU=1` makes that a failure, as the CI job on
lavapipe does); the rest run on a recording fake everywhere. On macOS,
`brew install wgpu-native`; elsewhere, a release from
github.com/gfx-rs/wgpu-native, with `PLATFORM_WEBGPU_PATH` naming the
directory that holds the library.

`audio-audioqueue`'s run on a fake of the system everywhere, and on a Mac with an
output play silence on each; the one that hears a microphone skips unless the
program may.

`audio-alsa`'s run on ALSA's `null` device, and need its library (`apt install libasound2t64`), and skip with
the reason without it (`PLATFORM_REQUIRE_ALSA=1` makes that a failure, as the CI
job that installs it does).

`audio-openal`'s tests need OpenAL Soft (`brew install openal-soft`, `apt
install libopenal1`), and skip with the reason without it
(`PLATFORM_REQUIRE_OPENAL=1` makes that a failure, as the CI jobs that install
it do). Most run on its loopback device, which needs no sound card; those of
the default device and the microphone skip where there is none, and play
silence where there is.

`platform-terminal`'s tests run themselves again in a pseudoterminal, and skip
with the reason where there is none; on Windows two of them share the console
the tests are run in, if there is one. `platform-clipboard`'s use a pasteboard of
their own on macOS; the test of the real clipboard, the only one there is on
Linux and Windows, runs with `PLATFORM_REQUIRE_CLIPBOARD=1` alone, as CI's jobs
with a clipboard set it, and puts back the text that was there.

`platform-web`'s Sable tests run on a fake of the page everywhere. Its JavaScript
half has tests of its own, run under Node (`node --test
packages/platform-web/tests/js/*.test.mjs`), which also check that the script and the
Sable agree on the record, the event kinds, the key table, every `WebHost`
call and every function `BrowserWebHost` imports. `BrowserWebHost` itself is
compiled for `wasm32-browser` alone, and runs in a page: `examples/web-canvas`,
built for the browser, is loaded in headless Chromium by
`packages/platform-web/tests/js/browser-page.mjs`, which checks that the canvas
was drawn and that a click, one over the hidden text field too, and a key
reached the program. The build needs
wasi-libc's sysroot (wasi-sdk's, through `WASI_SDK_PATH`), and the script
Chromium (`CHROME`, or `google-chrome` on the path).

`audio-webaudio` is tested the same three ways: its Sable tests on a fake of the
page; its JavaScript under Node (`node --test
packages/audio-webaudio/tests/js/*.test.mjs`), against a stub of Web Audio whose
clocks a test moves; and `examples/web-audio`, built for the browser, in headless
Chromium by `packages/audio-webaudio/tests/js/browser-audio-page.mjs`. That one
checks what reaches the `AudioContext`: that nothing does before a click, that
the program's tone does after it, sample for sample and without a break, that a
suspended context is resumed, that the microphone is heard (Chromium's made-up
one), and again after a close, and that closing lets it all go. It needs no sound card and no microphone.

`graphics-webgpu-browser` likewise: its Sable tests on a fake of the page, which
hold each call to the bytes it writes; its JavaScript under Node (`node --test
packages/graphics-webgpu-browser/tests/js/*.test.mjs`), against a stub of WebGPU,
on those same bytes; and `examples/web-gpu`, built for the browser, in headless
Chromium by `packages/graphics-webgpu-browser/tests/js/browser-gpu-page.mjs`,
which reads the triangle from the canvas, at one size and another. The adapter
is SwiftShader on Linux; elsewhere it is the machine's.

`xr-openxr`'s live tests need an OpenXR loader and runtime, and skip with the
reason without one (`PLATFORM_REQUIRE_OPENXR=1` makes that a failure, as the CI
job that runs Monado's simulated headset does). So does `examples/xr-vulkan`,
where XR and Vulkan meet: a graphics-vulkan device made for the runtime, each
eye's swapchain image cleared and read back, and frames submitted (`cd
examples/xr-vulkan && sable test`, or `sable run`). It is not a member of the
workspace, because no backend may depend on another; CI's openxr job runs it.

`examples/vulkan-window` is where a desktop window and Vulkan meet, in the
same way: a graphics-vulkan device made for a platform-desktop window's
surface, its swapchain cleared, presented and resized with the window (`cd
examples/vulkan-window && sable test`, or `sable run`). CI's Vulkan job on
Windows runs it.

`examples/metal-window` is the swap of one for the other: a triangle turning in
a window, on Metal or on Vulkan, with the one file that differs between them.
Its test draws the triangle with both and compares the pictures, and presents a
window through Metal (`cd examples/metal-window && sable test`, or `sable run
-- --vulkan`). CI's Metal job runs it, and its MoltenVK job, which has both, the
comparison.

The other examples are for checking by hand what a test cannot:
`examples/mobile-window` is one application on both phones: a window that fills
with a color at each touch and says each event it is given.
`examples/mobile-window/android/run.sh` builds its APK and runs it on the
emulator or phone `adb` lists (it needs the Android SDK with an NDK, and a
JDK), and `examples/mobile-window/ios/run.sh` its `.app` on the booted
simulator (it needs Xcode). With `--check` each also touches it, types at it,
puts it away and brings it back, and fails unless it said it was told, which
is what CI's android and ios jobs run.

`examples/desktop-window` prints every event the desktop reports but the
pointer's moves, and
`examples/ui-window` shows an Anbu document in a desktop window (`cd
examples/ui-window && sable run`). The examples are not members, so the root's
`sable fmt` and `sable check` skip them; CI's test job runs both in each
example's directory, and fails if a git dependency is pinned to two commits
across the manifests (`tools/pins.sh`, which keeps `ui-window`'s Anbu the one
`platform-ui` is built against); its display job runs `ui-window` for a few
frames.

## What is waiting on Sable

What a gap in the toolchain holds up is an issue here, noting the workaround
and where it is used, so it can be taken out when the gap closes: those
labeled [`blocked: sable`](https://github.com/SableLang/Platform/labels/blocked%3A%20sable).

## License

Apache-2.0, as Vixen is.
