#!/usr/bin/env bash
# Fetches MPFB2 (MakeHuman's Blender add-on) at a fixed commit into pipeline/vendor/mpfb2.
# Its human data is CC0; its code is GPLv3 and is only a build tool here, never shipped.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)/vendor/mpfb2"
COMMIT="${MPFB_COMMIT:-30c159e4632ce72a6c0c6ec9650987cf432608cc}"
[ "$(git -C "$DIR" rev-parse HEAD 2>/dev/null)" = "$COMMIT" ] && exit 0
rm -rf "$DIR"; mkdir -p "$DIR"
git -C "$DIR" init -q
git -C "$DIR" fetch -q --depth 1 https://github.com/makehumancommunity/mpfb2 "$COMMIT"
git -C "$DIR" checkout -q FETCH_HEAD
