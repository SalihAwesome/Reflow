#include "reflow_dsp.h"

#include <algorithm>
#include <cmath>
#include <complex>
#include <limits>

namespace reflow_dsp {
namespace {
constexpr double twoPi = 6.283185307179586;
constexpr double secondsPerMinute = 60.0;
constexpr std::size_t motionHopSize = motionWindowSize / 2;

using FftWindow = std::array<std::complex<float>, motionWindowSize>;

bool positiveAndFinite(float value) {
    return std::isfinite(value) && value > 0.0f;
}

void fft(FftWindow& bins) {
    // Bit-reverse the samples so each stage can combine adjacent sub-transforms.
    for (std::size_t index = 1, reversed = 0; index < bins.size(); ++index) {
        std::size_t bit = bins.size() / 2;
        for (; reversed & bit; bit >>= 1) {
            reversed ^= bit;
        }
        reversed ^= bit;
        if (index < reversed) {
            std::swap(bins[index], bins[reversed]);
        }
    }

    for (std::size_t length = 2; length <= bins.size(); length *= 2) {
        const std::size_t halfLength = length / 2;
        const double angle = -twoPi / length;
        const std::complex<float> step(std::cos(angle), std::sin(angle));
        for (std::size_t start = 0; start < bins.size(); start += length) {
            std::complex<float> rotation(1.0f, 0.0f);
            for (std::size_t offset = 0; offset < halfLength; ++offset) {
                const std::size_t evenIndex = start + offset;
                const std::size_t oddIndex = evenIndex + halfLength;
                const auto even = bins[evenIndex];
                const auto odd = bins[oddIndex] * rotation;
                bins[evenIndex] = even + odd;
                bins[oddIndex] = even - odd;
                rotation *= step;
            }
        }
    }
}

template <typename OnPeak>
bool visitCompletedRises(const float* samples, std::size_t count, float minimumRise, OnPeak onPeak) {
    if (!samples || count == 0 || !positiveAndFinite(minimumRise) || !std::isfinite(samples[0])) {
        return false;
    }

    float valley = samples[0];
    float peak = valley;
    std::size_t peakIndex = 0;
    for (std::size_t index = 1; index < count; ++index) {
        const float sample = samples[index];
        if (!std::isfinite(sample)) {
            return false;
        }
        if (sample > peak) {
            peak = sample;
            peakIndex = index;
        } else if (sample < peak) {
            if (static_cast<double>(peak) - valley >= minimumRise) {
                onPeak(peakIndex);
            }
            valley = peak = sample;
        }
    }
    return true;
}

bool isFiniteAcceleration(const Acceleration& sample) {
    return std::isfinite(sample.x) && std::isfinite(sample.y) && std::isfinite(sample.z);
}
}

bool available() {
    return true;
}

bool analyzeMotion(const MotionWindow& samples, float sampleRateHz, MotionSpectrum& spectrum) {
    if (!positiveAndFinite(sampleRateHz)) {
        return false;
    }

    double sum = 0.0;
    for (float sample : samples) {
        if (!std::isfinite(sample)) {
            return false;
        }
        sum += sample;
    }
    const double mean = sum / samples.size();

    FftWindow bins{};
    double windowEnergy = 0.0;
    for (std::size_t index = 0; index < samples.size(); ++index) {
        const double weight = 0.5 * (1.0 - std::cos(twoPi * index / (samples.size() - 1)));
        const double windowedSample = (samples[index] - mean) * weight;
        if (std::abs(windowedSample) > std::numeric_limits<float>::max()) {
            return false;
        }
        bins[index] = static_cast<float>(windowedSample);
        windowEnergy += weight * weight;
    }
    fft(bins);

    MotionSpectrum result{};
    double peakPower = 0.0;
    std::size_t peakBin = 0;
    const double binWidthHz = static_cast<double>(sampleRateHz) / bins.size();
    const double normalization = bins.size() * windowEnergy;
    const std::size_t nyquistBin = bins.size() / 2;
    const auto binPower = [&](std::size_t index) {
        const double real = bins[index].real();
        const double imaginary = bins[index].imag();
        // Negative-frequency power folds into each positive bin except Nyquist.
        const double weight = index == nyquistBin ? 1.0 : 2.0;
        return weight * (real * real + imaginary * imaginary) / normalization;
    };
    for (std::size_t index = 1; index <= nyquistBin; ++index) {
        const double power = binPower(index);
        const double frequencyHz = index * binWidthHz;
        result.totalPower += power;
        if (power > peakPower) {
            peakPower = power;
            peakBin = index;
            result.peakHz = static_cast<float>(frequencyHz);
        }
        if (frequencyHz >= 3.5 && frequencyHz <= 7.5) {
            result.tremorBandPower += power;
        } else if (frequencyHz >= 8.0 && frequencyHz <= 12.0) {
            result.fineTremorBandPower += power;
        }
    }
    if (!std::isfinite(result.totalPower)) {
        return false;
    }
    if (peakBin != 0) {
        // Adjacent bins capture leakage from the Hann window for an off-bin frequency.
        double nearbyPower = peakPower;
        if (peakBin > 1) nearbyPower += binPower(peakBin - 1);
        if (peakBin < nyquistBin) nearbyPower += binPower(peakBin + 1);
        result.rhythmicShare = static_cast<float>(std::min(1.0, nearbyPower / result.totalPower));
    }

    spectrum = result;
    return true;
}

MotionAnalyzer::MotionAnalyzer(float sampleRateHz) : sampleRateHz_(sampleRateHz) {}

bool MotionAnalyzer::push(float sample, MotionSpectrum& spectrum) {
    if (!std::isfinite(sample)) {
        sampleCount_ = 0;
        return false;
    }
    samples_[sampleCount_++] = sample;
    if (sampleCount_ < samples_.size()) {
        return false;
    }

    const bool ready = analyzeMotion(samples_, sampleRateHz_, spectrum);
    std::copy(samples_.begin() + motionHopSize, samples_.end(), samples_.begin());
    sampleCount_ = samples_.size() - motionHopSize;
    return ready;
}

bool estimateHeartRate(const float* samples, std::size_t count, float sampleRateHz,
                       float minimumRise, std::size_t minimumPeakDistanceSamples,
                       float& beatsPerMinute) {
    if (!positiveAndFinite(sampleRateHz) || minimumPeakDistanceSamples == 0) {
        return false;
    }

    std::size_t pulseCount = 0;
    std::size_t firstPeak = 0;
    std::size_t lastPeak = 0;
    const bool valid = visitCompletedRises(samples, count, minimumRise, [&](std::size_t index) {
        if (pulseCount == 0) {
            firstPeak = index;
        } else if (index - lastPeak < minimumPeakDistanceSamples) {
            return;
        }
        lastPeak = index;
        ++pulseCount;
    });
    if (!valid || pulseCount < 2) {
        return false;
    }

    const double meanInterval = static_cast<double>(lastPeak - firstPeak) / (pulseCount - 1);
    const double bpm = secondsPerMinute * sampleRateHz / meanInterval;
    if (bpm > std::numeric_limits<float>::max()) {
        return false;
    }
    beatsPerMinute = static_cast<float>(bpm);
    return true;
}

bool countSkinConductanceResponses(const float* samples, std::size_t count, float minimumRise,
                                   std::size_t& responses) {
    std::size_t result = 0;
    if (!visitCompletedRises(samples, count, minimumRise, [&](std::size_t) { ++result; })) {
        return false;
    }
    responses = result;
    return true;
}

bool countActivity(const Acceleration* samples, std::size_t count, float minimumChange,
                   std::size_t& activeTransitions) {
    if (!samples || count == 0 || !positiveAndFinite(minimumChange) || !isFiniteAcceleration(samples[0])) {
        return false;
    }

    const double minimumChangeSquared = static_cast<double>(minimumChange) * minimumChange;
    std::size_t result = 0;
    for (std::size_t index = 1; index < count; ++index) {
        const auto& current = samples[index];
        const auto& previous = samples[index - 1];
        if (!isFiniteAcceleration(current)) {
            return false;
        }
        const double x = static_cast<double>(current.x) - previous.x;
        const double y = static_cast<double>(current.y) - previous.y;
        const double z = static_cast<double>(current.z) - previous.z;
        if (x * x + y * y + z * z >= minimumChangeSquared) {
            ++result;
        }
    }
    activeTransitions = result;
    return true;
}
}
