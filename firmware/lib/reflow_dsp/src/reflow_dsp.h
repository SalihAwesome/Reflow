#pragma once

#include <array>
#include <cstddef>

namespace reflow_dsp {
bool available();

constexpr std::size_t motionWindowSize = 256;
using MotionWindow = std::array<float, motionWindowSize>;

struct MotionSpectrum {
    // Zero when the window has no non-DC power.
    float peakHz;
    // One-sided mean-square power in squared units of the input signal.
    double totalPower;
    double tremorBandPower;
    double fineTremorBandPower;
    // Share of non-DC power in the strongest bin and its two neighbors.
    float rhythmicShare;
};

// Analyze one uniformly sampled motion signal. On invalid input, leave spectrum unchanged.
bool analyzeMotion(const MotionWindow& samples, float sampleRateHz, MotionSpectrum& spectrum);

class MotionAnalyzer {
public:
    explicit MotionAnalyzer(float sampleRateHz);
    // Return true when a full window is ready. A non-finite sample breaks the stream.
    bool push(float sample, MotionSpectrum& spectrum);

private:
    float sampleRateHz_;
    MotionWindow samples_{};
    std::size_t sampleCount_ = 0;
};

struct Acceleration {
    float x;
    float y;
    float z;
};

// These functions take caller-supplied thresholds in input units and leave outputs unchanged on failure.
// Heart rate needs at least two completed upward pulses at the supplied sample rate.
bool estimateHeartRate(const float* samples, std::size_t count, float sampleRateHz,
                       float minimumRise, std::size_t minimumPeakDistanceSamples,
                       float& beatsPerMinute);
// Count completed valley-to-peak rises that meet the minimum rise.
bool countSkinConductanceResponses(const float* samples, std::size_t count, float minimumRise,
                                   std::size_t& responses);
// Count adjacent acceleration vectors whose Euclidean change meets the minimum change.
bool countActivity(const Acceleration* samples, std::size_t count, float minimumChange,
                   std::size_t& activeTransitions);
}
