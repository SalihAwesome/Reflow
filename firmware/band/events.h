#pragma once

#include "band_protocol.h"

namespace band_firmware {

// Hand a completed detector event to the BLE indication pipeline.
bool submitDetectedEvent(reflow_band::Event event, uint64_t sampleUptimeMs);

}
