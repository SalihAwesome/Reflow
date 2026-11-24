#include "band_telemetry.h"

#include <algorithm>
#include <cmath>

#include "thresholds.h"

namespace reflow_band {
namespace {

constexpr uint64_t maxWireTime = (uint64_t{1} << 48) - 1;
constexpr uint64_t minuteMs = 60000;  // D15
constexpr float accelerationCountsPerG = 8192.0f;  // MPU-6050 AFS_SEL=1 (±4 g).

uint16_t addCount(uint16_t previous, unsigned count) {
    return static_cast<uint16_t>(previous + std::min(count, unsigned(UINT16_MAX - previous)));
}

float accelerationAxis(const uint8_t* data) {
    const int value = (int(data[0]) << 8) | data[1];
    return (value >= 0x8000 ? value - 0x10000 : value) / accelerationCountsPerG;
}

}

bool BandClock::synchronize(uint64_t utcMs, int64_t offsetMs, uint64_t uptimeMs) {
    if (utcMs == 0 || utcMs > maxWireTime ||
        offsetMs < -static_cast<int64_t>(utcMs) ||
        offsetMs > static_cast<int64_t>(maxWireTime - utcMs)) {
        return false;
    }
    anchorMs_ = static_cast<uint64_t>(static_cast<int64_t>(utcMs) + offsetMs);
    uptimeMs_ = uptimeMs;
    synchronized_ = true;
    return true;
}

bool BandClock::at(uint64_t uptimeMs, uint64_t& timestamp) const {
    if (!synchronized_) return false;
    if (uptimeMs < uptimeMs_) {
        const uint64_t age = uptimeMs_ - uptimeMs;
        if (age > anchorMs_) return false;
        timestamp = anchorMs_ - age;
        return true;
    }
    if (uptimeMs - uptimeMs_ > maxWireTime - anchorMs_) return false;
    timestamp = anchorMs_ + (uptimeMs - uptimeMs_);
    return true;
}

MinuteTelemetry::MinuteTelemetry(uint64_t startMs) : nextMs_(startMs + minuteMs) {}

void MinuteTelemetry::addMotion(double power, double tremorPower, float peakHz) {
    motionPower_ += power;
    tremorPower_ += tremorPower;
    hadDominantTremor_ |= peakHz >= 3.5f && peakHz <= 7.5f && power > 0 && tremorPower >= power / 2;
}

void MinuteTelemetry::addHeartRate(uint16_t bpm) { heartRate_ = bpm; }
void MinuteTelemetry::addActivity(unsigned count) { activity_ = addCount(activity_, count); }
void MinuteTelemetry::addResponses(unsigned count) { responses_ = addCount(responses_, count); }

bool MinuteTelemetry::take(uint64_t uptimeMs, uint64_t timestamp, Summary& summary) {
    if (uptimeMs < nextMs_) {
        return false;
    }
    nextMs_ += ((uptimeMs - nextMs_) / minuteMs + 1) * minuteMs;
    tremorMinutes_ = addCount(tremorMinutes_, hadDominantTremor_ ? 1 : 0);
    const auto share = motionPower_ > 0 ? std::min(1.0, tremorPower_ / motionPower_) : 0;
    // The board has no battery ADC. Keep its required wire byte zero until a gauge is available.
    summary = {timestamp, false, static_cast<uint16_t>(std::lround(share * basis_points_max)),
               tremorMinutes_, heartRate_, responses_, activity_, 0};
    motionPower_ = 0;
    tremorPower_ = 0;
    hadDominantTremor_ = false;
    heartRate_ = heart_rate_missing;
    activity_ = 0;
    responses_ = 0;
    return true;
}

std::size_t countBandActivity(const reflow_dsp::Acceleration* samples, std::size_t sampleCount) {
    std::size_t activeTransitions = 0;
    reflow_dsp::countActivity(samples, sampleCount, reflow_detection::thresholds::activityTransitionG,
                              activeTransitions);
    return activeTransitions;
}

reflow_dsp::Acceleration unpackAcceleration(const uint8_t* frame) {
    return {accelerationAxis(frame), accelerationAxis(frame + 2), accelerationAxis(frame + 4)};
}

uint32_t unpackInfrared(const uint8_t* frame) {
    return (uint32_t(frame[3] & 0x03) << 16) | (uint32_t(frame[4]) << 8) | frame[5];
}

}
