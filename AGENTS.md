# Working on Platform: notes for coding agents

Platform is the platform layer of the Vixen port to Sable: windows, input
devices, the graphics interface and its backends, audio devices and XR,
ported from Vixen (`~/Projects/Vixen`: `Platform/` and `Core/Vixen.Platform`,
`Core/Vixen.Graphics`, `Core/Vixen.Graphics.RenderGraph`). [README.md](README.md)
has the packages; [CONTRIBUTING.md](CONTRIBUTING.md) has the layout and the
commands; this file is what to hold to while changing things.

## Ground rules

- **One interface package, one package per backend.** `platform` holds the
  interfaces and depends on nothing but the toolchain. A backend depends on
  `platform`, and on its API's binding where that is a package of its own
  (`vulkan`), and on nothing else here — never on another backend. A
  consumer builds only the backends it names. `platform-ui-desktop` is such a
  consumer, and not a backend: it names those a desktop application runs on.
- **Each API is called through C** (`sable bindgen`, Rikarin/Sable#314), not
  through a managed wrapper. A binding is generated, not written by hand;
  what bindgen cannot do yet is a gap in Sable, not a reason to write C.
- **No engine.** Nothing here names an ECS, a renderer, an asset or a
  shader compiler. Those are vixen-engine and Raven, and a dependency may
  point from them at this repository, never the other way. Where Vixen's
  project mixed the two (`Vixen.Audio`, `Vixen.Xr`), only the engine-free
  seam is ported here. `Vixen.Input` is the engine's input management and is
  not ported here at all.
- **No Anbu, except in `platform-ui`.** The platform's events and input
  values are its own (`Key`, `KeyModifiers`, `MouseButton`, `PlatformEvent`),
  so a game with no UI builds no UI. `platform-ui`, Anbu's window host, is the
  one package that depends on Anbu, and it translates the platform's events
  into `Anbu.Input`'s. `Key` stays on the USB HID usage table, as Anbu's
  `KeyCode` is, so that translation is a cast.
- **A gap in Sable is fixed in Sable.** Where the fix is too big for the
  change at hand, a workaround may stay only with an issue here that shows
  the gap, links the Sable issue, and names every place the workaround is
  used (file, line, what to undo), so it can be taken out when the gap
  closes. Label it `blocked: sable`.
- **Breaking changes are fine:** there are no users. No deprecation shims.
- **One spelling for each thing.** Before adding API, look for what exists
  (here, in Anbu, and in Sable's library); extend it rather than add a rival.
- **An error says what went wrong in `description()`,** and nowhere else: whole
  sentences, each with a capital (but for a name or a path) and a full stop, so
  that whoever prints it adds neither. What it holds of a system's reason is a
  part of its sentence.
- **US spelling,** in names, messages, comments and text: `color`, `center`,
  `initialize`, `canceled`. `tools/spelling.sh` finds the British ones, and CI
  runs it. A name from outside keeps its own, listed in
  `tools/spelling-exceptions.txt`.
- **One public type per file, named after it.** A private type that exists
  only to serve the public one in the same file may stay with it; the moment
  it is used elsewhere it gets its own file.
- **Each module has an index file,** `src/<Module>/<Module>.sb` (`src/lib.sb`
  for a package's root module), holding the module's own comment — what
  belongs in it, what it was ported from, what it is waiting on — and
  declaring nothing at all. Where the module has a type named like its last
  segment, the type keeps `<Type>.sb` and the index is
  `src/<Module>/<Segment>Module.sb` (`RenderGraphModule.sb`).
- **Every module is listed in its package's `package.sb`** with its tier.

## Building and testing

```bash
sable fmt --check
sable check
sable test --doc --affected origin/master
```

- Each covers every member from the root; a member's own directory runs
  only that member.
- `--doc` runs the tests and the doc examples in one run; `sable test`
  without it leaves the examples out, so there is no need of both.
- **Run only the tests your change reaches, never the whole suite.**
  `sable test --affected origin/master` selects the test modules of the
  units your branch changed (commits, staged and unstaged edits, new files)
  and of every unit depending on them; `--list` says which and why. A pull
  request's CI runs the same selection; master's CI runs everything after
  the push. While developing, a filter (`sable test <TestClass>`) is enough.
- A change to a `package.sb` or to `sable-toolchain` selects
  every test: the one case where everything runs locally, and it does so
  through `--affected` too.
- A changed file `--affected` lists as unmapped (a data file, a script)
  reaches no test: declare it in the manifest's `tests:` inputs or data, or
  run the tests that read it by name.
- The examples are not members, so `--affected` never reaches them: check
  an example you changed, or one whose packages' API you changed, from its
  own directory.
- On macOS, graphics-vulkan's tests need
  `export VK_LAYER_PATH="$(tools/vulkan-layer-path.sh)"` to load Homebrew's
  validation layer, and
  `export VK_LAYER_MESSAGE_ID_FILTER=WARNING-CreateDevice-extension-not-found`
  with a layer of 1.4.370 or later (CONTRIBUTING.md).
- The toolchain is pinned in `sable-toolchain`. Raising it is a change of its
  own, with the reason in the commit message.
- Before calling a change done, run `fmt --check`, `check`, and the tests
  and doc examples `--affected origin/master` selects, not a filter.

## Tests

- `expect`, `require`, `expectThrows`, cases with `@test(arguments:)`,
  fixtures, `forAll`. One test file per type, named `<Type>Tests.sb` in the
  package's `tests/`, its module `<Type>Tests`.
- **No test may depend on the clock, the network or scheduling.** A platform
  test runs on `platform-headless`; a graphics test on `graphics-null`.
- **What a runner may lack is a `skip(if:)` with the reason**, not a silent
  pass: a GPU backend's tests skip without its driver, and are required on
  the CI job that has it. A window test skips without a display.
- Each type has tests, doc comments with ```sable examples, and coverage of
  at least 85% of lines and 70% of branches.

## Porting from Vixen

- Read the C# before writing the Sable, and its tests: they say what the
  behavior is meant to be.
- Keep the names where they still fit, so a file can be read beside its
  original. Drop the `Vixen.` prefix for `Platform.`: `Vixen.Graphics.Vulkan`
  is `Platform.Graphics.Vulkan`, `Vixen.Platform.Headless` is
  `Platform.Headless`. An interface loses its `I`: `IWindow` is `Window`.
- Vixen's workarounds for Silk.NET and SDL 2 are not to be ported.
- Port bottom-up: the interfaces, then the headless and Null backends with
  the interfaces' tests, then the desktop and the GPU backends.

## Language habits

- `_ = expr` discards a value; `let _ = expr` is a lint warning.
- An `if let`/`while let` binding ends with the statement or the loop turn.
- A computed property is `var x: T => expr`, or `var x: T { get { ... } }`.

## Commits and issues

- No `Co-Authored-By` lines in commit messages.
- `Fixes #N` only when every "Done when" item of the issue is truly met;
  otherwise `Part of #N`.
- A report or issue says what was not run or not verified, plainly.
