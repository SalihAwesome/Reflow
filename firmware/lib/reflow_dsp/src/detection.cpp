#include "detection.h"

#include <algorithm>
#include <cmath>

namespace reflow_detection {
namespace {
using reflow_band::EventType;
using reflow_dsp::Acceleration;

constexpr double gravityG = 1.0;
constexpr uint16_t matchedRuleBps = 7500;

bool positive(float value) {
    return std::isfinite(value) && value > 0.0f;
}

bool nonnegative(float value) {
    return std::isfinite(value) && value >= 0.0f;
}

bool share(float value) {
    return nonnegative(value) && value <= 1.0f;
}

bool still(const FeatureFrame& frame, const thresholds::Settings& limits) {
    return share(frame.activityShare) && frame.activityShare <= limits.restActivityShare;
}

bool discontinuity(std::optional<uint64_t> last, uint64_t now, uint32_t maxGap) {
    return last && (now <= *last || now - *last > maxGap);
}

double magnitude(const Acceleration& sample) {
    return std::hypot(static_cast<double>(sample.x), sample.y, sample.z);
}

double movement(const Acceleration& previous, const Acceleration& current) {
    return std::hypot(static_cast<double>(previous.x) - current.x,
                      static_cast<double>(previous.y) - current.y,
                      static_cast<double>(previous.z) - current.z);
}
}

std::optional<Baseline> ShortBaseline::push(const FeatureFrame& frame) {
    if (baseline_) return baseline_;

    const bool usable = still(frame, limits_) && positive(frame.heartRateBpm)
        && nonnegative(frame.skinResponses) && nonnegative(frame.fineTremorPowerG2);
    if (!usable || (start_ && discontinuity(last_, frame.timeMs, limits_.featureGapMs))) {
        *this = ShortBaseline(limits_);
    }
    if (!usable) return std::nullopt;

    if (!start_) start_ = frame.timeMs;
    last_ = frame.timeMs;
    ++frames_;
    heartRateSum_ += frame.heartRateBpm;
    responseSum_ += frame.skinResponses;
    finePowerSum_ += frame.fineTremorPowerG2;
    if (frame.timeMs - *start_ >= limits_.baselineRestMs) {
        baseline_ = Baseline{
            static_cast<float>(heartRateSum_ / frames_),
            static_cast<float>(responseSum_ / frames_),
            static_cast<float>(finePowerSum_ / frames_),
            BaselineKind::shortBaseline,
        };
    }
    return baseline_;
}

std::optional<Detection> DetectionModes::heartRateTooLow(const FeatureFrame& frame,
                                                        const Baseline& baseline) {
    if (discontinuity(heartRate_.last, frame.timeMs, limits_.featureGapMs)) heartRate_ = {};
    heartRate_.last = frame.timeMs;
    if (!still(frame, limits_) || !positive(frame.heartRateBpm) || !positive(baseline.heartRateBpm)
        || frame.heartRateBpm >= std::min(limits_.heartRateFloorBpm, baseline.heartRateBpm)) {
        heartRate_.since.reset();
        heartRate_.emitted = false;
        return std::nullopt;
    }

    if (!heartRate_.since) heartRate_.since = frame.timeMs;
    if (heartRate_.emitted || frame.timeMs - *heartRate_.since < limits_.heartRateLowMs) {
        return std::nullopt;
    }
    heartRate_.emitted = true;
    return Detection{EventType::heartRateTooLow, frame.timeMs, matchedRuleBps};
}

std::optional<Detection> DetectionModes::lowSugarWarning(const FeatureFrame& frame,
                                                         const Baseline& baseline) {
    if (discontinuity(warningLast_, frame.timeMs, limits_.featureGapMs)) warningActive_ = false;
    warningLast_ = frame.timeMs;
    if (!still(frame, limits_) || !positive(frame.heartRateBpm) || !positive(baseline.heartRateBpm)
        || !nonnegative(frame.skinResponses) || !nonnegative(baseline.skinResponses)
        || !nonnegative(frame.fineTremorPowerG2) || !nonnegative(baseline.fineTremorPowerG2)) {
        warningActive_ = false;
        return std::nullopt;
    }

    const float pulse = (frame.heartRateBpm - baseline.heartRateBpm) / limits_.warningHeartRateRiseBpm;
    const float sweat = (frame.skinResponses - baseline.skinResponses) / limits_.warningResponseRise;
    const float tremor = (frame.fineTremorPowerG2 - baseline.fineTremorPowerG2) / limits_.warningFineTremorRiseG2;
    const bool allIncreased = pulse >= 1.0f && sweat >= 1.0f && tremor >= 1.0f;
    const bool newWarning = allIncreased && !warningActive_;
    warningActive_ = allIncreased;
    if (!newWarning) return std::nullopt;

    const float score = (std::min(pulse, 2.0f) + std::min(sweat, 2.0f) + std::min(tremor, 2.0f)) / 3.0f;
    const auto confidence = static_cast<uint16_t>(std::lround(matchedRuleBps + 1250.0f * (score - 1.0f)));
    return Detection{EventType::lowSugarWarning, frame.timeMs, confidence};
}

std::optional<Detection> DetectionModes::fall(uint64_t timeMs, const Acceleration& sample) {
    const double g = magnitude(sample);
    if (discontinuity(fall_.last, timeMs, limits_.motionGapMs) || !std::isfinite(g)) fall_ = {};
    if (!std::isfinite(g)) return std::nullopt;

    const bool steady = fall_.last && std::abs(g - gravityG) <= limits_.fallStillGravityDeltaG
        && movement(fall_.previous, sample) <= limits_.fallStillDeltaG;
    fall_.last = timeMs;
    fall_.previous = sample;
    if (fall_.impact) {
        if (timeMs - *fall_.impact <= limits_.fallStillWithinMs) {
            if (!steady) fall_.still.reset();
            else if (!fall_.still) fall_.still = timeMs;
            if (!fall_.still || timeMs - *fall_.still < limits_.fallStillMs) return std::nullopt;

            fall_ = {};
            return Detection{EventType::fall, timeMs, matchedRuleBps};
        }
        fall_.impact.reset();
        fall_.still.reset();
    }

    if (fall_.freeFall && timeMs - *fall_.freeFall > limits_.fallImpactWithinMs) {
        fall_.freeFall.reset();
        fall_.impactArmed = false;
    }
    if (g <= limits_.fallFreeFallG) {
        if (!fall_.freeFall) fall_.freeFall = timeMs;
        if (timeMs - *fall_.freeFall >= limits_.fallFreeFallMs) fall_.impactArmed = true;
    } else if (fall_.impactArmed && g >= limits_.fallImpactG) {
        fall_.impact = timeMs;
        fall_.freeFall.reset();
        fall_.impactArmed = false;
    } else if (!fall_.impactArmed) {
        fall_.freeFall.reset();
    }
    return std::nullopt;
}

std::optional<Detection> DetectionModes::seizure(const FeatureFrame& frame) {
    if (discontinuity(seizure_.last, frame.timeMs, limits_.featureGapMs)) seizure_ = {};
    if (!nonnegative(frame.motionPowerG2) || !share(frame.rhythmicShare)
        || !positive(frame.skinConductance)) {
        seizure_ = {};
        return std::nullopt;
    }

    const bool rhythmicBurst = frame.motionPowerG2 >= limits_.seizureMotionPowerG2
        && frame.rhythmicShare >= limits_.seizureRhythmicShare;
    const auto previous = seizure_.last;
    seizure_.last = frame.timeMs;
    if (rhythmicBurst) {
        if (!seizure_.burst) {
            seizure_.burst = frame.timeMs;
            seizure_.reference = frame.skinConductance;
        }
        seizure_.reference = std::max(seizure_.reference, frame.skinConductance);
        seizure_.ended.reset();
        return std::nullopt;
    }
    if (seizure_.burst) {
        if (*previous - *seizure_.burst > limits_.seizureRhythmicMs) seizure_.ended = frame.timeMs;
        seizure_.burst.reset();
    }
    if (!seizure_.ended) return std::nullopt;
    if (frame.timeMs - *seizure_.ended > limits_.seizureConductanceWithinMs) {
        seizure_.ended.reset();
        return std::nullopt;
    }
    if ((frame.skinConductance - seizure_.reference) / seizure_.reference
        < limits_.seizureConductanceRiseRatio) return std::nullopt;

    seizure_.ended.reset();
    return Detection{EventType::seizure, frame.timeMs, matchedRuleBps};
}

std::optional<SleepTransition> DetectionModes::sleep(const FeatureFrame& frame,
                                                    const Baseline& baseline) {
    if ((sleep_.last && frame.timeMs <= *sleep_.last)
        || discontinuity(sleep_.lastUsable, frame.timeMs, limits_.sleepOnsetGapMs)) {
        sleep_ = {};
    } else if (discontinuity(sleep_.last, frame.timeMs, limits_.featureGapMs)) {
        sleep_.candidate.reset();
    }
    sleep_.last = frame.timeMs;
    const bool reliableActivity = share(frame.activityShare);
    const bool reliablePulse = positive(frame.heartRateBpm) && positive(baseline.heartRateBpm);
    if (reliableActivity || reliablePulse) sleep_.lastUsable = frame.timeMs;

    const bool entering = still(frame, limits_) && reliablePulse
        && frame.heartRateBpm <= baseline.heartRateBpm * limits_.sleepEntryHeartRateRatio;
    const bool waking = (reliableActivity && frame.activityShare >= limits_.sleepWakeActivityShare)
        || (reliablePulse && frame.heartRateBpm >= baseline.heartRateBpm * limits_.sleepWakeHeartRateRatio);

    if (!(sleep_.onset ? waking : entering)) {
        sleep_.candidate.reset();
        return std::nullopt;
    }
    if (!sleep_.candidate) sleep_.candidate = frame.timeMs;
    const auto transitionTime = *sleep_.candidate;
    const auto confirmationMs = sleep_.onset ? limits_.sleepWakeMs : limits_.sleepEntryMs;
    if (frame.timeMs - transitionTime < confirmationMs) return std::nullopt;

    sleep_.candidate.reset();
    if (sleep_.onset) {
        const auto duration = transitionTime - *sleep_.onset;
        sleep_.onset.reset();
        return SleepTransition{{EventType::wake, transitionTime, matchedRuleBps}, duration};
    }
    sleep_.onset = transitionTime;
    return SleepTransition{{EventType::sleep, transitionTime, matchedRuleBps}, std::nullopt};
}

std::optional<Detection> DetectionModes::shortSleep(const SleepTransition& transition) const {
    if (transition.event.type == EventType::wake && transition.sleepDurationMs
        && *transition.sleepDurationMs < limits_.shortSleepMs) {
        return Detection{EventType::shortSleep, transition.event.timeMs, transition.event.confidenceBps};
    }
    return std::nullopt;
}

std::optional<Detection> DetectionModes::sos(uint64_t timeMs, const Acceleration& sample) {
    const double g = magnitude(sample);
    if (discontinuity(sos_.last, timeMs, limits_.motionGapMs) || !std::isfinite(g)) sos_ = {};
    if (!std::isfinite(g)) return std::nullopt;

    sos_.last = timeMs;
    if (g - gravityG >= limits_.sosSpikeDeviationG) {
        if (!sos_.spike && sos_.quiet && timeMs - *sos_.quiet >= limits_.sosTapQuietMs) {
            sos_.spike = timeMs;
        }
        sos_.quiet.reset();
        return std::nullopt;
    }

    if (!sos_.quiet) sos_.quiet = timeMs;
    if (!sos_.spike) return std::nullopt;

    const auto tap = *sos_.spike;
    sos_.spike.reset();
    if (timeMs - tap > limits_.sosSpikeMaxWidthMs) {
        sos_.taps = 0;
        return std::nullopt;
    }
    const auto end = sos_.tapTimes.begin() + sos_.taps;
    const auto recent = std::find_if(sos_.tapTimes.begin(), end, [this, tap](uint64_t time) {
        return tap - time <= limits_.sosTapWindowMs;
    });
    if (recent != sos_.tapTimes.begin()) {
        std::move(recent, end, sos_.tapTimes.begin());
        sos_.taps = static_cast<std::size_t>(end - recent);
    }
    sos_.tapTimes[sos_.taps++] = tap;
    if (sos_.taps < sos_.tapTimes.size()) return std::nullopt;

    sos_.taps = 0;
    return Detection{EventType::sos, tap, matchedRuleBps};
}
}
