#include <unity.h>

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

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_clock_rejects_unsynchronized_and_out_of_range_time);
    RUN_TEST(test_summaries_use_monotonic_minute_cadence_and_wire_format);
    RUN_TEST(test_common_fifo_sample_layouts);
    return UNITY_END();
}
