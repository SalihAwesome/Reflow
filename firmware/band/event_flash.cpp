#include "event_flash.h"

#include <LittleFS.h>
#include <esp_partition.h>

#include <algorithm>
#include <array>
#include <cinttypes>
#include <cstdio>
#include <cstring>

namespace band_firmware {
namespace {
using namespace reflow_band;

constexpr char directory[] = "/band-events";
constexpr char staging[] = "/band-event-pending";
constexpr char partitionLabel[] = "spiffs";
constexpr size_t keyLength = 16 + 1 + 16;
using Path = std::array<char, sizeof(directory) + keyLength + 1>;

Path eventPath(EventKey key) {
    Path path{};
    std::snprintf(path.data(), path.size(), "%s/%016" PRIx64 "-%016" PRIx64,
                  directory, key.utcMs, key.sequence);
    return path;
}

bool erasedPartition() {
    const auto* partition = esp_partition_find_first(ESP_PARTITION_TYPE_DATA,
                                                      ESP_PARTITION_SUBTYPE_DATA_SPIFFS, partitionLabel);
    if (!partition) return false;
    uint8_t block[256];
    for (size_t offset = 0; offset < partition->size; offset += sizeof(block)) {
        if (esp_partition_read(partition, offset, block, sizeof(block)) != ESP_OK ||
            !std::all_of(std::begin(block), std::end(block), [](uint8_t byte) { return byte == 0xff; })) {
            return false;
        }
    }
    return true;
}

}

bool FlashEventFiles::restore(std::vector<EventKey>& keys) {
    if (!LittleFS.begin() && (!erasedPartition() || !LittleFS.begin(true))) return false;
    if (!LittleFS.exists(directory) && !LittleFS.mkdir(directory)) return false;
    auto files = LittleFS.open(directory);
    if (!files || !files.isDirectory()) return false;
    for (auto name = files.getNextFileName(); name.length(); name = files.getNextFileName()) {
        EventKey key{};
        const auto* leaf = std::strrchr(name.c_str(), '/');
        if (leaf && std::strlen(leaf + 1) == keyLength &&
            std::sscanf(leaf + 1, "%16" SCNx64 "-%16" SCNx64, &key.utcMs, &key.sequence) == 2 &&
            name == eventPath(key).data()) {
            keys.push_back(key);
        }
    }
    return true;
}

bool FlashEventFiles::save(EventKey key, const Event& event) {
    uint8_t bytes[wire::event::size];
    if (encode_event(event, bytes, sizeof(bytes)) != Error::ok) return false;
    auto file = LittleFS.open(staging, FILE_WRITE);
    if (!file) return false;
    const bool written = file.write(bytes, sizeof(bytes)) == sizeof(bytes);
    file.flush();
    file.close();
    return written && LittleFS.rename(staging, eventPath(key).data());
}

bool FlashEventFiles::read(EventKey key, Event& event) {
    uint8_t bytes[wire::event::size];
    auto file = LittleFS.open(eventPath(key).data());
    return file && file.size() == sizeof(bytes) && file.read(bytes, sizeof(bytes)) == sizeof(bytes) &&
           decode_event(bytes, sizeof(bytes), event) == Error::ok;
}

bool FlashEventFiles::erase(EventKey key) {
    return LittleFS.remove(eventPath(key).data());
}

}
