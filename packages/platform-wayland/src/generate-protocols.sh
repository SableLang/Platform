#!/bin/sh
# Regenerates ProtocolsBinding.sb, beside it, from the XML files Wayland's
# protocols are published as: each interface's requests and events by number,
# its enums, and the description of them libwayland reads messages by, which
# wayland-scanner writes for C.
#
#     packages/platform-wayland/src/generate-protocols.sh
#     packages/platform-wayland/src/generate-protocols.sh check
#
# `check` writes nothing, and fails where what is committed is not what it
# would write (tools/check-generated.sh).
#
# WAYLAND_XML gives wayland.xml (Debian's is in libwayland-dev) and
# WAYLAND_PROTOCOLS the directory of the other protocols (wayland-protocols),
# else pkg-config is asked for them. WLR_LAYER_SHELL gives
# wlr-layer-shell-unstable-v1.xml, which is not in wayland-protocols: wlroots'
# source has it (protocol/), as has wlr-protocols. JinX's jinx-menu-v1.xml is
# beside this file, and so are ext-background-effect-v1.xml and
# pointer-warp-v1.xml, which only newer releases of wayland-protocols have.
# Python 3 reads them.
#
# The version of each interface is below. A file with an older one stops this,
# and what a newer one adds is left out: so any release that has them all gives
# the same binding.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if [ "${1:-}" = check ]; then
    exec "$here/../../../tools/check-generated.sh" packages/platform-wayland/src/generate-protocols.sh packages/platform-wayland/src/ProtocolsBinding.sb
fi
sable=${SABLE:-sable}
core=${WAYLAND_XML:-$(pkg-config --variable=pkgdatadir wayland-scanner)/wayland.xml}
protocols=${WAYLAND_PROTOCOLS:-$(pkg-config --variable=pkgdatadir wayland-protocols)}
layers=${WLR_LAYER_SHELL:-$(pkg-config --variable=pkgdatadir wlr-protocols)/unstable/wlr-layer-shell-unstable-v1.xml}
made=$(mktemp)
trap 'rm -f "$made"' EXIT
python3 -I - "$core" "$protocols" "$layers" "$here/ext-background-effect-v1.xml" "$here/jinx-menu-v1.xml" "$here/pointer-warp-v1.xml" > "$made" <<'END'
import os
import re
import sys
import xml.etree.ElementTree as tree

core, directory, layers, effects, menus, warps = sys.argv[1:]

# Each file, and the interfaces of it that are called, with the newest version
# the package knows: what a compositor has beyond that it is not asked for.
wanted = [
    (core, {
        "wl_display": 1, "wl_registry": 1, "wl_callback": 1, "wl_compositor": 6, "wl_shm_pool": 1, "wl_shm": 1,
        "wl_buffer": 1, "wl_data_offer": 3, "wl_data_source": 3, "wl_data_device": 3, "wl_data_device_manager": 3,
        "wl_surface": 6, "wl_seat": 9, "wl_pointer": 9, "wl_keyboard": 9, "wl_touch": 9, "wl_output": 4,
        "wl_region": 1, "wl_subcompositor": 1, "wl_subsurface": 1,
    }),
    ("stable/xdg-shell/xdg-shell.xml", {"xdg_wm_base": 6, "xdg_positioner": 6, "xdg_surface": 6, "xdg_toplevel": 6, "xdg_popup": 6}),
    ("stable/viewporter/viewporter.xml", {"wp_viewporter": 1, "wp_viewport": 1}),
    ("staging/fractional-scale/fractional-scale-v1.xml", {"wp_fractional_scale_manager_v1": 1, "wp_fractional_scale_v1": 1}),
    ("staging/cursor-shape/cursor-shape-v1.xml", {"wp_cursor_shape_manager_v1": 1, "wp_cursor_shape_device_v1": 1}),
    ("staging/xdg-activation/xdg-activation-v1.xml", {"xdg_activation_v1": 1, "xdg_activation_token_v1": 1}),
    ("staging/xdg-toplevel-icon/xdg-toplevel-icon-v1.xml", {"xdg_toplevel_icon_manager_v1": 1, "xdg_toplevel_icon_v1": 1}),
    ("staging/alpha-modifier/alpha-modifier-v1.xml", {"wp_alpha_modifier_v1": 1, "wp_alpha_modifier_surface_v1": 1}),
    ("unstable/xdg-decoration/xdg-decoration-unstable-v1.xml", {"zxdg_decoration_manager_v1": 1, "zxdg_toplevel_decoration_v1": 1}),
    ("unstable/xdg-output/xdg-output-unstable-v1.xml", {"zxdg_output_manager_v1": 3, "zxdg_output_v1": 3}),
    ("unstable/relative-pointer/relative-pointer-unstable-v1.xml", {"zwp_relative_pointer_manager_v1": 1, "zwp_relative_pointer_v1": 1}),
    # Its pinch alone, and of version 1: nothing asks for the others.
    ("unstable/pointer-gestures/pointer-gestures-unstable-v1.xml", {"zwp_pointer_gestures_v1": 1, "zwp_pointer_gesture_pinch_v1": 1}),
    ("unstable/pointer-constraints/pointer-constraints-unstable-v1.xml", {"zwp_pointer_constraints_v1": 1, "zwp_locked_pointer_v1": 1, "zwp_confined_pointer_v1": 1}),
    ("unstable/idle-inhibit/idle-inhibit-unstable-v1.xml", {"zwp_idle_inhibit_manager_v1": 1, "zwp_idle_inhibitor_v1": 1}),
    ("unstable/text-input/text-input-unstable-v3.xml", {"zwp_text_input_manager_v3": 1, "zwp_text_input_v3": 1}),
    ("unstable/primary-selection/primary-selection-unstable-v1.xml", {
        "zwp_primary_selection_device_manager_v1": 1, "zwp_primary_selection_device_v1": 1,
        "zwp_primary_selection_offer_v1": 1, "zwp_primary_selection_source_v1": 1,
    }),
    ("unstable/xdg-foreign/xdg-foreign-unstable-v2.xml", {"zxdg_exporter_v2": 1, "zxdg_exported_v2": 1}),
    ("staging/ext-session-lock/ext-session-lock-v1.xml", {"ext_session_lock_manager_v1": 1, "ext_session_lock_v1": 1, "ext_session_lock_surface_v1": 1}),
    (layers, {"zwlr_layer_shell_v1": 4, "zwlr_layer_surface_v1": 4}),
    (effects, {"ext_background_effect_manager_v1": 1, "ext_background_effect_surface_v1": 1}),
    (menus, {"jinx_menu_manager_v1": 1, "jinx_menu_v1": 1, "jinx_status_manager_v1": 1, "jinx_status_item_v1": 1}),
    (warps, {"wp_pointer_warp_v1": 1}),
]

letters = {"int": "i", "uint": "u", "fixed": "f", "string": "s", "object": "o", "new_id": "n", "array": "a", "fd": "h"}


def camel(name):
    first, *rest = name.split("_")
    return first + "".join(word[:1].upper() + word[1:] for word in rest)


def pascal(name):
    return "".join(word[:1].upper() + word[1:] for word in name.split("_"))


def message(element):
    text = ""
    if int(element.get("since", "1")) > 1:
        text += element.get("since")
    types = []
    for argument in element.findall("arg"):
        if argument.get("allow-null") == "true":
            text += "?"
        # A new object of a kind the caller names: its name and version go too.
        if argument.get("type") == "new_id" and argument.get("interface") is None:
            text += "su"
            types += ["", ""]
        text += letters[argument.get("type")]
        types.append(argument.get("interface") or "")
    listed = ", ".join('"%s"' % name for name in types) if any(types) else ""
    return '("%s", "%s", [%s])' % (element.get("name"), text, listed)


def constants(elements, indent, kind):
    for index, element in enumerate(elements):
        name = camel(element.get("name"))
        if re.match(r"(init|default|repeat|enum|let|var|case|as|in|is|move|alias)$", name):
            name += "_"
        print("%s%sstatic let %s: %s = %d" % (indent, "", name, kind, index))


print("""// Generated by generate-protocols.sh from Wayland's protocols: not edited.
module Platform.Wayland
""")
table = []
for path, names in wanted:
    root = tree.parse(path if os.path.isabs(path) else os.path.join(directory, path)).getroot()
    for interface in root.findall("interface"):
        name = interface.get("name")
        if name not in names:
            continue
        version = names[name]
        if int(interface.get("version")) < version:
            sys.exit("%s is of version %s in %s, and the package knows version %d: a newer file is needed" % (name, interface.get("version"), path, version))

        # What is newer than the version asked for never comes, and may not be
        # sent; the number of what is older does not change.
        def known(kind, parent=interface):
            return [e for e in parent.findall(kind) if int(e.get("since", "1")) <= version]

        requests, events = known("request"), known("event")
        print("struct %s {" % pascal(name))
        constants(requests, "    ", "U32")
        if events:
            print("\n    struct Event {")
            constants(events, "        ", "U32")
            print("    }")
        for enum in known("enum"):
            if enum.get("name") == "error":
                continue
            print("\n    struct %s {" % pascal(enum.get("name")))
            for entry in known("entry", enum):
                label = camel(entry.get("name"))
                if label[0].isdigit():
                    label = "of" + label
                if re.match(r"(init|default|repeat|enum|let|var|case|as|in|is|move|alias|none)$", label):
                    label += "_"
                print("        static let %s: Int = %s" % (label, entry.get("value")))
            print("    }")
        print("}\n")
        lists = ["[%s]" % ", ".join(message(e) for e in part) for part in (requests, events)]
        table.append('        ("%s", %d, %s, %s),' % (name, version, *lists))

print("struct ProtocolsBinding {")
print("    // Each interface: its name, the version, its requests and its events, each")
print("    // by name, the types of its arguments as libwayland writes them, and the")
print("    // interfaces of those that are objects.")
print("    static let interfaces: (String, Int, (String, String, String[])[], (String, String, String[])[])[] = [")
print("\n".join(table))
print("    ]")
print("}")
END
cat "$made" > "$here/ProtocolsBinding.sb"
"$sable" fmt "$here/ProtocolsBinding.sb"
