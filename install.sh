#!/bin/sh
# GUARDRAILS.md CLI v1.0.0. Run in a trusted directory after reviewing this script.
install_guardrails() (
  set -eu
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) target=darwin-arm64; digest=fa4721de7d9b814fa220b3d3277efb70e565e1c1838a3d797352cebbfa782f63 ;;
    Linux-x86_64) target=linux-x64; digest=1f2bf7acddf76a88fa2c67508ce103717dcd38fdeef865d2f313c3a55bb5f02e ;;
    *) echo 'No binary for this platform. See README for the Node build.' >&2; exit 1 ;;
  esac
  bin=${GUARDRAILS_BIN_DIR:-"$HOME/.local/bin"}
  mkdir -p "$bin"
  dir=$(mktemp -d "$bin/.guardrails.XXXXXXXX")
  trap 'rm -rf "$dir"' EXIT
  curl -fsSL "https://github.com/NMA-vc/guardrails-md/releases/download/v1.0.0/guardrails-$target.gz" -o "$dir/archive"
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
