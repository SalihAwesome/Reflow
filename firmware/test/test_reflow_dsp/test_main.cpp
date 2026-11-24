#include <unity.h>

#include <array>
#include <cmath>
#include <limits>

#include "reflow_dsp.h"

namespace {
constexpr float sampleRateHz = 50.0f;
constexpr double twoPi = 6.283185307179586;

float sineSample(double frequencyHz, std::size_t index, double rateHz) {
    return static_cast<float>(std::sin(twoPi * frequencyHz * index / rateHz));
}

reflow_dsp::MotionWindow motionSine(double frequencyHz) {
    reflow_dsp::MotionWindow samples{};
    for (std::size_t index = 0; index < samples.size(); ++index) {
        samples[index] = 2.0f + sineSample(frequencyHz, index, sampleRateHz);
    }
    return samples;
}
}

void setUp() {}
void tearDown() {}

void test_reflow_dsp_builds_on_the_host() {
    TEST_ASSERT_TRUE(reflow_dsp::available());
}

void test_finds_the_peak_of_a_five_hertz_sine() {
    reflow_dsp::MotionSpectrum spectrum{};
    TEST_ASSERT_TRUE(reflow_dsp::analyzeMotion(motionSine(5.0), sampleRateHz, spectrum));
    TEST_ASSERT_FLOAT_WITHIN(0.2f, 5.0f, spectrum.peakHz);
    TEST_ASSERT_FLOAT_WITHIN(0.002f, 0.5f, spectrum.tremorBandPower);
}

void test_ten_hertz_power_is_in_the_eight_to_twelve_hertz_band() {
    reflow_dsp::MotionSpectrum spectrum{};
    TEST_ASSERT_TRUE(reflow_dsp::analyzeMotion(motionSine(10.0), sampleRateHz, spectrum));
    TEST_ASSERT_FLOAT_WITHIN(0.002f, 0.5f, spectrum.fineTremorBandPower);
    TEST_ASSERT_FLOAT_WITHIN(0.002f, spectrum.totalPower, spectrum.fineTremorBandPower);
    TEST_ASSERT_FLOAT_WITHIN(0.002f, 0.0f, spectrum.tremorBandPower);
}

void test_stationary_motion_has_no_ac_power() {
    reflow_dsp::MotionWindow samples{};
    samples.fill(2.0f);
    reflow_dsp::MotionSpectrum spectrum{};
    TEST_ASSERT_TRUE(reflow_dsp::analyzeMotion(samples, sampleRateHz, spectrum));
    TEST_ASSERT_FLOAT_WITHIN(0.000001f, 0.0f, spectrum.totalPower);
    TEST_ASSERT_FLOAT_WITHIN(0.000001f, 0.0f, spectrum.peakHz);
}

void test_motion_windows_emit_at_256_samples_then_after_128_more() {
    reflow_dsp::MotionAnalyzer analyzer(sampleRateHz);
    reflow_dsp::MotionSpectrum spectrum{};
    for (std::size_t index = 0; index < 384; ++index) {
        const bool ready = analyzer.push(sineSample(5.0, index, sampleRateHz), spectrum);
        if (index == 255 || index == 383) {
            TEST_ASSERT_TRUE(ready);
            TEST_ASSERT_FLOAT_WITHIN(0.2f, 5.0f, spectrum.peakHz);
        } else {
            TEST_ASSERT_FALSE(ready);
        }
    }
}

void test_motion_window_restarts_after_an_invalid_sample() {
    reflow_dsp::MotionAnalyzer analyzer(sampleRateHz);
    reflow_dsp::MotionSpectrum spectrum{};
    TEST_ASSERT_FALSE(analyzer.push(0.0f, spectrum));
    TEST_ASSERT_FALSE(analyzer.push(std::numeric_limits<float>::quiet_NaN(), spectrum));
    for (std::size_t index = 0; index < 255; ++index) {
        TEST_ASSERT_FALSE(analyzer.push(0.0f, spectrum));
    }
    TEST_ASSERT_TRUE(analyzer.push(0.0f, spectrum));
}

void test_estimates_seventy_two_beats_per_minute_from_synthetic_ppg() {
    constexpr float ppgSampleRateHz = 100.0f;
    std::array<float, 800> samples{};
    for (std::size_t index = 0; index < samples.size(); ++index) {
        samples[index] = 12000.0f + 100.0f * sineSample(72.0 / 60.0, index, ppgSampleRateHz);
    }
    float beatsPerMinute = 0.0f;
    TEST_ASSERT_TRUE(reflow_dsp::estimateHeartRate(
        samples.data(), samples.size(), ppgSampleRateHz, 20.0f, 30, beatsPerMinute));
    TEST_ASSERT_FLOAT_WITHIN(2.0f, 72.0f, beatsPerMinute);
}

void test_flat_ppg_has_no_heart_rate_estimate() {
    const float samples[] = {12000.0f, 12000.0f, 12000.0f, 12000.0f};
    float beatsPerMinute = 0.0f;
    TEST_ASSERT_FALSE(reflow_dsp::estimateHeartRate(samples, 4, 100.0f, 20.0f, 30, beatsPerMinute));
}

void test_counts_distinct_skin_conductance_rises_including_a_plateau() {
    const float samples[] = {1.0f, 1.2f, 1.2f, 1.0f, 1.05f, 1.0f, 1.3f, 1.1f};
    std::size_t count = 0;
    TEST_ASSERT_TRUE(reflow_dsp::countSkinConductanceResponses(samples, 8, 0.1f, count));
    TEST_ASSERT_EQUAL_UINT(2, count);
}

void test_counts_imu_changes_above_the_caller_threshold() {
    const reflow_dsp::Acceleration samples[] = {
        {0.0f, 0.0f, 1.0f}, {0.0f, 0.0f, 1.0f}, {0.4f, 0.0f, 1.0f},
        {0.4f, 0.0f, 1.0f}, {0.4f, 0.3f, 1.0f}, {0.4f, 0.31f, 1.0f},
    };
    std::size_t count = 0;
    TEST_ASSERT_TRUE(reflow_dsp::countActivity(samples, 6, 0.2f, count));
    TEST_ASSERT_EQUAL_UINT(2, count);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_reflow_dsp_builds_on_the_host);
    RUN_TEST(test_finds_the_peak_of_a_five_hertz_sine);
    RUN_TEST(test_ten_hertz_power_is_in_the_eight_to_twelve_hertz_band);
    RUN_TEST(test_stationary_motion_has_no_ac_power);
    RUN_TEST(test_motion_windows_emit_at_256_samples_then_after_128_more);
    RUN_TEST(test_motion_window_restarts_after_an_invalid_sample);
    RUN_TEST(test_estimates_seventy_two_beats_per_minute_from_synthetic_ppg);
    RUN_TEST(test_flat_ppg_has_no_heart_rate_estimate);
    RUN_TEST(test_counts_distinct_skin_conductance_rises_including_a_plateau);
    RUN_TEST(test_counts_imu_changes_above_the_caller_threshold);
    return UNITY_END();
}
