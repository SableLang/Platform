# Contributing to Platform

## The layout

| Where | What |
|---|---|
| `workspace.sb` | the workspace: every directory under `packages/` is a member |
| `sable-toolchain` | the toolchain version this repository is built with |
| `packages/<package>/package.sb` | a package's manifest: its modules and their tiers |
| `packages/<package>/src/lib.sb` | the package's root module index: its comment, and no declarations |
| `packages/<package>/src/<Module>/<Module>.sb` | another module's index |
| `packages/<package>/src/<Module>/<Type>.sb` | one file per type, named after it |
| `packages/<package>/tests/<Type>Tests.sb` | one per type, its module `<Type>Tests` |
| `tools/skips.sh` | fails a CI job on a test skipped for a reason it does not allow |
| `tools/spelling.sh` | finds British spellings (`tools/spelling.txt`), but for the names from outside in `tools/spelling-exceptions.txt`; `--fix` writes the US ones |
| `tools/pins.sh` | fails if a git dependency is pinned to two commits across `packages/` and `examples/` |
| `tools/ui-shaders.sh` | compiles `platform-ui`'s shaders for each backend, with [Raven](https://github.com/SableLang/Raven), after a change to them |
| `tools/vulkan-layer-path.sh` | a `VK_LAYER_PATH` under which Homebrew's validation layer loads, on macOS |

A module's directory is the part of its name after the package's root
module, dots and all: in `platform`, `Platform.Graphics.RenderGraph` is
`src/Graphics.RenderGraph/`. Its index file is named after the last segment
of the module's name, `<Segment>.sb`, unless the module has a type of that
name: then the type keeps `<Type>.sb` and the index is `<Segment>Module.sb`,
as `src/Graphics.RenderGraph/RenderGraphModule.sb` is beside the
`RenderGraph` class's `RenderGraph.sb`.

**One public type per file, named after it** — see [AGENTS.md](AGENTS.md).

## The commands

```bash
sable fmt --check
```

```bash
sable check
```

```bash
sable test --doc --affected origin/master
```

`--affected origin/master` runs only the tests and doc examples a change
since master can reach (`--list` says which and why); a pull request's CI
runs the same, and master's CI runs every test.

On macOS, graphics-vulkan's tests load Homebrew's validation layer only with
`export VK_LAYER_PATH="$(tools/vulkan-layer-path.sh)"` first. With Homebrew's
layer 1.4.370 or later, also
`export VK_LAYER_MESSAGE_ID_FILTER=WARNING-CreateDevice-extension-not-found`:
it does not know `VK_KHR_portability_subset`, which MoltenVK requires, and the
tests fail on any warning.

## What each package's tests need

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

The filter is for the layer from 1.4.370 on, as above.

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
`platform-ui`'s tests of its back end on WebGPU skip likewise.

`audio-audioqueue`'s run on a fake of the system everywhere, and on a Mac with an
output play silence on each; the one that hears a microphone skips unless the
program may.

`video-videotoolbox`'s decode clips of our own on a Mac
(`Platform.Video.Testing`), those of a codec it has no decoder for skipped,
encode pictures made up and decode them again, in memory and drawn with Metal, and
`video-mediafoundation`'s the same on Windows, where a GPU decodes them; its
pictures are also sampled with Vulkan. CI's Windows machine has no such GPU, so
the rest of its tests are on a Windows of their own (`PlayedWindows`), and run
everywhere. Windows' own encoder needs no GPU and runs there; its packets are
decoded only where a GPU does. `tools/win32-guids.sh` compares the GUIDs written in Sable with the
SDK's on Windows.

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
`platform-windows`'s use a window station of their own, which has a clipboard of
its own. Its test of a word learned, `platform-macos`'s and `platform-linux`'s run with
`PLATFORM_REQUIRE_SPELLING=1` alone, as the word stays in the user's dictionary.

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
which reads the triangle from the canvas, at one size and another. The same script runs
`examples/web-ui`, an Anbu document that `platform-ui` draws in the page. That needs a
GPU, so CI runs it on macOS.

`xr-openxr`'s live tests need an OpenXR loader and runtime, and skip with the
reason without one (`PLATFORM_REQUIRE_OPENXR=1` makes that a failure, as the CI
job that runs Monado's simulated headset does). So does `examples/xr-vulkan`,
where XR and Vulkan meet: a graphics-vulkan device made for the runtime, each
eye's swapchain image cleared and read back, and frames submitted (`cd
examples/xr-vulkan && sable test`, or `sable run`). It is not a member of the
workspace, because no backend may depend on another; CI's openxr job runs it.

`examples/vulkan-window` is where a desktop window and Vulkan meet, in the
same way: a graphics-vulkan device made for a desktop window's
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

## Adding a backend

1. Make `packages/<name>/` with a `package.sb` that depends on
   `.path("platform", "../platform")` and on nothing else here.
2. Give it a root module `Platform.<Area>.<Backend>` with an index file
   `src/lib.sb` holding the module's comment and no declarations.
3. Generate its C binding with `sable bindgen`, and keep the script that
   generated it beside it, with the headers' version pinned. The script takes
   `check` (`tools/check-generated.sh`), which CI's `bindings` job runs for
   headers that can be fetched or are the package's own. A binding big
   enough to be worth sharing (Vulkan's) is a package of its own,
   `packages/<api>`, that the backend depends on; a small one lives in the
   backend.
4. Its tests `skip(if:)` with the reason where the runner has no driver or
   display.
5. Run the checks every backend shares: `Platform.Graphics.Testing`'s for
   graphics, `Platform.Audio.Streams` and its `.Testing` for audio over
   blocking streams, and `Platform.Video.Testing`'s `DecoderPromises` and
   `EncoderPromises` for video.
6. Add a row to its table in [README.md](README.md): where it runs and what a
   user has to install. Say under "What has not been tried" what has not.

## What does not belong here

An engine's parts: a renderer, a shader compiler, an ECS, a virtual file system,
a mixer with its signal processing, sound and image decoders and spatial audio, and input
management (action maps, bindings, rebinding). They may depend on this
repository, never the other way ([AGENTS.md](AGENTS.md)).

## Before opening a pull request

- Names, messages, comments and text are in US spelling, and
  `tools/spelling.sh` finds nothing.
- `sable fmt --check` and `sable check` pass, and so do
  `sable test --doc --affected origin/master`, which runs the tests and the
  doc examples.
- Anything not run or not verified is said plainly in the description.
