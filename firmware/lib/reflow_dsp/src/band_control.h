#pragma once

#include <array>
#include <optional>

#include "band_telemetry.h"
#include "thresholds.h"

namespace reflow_band {

class BandControl {
public:
    bool apply(const Config& config, uint64_t uptimeMs);
    bool takeDose(uint64_t uptimeMs);
    bool enabled(Mode mode) const { return (modes_ & static_cast<uint16_t>(mode)) != 0; }
    const BandClock& utc() const { return utc_; }
    const BandClock& demo() const { return demo_; }
    const reflow_detection::thresholds::Settings& settings() const { return settings_; }

private:
    BandClock utc_;
    BandClock demo_;
    int64_t offsetMs_ = 0;
    uint16_t modes_ = static_cast<uint16_t>(Mode::sos);
    reflow_detection::thresholds::Settings settings_;
    std::array<uint64_t, max_config_items> doses_{};
    std::size_t count_ = 0;
    std::size_t next_ = 0;
    std::optional<uint64_t> lastFired_;
};

class BandHaptics {
public:
    void requestCheck();
    std::optional<EventType> tick(uint64_t uptimeMs, BandControl& control);
    bool motorOn() const { return motorOn_; }

private:
    enum class Step { idle, doseFirst, doseGap, doseSecond, check };
    Step step_ = Step::idle;
    uint64_t nextMs_ = 0;
    unsigned checks_ = 0;
    bool motorOn_ = false;
};

bool needsCheckBuzz(EventType event);

}
