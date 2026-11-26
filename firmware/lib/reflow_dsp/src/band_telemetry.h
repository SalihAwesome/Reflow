#pragma once

#include "band_protocol.h"
#include "reflow_dsp.h"
#include "thresholds.h"

namespace reflow_band {

class BandClock {
public:
    bool synchronize(uint64_t utcMs, int64_t offsetMs, uint64_t uptimeMs);
    bool at(uint64_t uptimeMs, uint64_t& timestamp) const;

private:
    uint64_t anchorMs_ = 0;
    uint64_t uptimeMs_ = 0;
    bool synchronized_ = false;
};

class MinuteTelemetry {
public:
    explicit MinuteTelemetry(uint64_t startMs);
    void addMotion(double power, double tremorPower, float peakHz);
    void addHeartRate(uint16_t bpm);
    void addActivity(unsigned count);
    void addResponses(unsigned count);
    bool take(uint64_t uptimeMs, uint64_t timestamp, Summary& summary);

private:
    uint64_t nextMs_;
    double motionPower_ = 0;
    double tremorPower_ = 0;
    bool hadDominantTremor_ = false;
    uint16_t tremorMinutes_ = 0;
    uint16_t heartRate_ = heart_rate_missing;
    uint16_t activity_ = 0;
    uint16_t responses_ = 0;
};

std::size_t countBandActivity(const reflow_dsp::Acceleration* samples, std::size_t sampleCount,
                              float minimumChangeG = reflow_detection::thresholds::activityTransitionG);
reflow_dsp::Acceleration unpackAcceleration(const uint8_t* frame);
uint32_t unpackInfrared(const uint8_t* frame);

}
