# Read by a script before it changes folder (`. tools/absolute.sh`), for the
# paths it is given by the environment:
#
#     absolute VULKAN_INCLUDE SABLE
#
# makes each of the variables that names a file or a folder from where the
# script was started an absolute path, and exports it, so that it is the same
# in the script's own folder and in the copy tools/check-generated.sh runs it
# in. SABLE may be a command's name alone, which stays one.
absolute() {
    for name in "$@"; do
        eval "path=\${$name:-}"
        case $name:$path in
            *: | *:/* | *:[A-Za-z]:[/\\]*) continue ;;
            SABLE:*/*) ;;
            SABLE:*) continue ;;
        esac

        eval "$name=\$PWD/\$path"
        export "${name?}"
    done
}
