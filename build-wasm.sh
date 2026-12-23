#!/bin/sh
set -eu
cd "$(dirname "$0")"
revision=15eb8a37d10edbfc63164f2474f2ebb0bd490917
upstream=.work/primus-fhe
if [ ! -e "$upstream" ]; then
  mkdir -p .work
  checkout=$(mktemp -d .work/primus.XXXXXX)
  git -C "$checkout" init -q
  git -C "$checkout" fetch --quiet --depth=1 https://github.com/primus-labs/primus-fhe.git "$revision"
  git -C "$checkout" checkout --quiet --detach "$revision"
  patch -d "$checkout" -p1 < primus-transport.patch
  mv "$checkout" "$upstream"
fi
mkdir -p public
export RUSTFLAGS='--cfg getrandom_backend="custom"'
cargo build --locked --release --target wasm32-unknown-unknown "$@"
cp target/wasm32-unknown-unknown/release/depotweave.wasm public/client.wasm
cargo build --locked --release --target wasm32-unknown-unknown --no-default-features --features evaluator "$@"
cp target/wasm32-unknown-unknown/release/depotweave.wasm public/evaluator.wasm
