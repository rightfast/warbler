#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .local/warbler
cd .local/warbler
fetch(){
  if [[ ! -e "$1" ]]; then curl -fLSs "$2" -o "$1"; fi
  echo "$3  $1" | shasum -a 256 -c -
}
fetch whisper.tar.gz https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v1.8.3 870ba21409cdf66697dc4db15ebdb13bc67037d76c7cc63756c81471d8f1731a
fetch ggml-base.en-q5_1.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q5_1.bin 4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f
fetch ggml-small.en-q5_1.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en-q5_1.bin bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30
tar -xzf whisper.tar.gz
# The freshly unpacked build tree is private to this workspace.
cp ../../desktop/listener.cpp whisper.cpp-1.8.3/
cat >> whisper.cpp-1.8.3/CMakeLists.txt <<'EOF'

add_executable(warbler-listener listener.cpp)
target_link_libraries(warbler-listener PRIVATE whisper)
EOF
# Keep developer home directories out of diagnostic strings in distributed binaries.
prefix="-ffile-prefix-map=$(pwd -P)=."
cmake -S whisper.cpp-1.8.3 -B build "-DCMAKE_C_FLAGS=\"$prefix\"" "-DCMAKE_CXX_FLAGS=\"$prefix\"" -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_METAL_EMBED_LIBRARY=ON -DWHISPER_BUILD_TESTS=OFF -DCMAKE_BUILD_TYPE=Release
cmake --build build --target whisper-cli warbler-listener -j 4
