#!/bin/sh
# GUARDRAILS.md CLI v1.1.0. Run in a trusted directory after reviewing this script.
install_guardrails() (
  set -eu
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) target=darwin-arm64; digest=8779ebdc2ccc46d0af290230736348ded74cd9de7b12f6ff04a87df68108007b; prior=081ef33e05e476d1768cb90334cd2ac4ea788d97d065c1f59deb362798f06971 ;;
    Linux-x86_64) target=linux-x64; digest=82cba3763d4dffc97b25771f14dc9f5144c85a4828ea7c48f13cecfe3517b7aa; prior=4930e6aa49f4b52dfe6b0e04a0f90e55941e7a1d58946b3187d2937237710f8b ;;
    *) echo 'No binary for this platform. See README for the Node build.' >&2; exit 1 ;;
  esac
  bin=${GUARDRAILS_BIN_DIR:-"$HOME/.local/bin"}
  mkdir -p "$bin"
  dir=$(mktemp -d "$bin/.guardrails.XXXXXXXX")
  trap 'rm -rf "$dir"' EXIT
  curl -fsSL "https://github.com/NMA-vc/guardrails-md/releases/download/v1.1.0/guardrails-$target.gz" -o "$dir/archive"
  guardrails_digest() {
    if command -v sha256sum >/dev/null; then
      actual=$(sha256sum < "$1")
    else
      actual=$(shasum -a 256 < "$1")
    fi
    printf '%s' "${actual%% *}"
  }
  [ "$(guardrails_digest "$dir/archive")" = "$digest" ] || { echo 'Checksum mismatch' >&2; exit 1; }
  gzip -dc "$dir/archive" > "$dir/guardrails"
  chmod 755 "$dir/guardrails"
  "$dir/guardrails" --version
  if [ -e "$bin/guardrails" ] || [ -L "$bin/guardrails" ]; then
    if [ -L "$bin/guardrails" ] || [ ! -f "$bin/guardrails" ]; then
      echo 'Existing command left intact. Choose GUARDRAILS_BIN_DIR.' >&2; exit 1
    fi
    if ! cmp -s "$dir/guardrails" "$bin/guardrails"; then
      [ "$(guardrails_digest "$bin/guardrails")" = "$prior" ] || { echo 'Unrecognized command left intact. Choose GUARDRAILS_BIN_DIR.' >&2; exit 1; }
      backup="$bin/guardrails.v1.0.1"
      if [ -e "$backup" ] || [ -L "$backup" ]; then echo 'Backup exists. Choose GUARDRAILS_BIN_DIR.' >&2; exit 1; fi
      ln "$bin/guardrails" "$backup"
      mv "$dir/guardrails" "$bin/guardrails"
      echo "Saved CLI 1.0.1 at $backup. Re-run guardrails install codex in each project before starting Codex."
    fi
  else
    ln "$dir/guardrails" "$bin/guardrails"
  fi
  echo "Ready at $bin/guardrails. Include $bin in PATH."
)
install_guardrails
