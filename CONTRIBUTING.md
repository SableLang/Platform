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
| `tools/pins.sh` | fails if a git dependency is pinned to two commits across `packages/` and `examples/` |
| `tools/swap.sh` | 16 GB more swap for a Linux runner of CI's: compiling platform-ui's tests takes more than its memory |
| `tools/capped.sh` | runs a command in at most 13 GB of memory on a Linux runner, the rest in swap, so that its agent is not starved |
| `tools/memory.sh` | the memory a Linux runner has in use, and its largest processes, written to a file while a job runs |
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
sable test --affected origin/master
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

## Adding a backend

1. Make `packages/<name>/` with a `package.sb` that depends on
   `.path("platform", "../platform")` and on nothing else here.
2. Give it a root module `Platform.<Area>.<Backend>` with an index file
   `src/lib.sb` holding the module's comment and no declarations.
3. Generate its C binding with `sable bindgen`, and keep the script that
   generated it beside it, with the headers' version pinned. A binding big
   enough to be worth sharing (Vulkan's) is a package of its own,
   `packages/<api>`, that the backend depends on; a small one lives in the
   backend.
4. Its tests `skip(if:)` with the reason where the runner has no driver or
   display.
5. Add a row to the table in [README.md](README.md).

## Before opening a pull request

- `sable fmt --check` and `sable check` pass, and so do
  `sable test --affected origin/master` and
  `sable test --doc --affected origin/master`.
- Anything not run or not verified is said plainly in the description.
