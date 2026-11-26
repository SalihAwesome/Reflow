#include <unity.h>

#include <array>
#include <cmath>

#include "band_telemetry.h"

using namespace reflow_band;

void setUp() {}
void tearDown() {}

void test_clock_rejects_unsynchronized_and_out_of_range_time() {
    BandClock clock;
    uint64_t timestamp = 0;
    TEST_ASSERT_FALSE(clock.at(1000, timestamp));
    TEST_ASSERT_TRUE(clock.synchronize(1700000000000ULL, -200, 1000));
    TEST_ASSERT_TRUE(clock.at(1500, timestamp));
    TEST_ASSERT_EQUAL_UINT64(1700000000300ULL, timestamp);
    TEST_ASSERT_FALSE(clock.synchronize(100, -200, 1600));
    TEST_ASSERT_TRUE(clock.at(1800, timestamp));
    TEST_ASSERT_EQUAL_UINT64(1700000000600ULL, timestamp);
}

void test_summaries_use_monotonic_minute_cadence_and_wire_format() {
    MinuteTelemetry minute(1000);
    minute.addMotion(2.0, 1.0, 5.0);
    minute.addMotion(6.0, 1.0, 2.0);
    minute.addHeartRate(72);
    minute.addActivity(5);
    minute.addResponses(3);

    Summary summary{};
    TEST_ASSERT_FALSE(minute.take(60999, 1700000000000ULL, summary));
    TEST_ASSERT_TRUE(minute.take(61000, 1700000000000ULL, summary));
    TEST_ASSERT_EQUAL_UINT64(1700000000000ULL, summary.time_ms);
    TEST_ASSERT_FALSE(summary.simulated);
    TEST_ASSERT_EQUAL_UINT16(2500, summary.tremor_share_bps);
    TEST_ASSERT_EQUAL_UINT16(1, summary.tremor_minutes);
    TEST_ASSERT_EQUAL_UINT16(72, summary.heart_rate_bpm);
    TEST_ASSERT_EQUAL_UINT16(5, summary.activity);
    TEST_ASSERT_EQUAL_UINT16(3, summary.skin_conductance_responses);
    uint8_t bytes[wire::summary::size]{};
    TEST_ASSERT_TRUE(encode_summary(summary, bytes, sizeof(bytes)) == Error::ok);
    TEST_ASSERT_FALSE(minute.take(61001, 1699999900000ULL, summary));
    TEST_ASSERT_TRUE(minute.take(121000, 1699999960000ULL, summary));
    TEST_ASSERT_EQUAL_UINT16(heart_rate_missing, summary.heart_rate_bpm);
    TEST_ASSERT_EQUAL_UINT16(0, summary.tremor_share_bps);
    TEST_ASSERT_EQUAL_UINT16(1, summary.tremor_minutes);
}

void test_common_fifo_sample_layouts() {
    const uint8_t motion[] = {0x20, 0, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
    const auto sample = unpackAcceleration(motion);
    TEST_ASSERT_FLOAT_WITHIN(0.0001f, 1.0f, sample.x);
    TEST_ASSERT_FLOAT_WITHIN(0.0001f, -1.0f, sample.y);
    TEST_ASSERT_FLOAT_WITHIN(0.0001f, 0, sample.z);

    const uint8_t ppg[] = {0x01, 0, 1, 0x03, 0x89, 0x12};
    TEST_ASSERT_EQUAL_UINT32(0x38912, unpackInfrared(ppg));
}

void test_activity_distinguishes_synthetic_still_noise_from_walking() {
    using reflow_dsp::Acceleration;
    using reflow_dsp::motionWindowSize;
    std::array<Acceleration, motionWindowSize> still{};
    std::array<Acceleration, motionWindowSize> walking{};
    constexpr float radiansPerSample = 2.0f * 3.14159265f * 2.0f / 50.0f;
    for (std::size_t index = 0; index < still.size(); ++index) {
        // Use the same waveform at two amplitudes so normalization would hide the difference.
        const float motion = std::sin(index * radiansPerSample);
        still[index] = {0.004f * motion, 0.0f, 1.0f};
        walking[index] = {0.4f * motion, 0.0f, 1.0f};
    }

    MinuteTelemetry stillMinute(0);
    MinuteTelemetry walkingMinute(0);
    stillMinute.addActivity(countBandActivity(still.data(), still.size()));
    walkingMinute.addActivity(countBandActivity(walking.data(), walking.size()));
    Summary stillSummary{};
    Summary walkingSummary{};
    TEST_ASSERT_TRUE(stillMinute.take(60000, 1700000000000ULL, stillSummary));
    TEST_ASSERT_TRUE(walkingMinute.take(60000, 1700000000000ULL, walkingSummary));
    TEST_ASSERT_EQUAL_UINT16(0, stillSummary.activity);
    TEST_ASSERT_GREATER_THAN_UINT16((walking.size() - 1) / 2, walkingSummary.activity);
}

void test_detection_activity_share_separates_rest_and_follows_the_configured_limit() {
    using reflow_dsp::Acceleration;
    using reflow_dsp::motionWindowSize;
    namespace thresholds = reflow_detection::thresholds;
    std::array<Acceleration, motionWindowSize> still{};
    std::array<Acceleration, motionWindowSize> walking{};
    constexpr float radiansPerSample = 2.0f * 3.14159265f * 2.0f / 50.0f;
    for (std::size_t index = 0; index < still.size(); ++index) {
        const float motion = std::sin(index * radiansPerSample);
        still[index] = {0.004f * motion, 0.0f, 1.0f};
        walking[index] = {0.4f * motion, 0.0f, 1.0f};
    }
    const auto transitions = static_cast<float>(motionWindowSize - 1);

    // The band firmware feeds this share to the detection frame as activityShare.
    const float stillShare = countBandActivity(still.data(), still.size()) / transitions;
    const float walkingShare = countBandActivity(walking.data(), walking.size()) / transitions;
    TEST_ASSERT_TRUE(stillShare <= thresholds::restActivityShare);
    TEST_ASSERT_TRUE(walkingShare > thresholds::restActivityShare);

    thresholds::Settings settings;
    TEST_ASSERT_TRUE(settings.set(thresholds::Id::activityTransitionG, 0.5f));
    TEST_ASSERT_EQUAL_UINT(0, countBandActivity(walking.data(), walking.size(), settings.activityTransitionG));
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_clock_rejects_unsynchronized_and_out_of_range_time);
    RUN_TEST(test_summaries_use_monotonic_minute_cadence_and_wire_format);
    RUN_TEST(test_common_fifo_sample_layouts);
    RUN_TEST(test_activity_distinguishes_synthetic_still_noise_from_walking);
    RUN_TEST(test_detection_activity_share_separates_rest_and_follows_the_configured_limit);
    return UNITY_END();
}
