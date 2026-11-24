#pragma once

#include <array>
#include <cstdint>
#include <optional>

#include "band_protocol.h"
#include "reflow_dsp.h"
#include "thresholds.h"

namespace reflow_detection {

// Timestamp feature frames and raw samples on the same monotonic millisecond clock.
// Use NaN for an unavailable feature. Motion power uses acceleration in g.
struct FeatureFrame {
    uint64_t timeMs;
    float heartRateBpm;
    float skinResponses;
    float skinConductance;
    float activityShare;
    float fineTremorPowerG2;
    float motionPowerG2;
    float rhythmicShare;
};

enum class BaselineKind { personal, shortBaseline };

struct Baseline {
    float heartRateBpm;
    float skinResponses;
    float fineTremorPowerG2;
    BaselineKind kind;
};

// A completed demo baseline represents five minutes of rest and is labeled short.
class ShortBaseline {
public:
    explicit ShortBaseline(thresholds::Settings settings = {}) : limits_(settings) {}
    std::optional<Baseline> push(const FeatureFrame& frame);

private:
    thresholds::Settings limits_;
    std::optional<Baseline> baseline_;
    std::optional<uint64_t> start_;
    uint64_t last_ = 0;
    uint32_t frames_ = 0;
    double heartRateSum_ = 0.0;
    double responseSum_ = 0.0;
    double finePowerSum_ = 0.0;
};

// Confidence is prototype rule evidence in wire basis points.
struct Detection {
    reflow_band::EventType type;
    uint64_t timeMs;
    uint16_t confidenceBps;
};

struct SleepTransition {
    Detection event;
    std::optional<uint64_t> sleepDurationMs;
};

// Feed each enabled mode every time its input stream produces a frame or sample.
// Fall and SOS take the raw 50 Hz acceleration in g. Reset the object for a new session.
class DetectionModes {
public:
    explicit DetectionModes(thresholds::Settings settings = {}) : limits_(settings) {}
    std::optional<Detection> heartRateTooLow(const FeatureFrame& frame, const Baseline& baseline);
    std::optional<Detection> lowSugarWarning(const FeatureFrame& frame, const Baseline& baseline);
    std::optional<Detection> fall(uint64_t timeMs, const reflow_dsp::Acceleration& sample);
    std::optional<Detection> seizure(const FeatureFrame& frame);
    std::optional<SleepTransition> sleep(const FeatureFrame& frame, const Baseline& baseline);
    // Call on a sleep transition when the plan enables the short-sleep mode.
    std::optional<Detection> shortSleep(const SleepTransition& transition) const;
    std::optional<Detection> sos(uint64_t timeMs, const reflow_dsp::Acceleration& sample);

private:
    thresholds::Settings limits_;
    struct HeartRateState {
        std::optional<uint64_t> last;
        std::optional<uint64_t> since;
        bool emitted = false;
    } heartRate_;

    std::optional<uint64_t> warningLast_;
    bool warningActive_ = false;

    struct FallState {
        std::optional<uint64_t> last;
        std::optional<uint64_t> freeFall;
        std::optional<uint64_t> impact;
        std::optional<uint64_t> still;
        reflow_dsp::Acceleration previous{};
        bool impactArmed = false;
    } fall_;

    struct SeizureState {
        std::optional<uint64_t> last;
        std::optional<uint64_t> burst;
        std::optional<uint64_t> ended;
        float reference = 0.0f;
    } seizure_;

    struct SleepState {
        std::optional<uint64_t> last;
        std::optional<uint64_t> lastUsable;
        std::optional<uint64_t> candidate;
        std::optional<uint64_t> onset;
    } sleep_;

    struct SosState {
        std::optional<uint64_t> last;
        std::optional<uint64_t> spike;
        std::optional<uint64_t> quiet;
        std::array<uint64_t, thresholds::sosTapCount> tapTimes{};
        std::size_t taps = 0;
    } sos_;
};
}
