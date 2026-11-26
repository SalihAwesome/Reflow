#include "band_control.h"

#include <algorithm>

namespace reflow_band {
namespace {

constexpr uint64_t maxWireTime = (uint64_t{1} << 48) - 1;
constexpr uint64_t shortBuzzMs = 150;
constexpr uint64_t doseGapMs = 150;
constexpr uint64_t longBuzzMs = 650;

}

bool BandControl::apply(const Config& config, uint64_t uptimeMs) {
    BandClock utc;
    BandClock demo;
    uint64_t now = 0;
    if (unsigned(config.dose_count) + config.threshold_count > max_config_items ||
        (config.active_modes & ~mode_mask) ||
        !utc.synchronize(config.corrected_utc_ms, 0, uptimeMs) ||
        !demo.synchronize(config.corrected_utc_ms, config.demo_offset_ms, uptimeMs) ||
        !demo.at(uptimeMs, now)) return false;

    reflow_detection::thresholds::Settings settings;
    bool seen[256]{};
    for (unsigned index = 0; index < config.threshold_count; ++index) {
        const auto& threshold = config.thresholds[index];
        using reflow_detection::thresholds::Id;
        if (seen[threshold.id] || !settings.set(static_cast<Id>(threshold.id), threshold.value)) return false;
        seen[threshold.id] = true;
    }
    for (unsigned index = 0; index < config.dose_count; ++index) {
        if (config.dose_times_ms[index] > maxWireTime) return false;
    }

    // A deliberate offset change starts a new demo schedule. Ordinary resyncs preserve fired times.
    if (config.demo_offset_ms != offsetMs_) lastFired_.reset();
    offsetMs_ = config.demo_offset_ms;
    utc_ = utc;
    demo_ = demo;
    settings_ = settings;
    modes_ = config.active_modes;

    std::copy_n(config.dose_times_ms, config.dose_count, doses_.begin());
    const auto end = doses_.begin() + config.dose_count;
    std::sort(doses_.begin(), end);
    const auto uniqueEnd = std::unique(doses_.begin(), end);
    count_ = uniqueEnd - doses_.begin();
    const auto first = lastFired_ && *lastFired_ >= now
        ? std::upper_bound(doses_.begin(), uniqueEnd, *lastFired_)
        : std::lower_bound(doses_.begin(), uniqueEnd, now);
    next_ = first - doses_.begin();
    return true;
}

bool BandControl::takeDose(uint64_t uptimeMs) {
    uint64_t now = 0;
    if (!enabled(Mode::doseBuzz) || next_ == count_ || !demo_.at(uptimeMs, now) || now < doses_[next_]) {
        return false;
    }
    lastFired_ = doses_[next_++];
    return true;
}

bool needsCheckBuzz(EventType event) {
    return event == EventType::heartRateTooLow || event == EventType::lowSugarWarning ||
           event == EventType::shortSleep;
}

void BandHaptics::requestCheck() {
    ++checks_;
}

std::optional<EventType> BandHaptics::tick(uint64_t uptimeMs, BandControl& control) {
    if (step_ != Step::idle && uptimeMs < nextMs_) return std::nullopt;
    switch (step_) {
        case Step::doseFirst:
            step_ = Step::doseGap;
            nextMs_ = uptimeMs + doseGapMs;
            motorOn_ = false;
            return std::nullopt;
        case Step::doseGap:
            step_ = Step::doseSecond;
            nextMs_ = uptimeMs + shortBuzzMs;
            motorOn_ = true;
            return std::nullopt;
        case Step::check:
            step_ = Step::idle;
            nextMs_ = uptimeMs + doseGapMs;
            motorOn_ = false;
            return std::nullopt;
        case Step::doseSecond:
            step_ = Step::idle;
            nextMs_ = uptimeMs + doseGapMs;
            motorOn_ = false;
            return std::nullopt;
        case Step::idle:
            break;
    }
    if (uptimeMs < nextMs_) return std::nullopt;
    if (control.takeDose(uptimeMs)) {
        step_ = Step::doseFirst;
        nextMs_ = uptimeMs + shortBuzzMs;
        motorOn_ = true;
        return EventType::doseFired;
    }
    if (checks_) {
        --checks_;
        step_ = Step::check;
        nextMs_ = uptimeMs + longBuzzMs;
        motorOn_ = true;
        return EventType::longBuzz;
    }
    return std::nullopt;
}

}
