# Platform

Windows, input, graphics, audio, video and XR for programs written in
[Sable](https://github.com/Rikarin/Sable), on macOS, Linux, Windows, iOS,
Android and the web.

- **One interface, many systems.** You write against `Platform`,
  `Platform.Graphics`, `Platform.Audio`, `Platform.Video` and `Platform.Xr`, and
  choose the backends when you create them.
- **You build only what you use.** Each backend is a package of its own: a web
  build never sees Win32, and a test needs no GPU.
- **Tests without hardware.** There is a window system with no screen, a
  graphics device with no GPU, a sound card with no sound and a simulated
  headset.
- **No engine.** Use it under a game, a tool or a user interface.

There is no release yet, and the API may change at any time. See
[what has been tried and what has not](#what-has-not-been-tried).

## Your first window

You need [Sable](https://github.com/Rikarin/Sable#install), at the version in
[sable-toolchain](sable-toolchain). A Mac needs nothing else, and
neither does Windows 10 or 11. Linux needs a desktop with Wayland, whose
libraries come with it; X11 is not supported.

Add the packages to your `package.sb`:

```sable
import Sable.Build

let manifest = Package {
    name: "my-window",
    version: "0.1.0",
    edition: 2027,
    targets: [
        .executable("my-window", path: "src/main.sb"),
    ],
    dependencies: [
        .git("platform", "https://github.com/SableLang/Platform", branch: "master"),
        .git("platform-desktop", "https://github.com/SableLang/Platform", branch: "master"),
    ],
}
```

`sable.lock` keeps you on the commit you started with until you run
`sable update`. Then, in `src/main.sb`:

```sable
module MyWindow

import Platform
import Platform.Desktop
import Sable.Concurrency
import Sable.Math.Geometry

fn main() throws {
    let platform = try DesktopPlatform.open()
    defer {
        platform.dispose()
    }

    let window = try platform.createWindow(WindowOptions(title: "Hello", size: Int2(800, 500), isVisible: true))
    var isRunning = true
    while isRunning {
        for event in platform.pumpEvents() {
            match event.kind {
                case .KeyDown                     => print("\(event.key) \(event.modifiers)")
                case .MouseButtonDown             => print("clicked at \(event.position.x), \(event.position.y)")
                case .WindowCloseRequested, .Quit => isRunning = false
                case _                            => { }
            }
        }

        Thread.sleep(.milliseconds(16))
    }

    window.dispose()
}
```

```bash
sable run
```

## A user interface

[Anbu](https://github.com/SableLang/Anbu) is a UI toolkit for Sable, with
elements, controls and CSS. `platform-ui-desktop` runs an Anbu application on
the desktop with one call. It draws with Metal on macOS and Vulkan elsewhere,
or in software where there is neither.

```sable
module MyUi

import Anbu
import Anbu.Controls
import Anbu.Input
import Platform.Ui
import Platform.Ui.Desktop
import Sable.Math.Geometry

fn main() -> Int {
    var options = UiApplicationOptions()
    options.title = "Hello"
    options.size = Int2(480, 240)
    options.styles = ["root { padding: 24px; row-gap: 16px; }"]
    options.content = { document in
        let button = Button(label: "Click me")
        let status = Element("status")
        var clicks = 0
        EventRouter.addHandler(ClickEvent.self, on: button) { _, _ in
            clicks += 1
            status.text = "Clicked \(clicks) times"
        }

        document.root.append(button)
        document.root.append(status)
    }

    return DesktopUiApplication.run(options)
}
```

It needs `platform-ui` and `platform-ui-desktop` from this repository, and
`anbu` at the same commit that
[platform-ui's package.sb](packages/platform-ui/package.sb) names.

## Sound

An output pulls its samples from a source you write:

```sable
module MyTone

import Platform.Audio
import Platform.Audio.OpenAL
import Sable.Concurrency
import Sable.Math

class Tone: AudioRenderSource {
    var format: AudioFormat = .stereo48k
    var frame: Int = 0

    fn prepare(_ format: AudioFormat, maxFrames: Int) {
        self.format = format
    }

    fn render(_ destination: inout F32[:], frameCount: Int) {
        for i in 0..<frameCount {
            let time = F32(frame) / F32(format.sampleRate)
            for channel in 0..<format.channels {
                destination[i * format.channels + channel] = 0.2 * F32.sin(time * 440 * 2 * .pi)
            }

            frame += 1
        }
    }
}

fn main() throws {
    let device = try OpenALBackend().openDevice()
    try device.start(Tone())
    Thread.sleep(.seconds(1))
    device.dispose()
}
```

This one needs `platform` and `audio-openal`. To use the system's own audio
instead, change the package and the backend you create.

## Choosing packages

Every program needs `platform`, which holds the interfaces. Add the backends for
the systems you run on. Where a library is missing, the error says what to
install.

### Windows and input

| Package | Runs on | You need |
|---|---|---|
| `platform-windows` | Windows 10 (1703) and later | nothing |
| `platform-wayland` | Linux desktops with Wayland | nothing: the libraries it opens come with the desktop, Pango for its message boxes among them; for spelling, Enchant and a dictionary: `apt install libenchant-2-2 hunspell-en-us` |
| `platform-macos` | macOS | nothing |
| `platform-desktop` | the three above, whichever your program is on | what they need |
| `platform-web` | browsers | [wasi-sdk](https://github.com/WebAssembly/wasi-sdk/releases), to build |
| `platform-android` | Android 11 and later | the Android SDK and NDK, to build |
| `platform-ios` | iPhone and iPad | Xcode, to build |
| `platform-headless` | anywhere, with no screen: for tests | nothing |

They give you windows, keyboard, mouse, touch and gamepads, the clipboard,
dialogs, notifications and the system's light or dark appearance, as far as
each system has them. `platform.capabilities` says what the one you are on can
do.

### Graphics

| Package | Runs on | Shaders | You need |
|---|---|---|---|
| `graphics-vulkan` | Linux, Windows, Android, and Apple's systems through MoltenVK | SPIR-V | a Vulkan driver; on macOS, `brew install vulkan-loader molten-vk` |
| `graphics-metal` | macOS 15 and later | Metal Shading Language | nothing |
| `graphics-opengl` | Linux, with OpenGL 4.5 or OpenGL ES 3 | GLSL | an OpenGL driver |
| `graphics-webgpu` | macOS, Linux, Windows | WGSL, SPIR-V | [wgpu-native](https://github.com/gfx-rs/wgpu-native/releases); on macOS, `brew install wgpu-native` |
| `graphics-webgpu-browser` | browsers with WebGPU | WGSL | nothing |
| `graphics-null` | anywhere: records the commands, for tests | any | nothing |

Shaders are not translated between backends. A device's
`features.shaderDialects` says which languages it takes.
`Platform.Graphics.RenderGraph`, in `platform`, orders your passes and places
the barriers between them.

### Audio

| Package | Runs on | You need |
|---|---|---|
| `audio-audioqueue` | macOS, iOS | nothing |
| `audio-alsa` | Linux | ALSA's library, which most desktops have |
| `audio-wasapi` | Windows | nothing |
| `audio-openal` | macOS, Linux, Windows | OpenAL Soft: `brew install openal-soft`, `apt install libopenal1` |
| `audio-webaudio` | browsers | nothing |
| `audio-null` | anywhere, with no sound: for tests | nothing |

Each plays sound and records from a microphone. Mixing and decoding are not
here.

### Video

| Package | Runs on | You need |
|---|---|---|
| `video-videotoolbox` | macOS, iOS | nothing |
| `video-mediafoundation` | Windows | a GPU that decodes; for H.265, VP9 and AV1 also Windows' extension for it |
| `video-null` | anywhere, with pictures made up: for tests | nothing |

You give a decoder the compressed packets of a film (H.264, H.265, VP9 or AV1,
where the machine decodes it), and it gives the pictures in the order they are
shown. A picture is a texture without leaving the GPU: with `graphics-metal` on
macOS, and with `graphics-vulkan` on Windows. On iOS a film is decoded, and there
is no backend yet that makes a texture of its pictures. Reading files, sound and
timing are not here. There is no decoder yet for Linux, Android or browsers.

`video-videotoolbox` encodes too: you give it frames, and it gives the packets
(H.264, H.265, and AV1 on a Mac with the hardware for it). A frame comes from
memory, or is drawn by the GPU into a texture of the encoder's, with
`graphics-metal`. Ask the backend what it encodes before you make an encoder.
On Windows `video-mediafoundation` encodes H.264 with Windows' own encoder, which
runs on the processor and takes frames from memory; the GPU's is not used yet.
Writing the packets into a file is not here, and there is no encoder yet for other
systems.

### XR

| Package | Runs on | You need |
|---|---|---|
| `xr-openxr` | Linux, Windows, Android | a headset's runtime, such as SteamVR or Monado, and the OpenXR loader: your distribution's package on Linux; on Windows, ship [`openxr_loader.dll`](https://github.com/KhronosGroup/OpenXR-SDK/releases) with your program, and on Android `libopenxr_loader.so` |
| `xr-null` | anywhere: a simulated headset, for tests | nothing |

On Android `xr-openxr` is given the application's `nativeObjects`
(`OpenXrOptions.android`). It has not been tried on a headset yet.

### User interfaces and terminals

| Package | What it is |
|---|---|
| `platform-ui` | runs an [Anbu](https://github.com/SableLang/Anbu) document in a window, on the platform you give it |
| `platform-ui-desktop` | the same for the desktop, with the platform and the graphics chosen for you |
| `platform-terminal` | takes over the terminal your program runs in, and starts other programs in a terminal of their own |
| `platform-clipboard` | copies and pastes text without a window, for command-line programs |

### Bindings

The C and Objective-C interfaces the backends call are packages too, if you
want to call one yourself: `vulkan`, `opengl`, `metal`, `webgpu` and `openxr`.
`user-notifications` and `game-controller` are no bindings: they are the
notifications and the gamepads that the macOS and iOS packages share, and come
with either.

## Examples

Clone the repository and run one from its own directory:

```bash
cd examples/ui-window && sable run
```

| Example | What it shows |
|---|---|
| [desktop-window](examples/desktop-window) | a window that prints every event it is given |
| [ui-window](examples/ui-window) | an Anbu document with buttons and a text box |
| [vulkan-window](examples/vulkan-window) | a window cleared through Vulkan |
| [metal-window](examples/metal-window) | a turning triangle on a Mac, on Metal or on Vulkan |
| [xr-vulkan](examples/xr-vulkan) | frames for a headset, drawn through Vulkan |
| [mobile-window](examples/mobile-window) | one application for Android and iOS, with a `run.sh` for each |
| [web-canvas](examples/web-canvas) | a canvas in a browser that answers clicks and keys |
| [web-audio](examples/web-audio) | a tone and a microphone in a browser |
| [web-gpu](examples/web-gpu) | a triangle through a browser's WebGPU |
| [web-ui](examples/web-ui) | an Anbu document in a browser, drawn through WebGPU |

How to build and open a web example is at the top of its `package.sb`.

## What has not been tried

The tests run on macOS, Linux and Windows, on an Android emulator, on an iOS
simulator and in headless Chromium. These have not been tried:

- **Phones:** no real phone or tablet. On the iOS simulator nobody has picked
  a file or saved one, opened a URL or been opened with one, canceled a message
  box that was up, or used a mouse.
- **XR:** no real headset, only Monado's simulated one.
- **Audio:** tests check it, but nobody has judged it by ear. On Linux and
  Windows it has not run with a sound card, and on iOS not at all.
- **Browsers:** none but Chromium. Chrome and Edge from 111, Firefox from 111
  and Safari from 16.4 are meant to work.
- **Metal:** not on an Intel Mac.
- **OpenGL:** not on Windows, Android or in a browser. macOS is not supported,
  as its OpenGL stops at 4.1.
- **Vulkan:** not on a phone.
- **WebGPU:** `graphics-webgpu` has not run on Windows, and
  `graphics-webgpu-browser` has drawn only in Chromium on a Mac.
- **`platform-ui`:** not on a phone, and in a browser it has drawn only in
  Chrome on a Mac.
- **`platform-wayland`:** in use on one Linux system, and in tests under Weston; not
  tried on GNOME or KDE, and in the tests with no
  real touch screen, gamepad or input method. Its OpenGL has drawn only with
  Mesa's software driver, and its pickers have asked only a portal played for
  them, not a desktop's own or from inside a sandbox.
- **Popups** (`WindowOptions.popup`): what a GPU draws in one is opaque on
  Windows, and what is drawn on the CPU is not, so `platform-ui` draws its
  menus and lists on the CPU there. On Wayland they have been tried only under
  Weston.
- **`platform-windows`:** run on one Windows 11 machine with one display, and in
  tests; not tried with a real gamepad, touch screen, pen or input method, or on
  displays of differing scale.
- **`platform-macos`:** not with a gamepad held in the hand, nor with a display
  switched to another mode.
- **`platform-clipboard`:** not on Wayland or WSL.

If something does not work for you,
[open an issue](https://github.com/SableLang/Platform/issues). Those waiting for
a fix in Sable are labeled
[`blocked: sable`](https://github.com/SableLang/Platform/labels/blocked%3A%20sable).

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) has the layout, the commands and what each
package's tests need.

## License

[Apache-2.0](LICENSE). The table of gamepad layouts in `platform-gamepads` is
[SDL](https://libsdl.org)'s, altered, under the zlib license, which is in
[its file](packages/platform-gamepads/src/GamepadLayoutTable.sb). So is what
`platform-windows` knows of the makers' own reports, in
[each file](packages/platform-windows/src/PlayStationReport.sb) of it.
