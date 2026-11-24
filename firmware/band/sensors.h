#pragma once

#include <stdint.h>

#include "band_protocol.h"

namespace band_firmware {

constexpr unsigned opticalAndMotionRateHz = 50;
constexpr unsigned conductanceRateHz = 8;
constexpr unsigned motionFrameSize = 6;
constexpr unsigned opticalFrameSize = 6;

struct Sample {
    reflow_band::RawChannel channel;
    uint32_t sequence;
    uint64_t uptimeMs;
    uint8_t size;
    uint8_t data[opticalFrameSize];
};

using SampleSink = void (*)(const Sample&);
void sampleSensors(SampleSink sink);

}
