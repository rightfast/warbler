#include <whisper.h>
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <string>
#include <vector>
#ifdef __linux__
#include <sched.h>
#endif

// Local pipes only. Each frame has a little-endian byte count followed by
// signed 16 kHz mono PCM on input or UTF-8 on output. Both targets are LE.
int main(int argc, char **argv) {
    if (argc != 2 && argc != 3) return 1;
    auto *ctx = whisper_init_from_file_with_params(argv[1], whisper_context_default_params());
    if (!ctx) return 2;

    auto opts = whisper_full_default_params(WHISPER_SAMPLING_BEAM_SEARCH);
    const char *threads = std::getenv("WARBLER_THREADS");
    opts.n_threads = threads && threads[0] >= '1' && threads[0] <= '4' && !threads[1]
        ? threads[0] - '0' : 4;
#ifdef __linux__
    // Whisper workers synchronize on each layer. Avoid making a small CPU
    // allocation time-slice workers that are waiting for one another.
    cpu_set_t allowed;
    if (sched_getaffinity(0, sizeof allowed, &allowed) == 0) {
        const int available = CPU_COUNT(&allowed);
        if (available > 0 && available < opts.n_threads) opts.n_threads = available;
    }
#endif
    opts.language = "en";
    opts.print_progress = opts.print_realtime = opts.print_timestamps = false;
    opts.no_context = true; // Never carry speech from one input over to the other.
    opts.no_timestamps = true;
    opts.temperature_inc = 0.0f;
    opts.audio_ctx = argc == 3 ? 0 : 640;

    uint32_t bytes;
    while (std::cin.read(reinterpret_cast<char *>(&bytes), sizeof bytes)) {
        if (!bytes || bytes > 160000 || bytes % 2) return 3;
        std::vector<int16_t> pcm(bytes / 2);
        if (!std::cin.read(reinterpret_cast<char *>(pcm.data()), bytes)) return 4;
        std::vector<float> samples;
        samples.reserve(pcm.size());
        for (auto value : pcm) samples.push_back(value / 32768.0f);
        if (whisper_full(ctx, opts, samples.data(), samples.size())) return 5;
        std::string text;
        for (int i = 0; i < whisper_full_n_segments(ctx); ++i)
            text += whisper_full_get_segment_text(ctx, i);
        bytes = text.size();
        std::cout.write(reinterpret_cast<const char *>(&bytes), sizeof bytes);
        std::cout << text << std::flush;
    }
    whisper_free(ctx);
}
