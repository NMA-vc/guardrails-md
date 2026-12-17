#!/bin/sh
# GUARDRAILS.md CLI v1.0.1. Run in a trusted directory after reviewing this script.
install_guardrails() (
  set -eu
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) target=darwin-arm64; digest=3914e827c3296766d7476d741b170c86832b8b187b969946b33580ca1dfd35f7 ;;
    Linux-x86_64) target=linux-x64; digest=8bacdba1be74ad6cadc470d9b699a27631a8bc87a5efcf3b6eb4849eb1430644 ;;
    *) echo 'No binary for this platform. See README for the Node build.' >&2; exit 1 ;;
  esac
  bin=${GUARDRAILS_BIN_DIR:-"$HOME/.local/bin"}
  mkdir -p "$bin"
  dir=$(mktemp -d "$bin/.guardrails.XXXXXXXX")
  trap 'rm -rf "$dir"' EXIT
  curl -fsSL "https://github.com/NMA-vc/guardrails-md/releases/download/v1.0.1/guardrails-$target.gz" -o "$dir/archive"
  if command -v sha256sum >/dev/null; then
    actual=$(sha256sum < "$dir/archive")
  else
    actual=$(shasum -a 256 < "$dir/archive")
  fi
  [ "${actual%% *}" = "$digest" ] || { echo 'Checksum mismatch' >&2; exit 1; }
  gzip -dc "$dir/archive" > "$dir/guardrails"
  chmod 755 "$dir/guardrails"
  "$dir/guardrails" --version
  if [ -e "$bin/guardrails" ] || [ -L "$bin/guardrails" ]; then
    cmp -s "$dir/guardrails" "$bin/guardrails" || { echo 'Existing command left intact. Choose GUARDRAILS_BIN_DIR.' >&2; exit 1; }
  else
    ln "$dir/guardrails" "$bin/guardrails"
  fi
  echo "Ready at $bin/guardrails. Include $bin in PATH."
)
install_guardrails
