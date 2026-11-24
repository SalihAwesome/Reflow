#include <unity.h>

#include "band_protocol.h"
#include "ts_vectors.h"

using namespace reflow_band;

void setUp() {}
void tearDown() {}

void decodes_typescript_telemetry_and_encodes_the_same_bytes() {
    Summary summary{};
    TEST_ASSERT_EQUAL(Error::ok, decode_summary(vectors::summary, sizeof vectors::summary, summary));
    TEST_ASSERT_EQUAL_UINT64(1795510800123ULL, summary.time_ms);
    TEST_ASSERT_TRUE(summary.simulated);
    TEST_ASSERT_EQUAL_UINT16(1234, summary.tremor_share_bps);
    TEST_ASSERT_EQUAL_UINT16(4, summary.tremor_minutes);
    TEST_ASSERT_EQUAL_UINT16(0, summary.heart_rate_bpm);
    TEST_ASSERT_EQUAL_UINT16(7, summary.skin_conductance_responses);
    TEST_ASSERT_EQUAL_UINT16(9, summary.activity);
    TEST_ASSERT_EQUAL_UINT8(87, summary.battery_percent);
    uint8_t bytes[max_record_bytes]{};
    TEST_ASSERT_EQUAL(Error::ok, encode_summary(summary, bytes, sizeof bytes));
    TEST_ASSERT_EQUAL_UINT8_ARRAY(vectors::summary, bytes, sizeof vectors::summary);

    Event event{};
    TEST_ASSERT_EQUAL(Error::ok, decode_event(vectors::event, sizeof vectors::event, event));
    TEST_ASSERT_EQUAL_UINT64(1795510800137ULL, event.time_ms);
    TEST_ASSERT_FALSE(event.simulated);
    TEST_ASSERT_EQUAL(EventType::doseFired, event.type);
    TEST_ASSERT_EQUAL_UINT16(9876, event.confidence_bps);
    TEST_ASSERT_EQUAL_UINT16(2345, event.tremor_share_bps);
    TEST_ASSERT_EQUAL_UINT16(73, event.heart_rate_bpm);
    TEST_ASSERT_EQUAL_UINT16(8, event.skin_conductance_responses);
    TEST_ASSERT_EQUAL_UINT16(10, event.activity);
    TEST_ASSERT_EQUAL(Error::ok, encode_event(event, bytes, sizeof bytes));
    TEST_ASSERT_EQUAL_UINT8_ARRAY(vectors::event, bytes, sizeof vectors::event);

    Raw raw{};
    TEST_ASSERT_EQUAL(Error::ok, decode_raw(vectors::raw, sizeof vectors::raw, raw));
    TEST_ASSERT_TRUE(raw.simulated);
    TEST_ASSERT_EQUAL_UINT64(1795510800123ULL, raw.time_ms);
    TEST_ASSERT_EQUAL_UINT8(3, raw.channel);
    TEST_ASSERT_EQUAL_UINT8(3, raw.length);
    const uint8_t payload[]{1, 128, 255};
    TEST_ASSERT_EQUAL_UINT8_ARRAY(payload, raw.payload, sizeof payload);
    TEST_ASSERT_EQUAL(Error::ok, encode_raw(raw, bytes, sizeof bytes));
    TEST_ASSERT_EQUAL_UINT8_ARRAY(vectors::raw, bytes, sizeof vectors::raw);
}

void decodes_typescript_config_and_encodes_the_same_bytes() {
    Config config{};
    TEST_ASSERT_EQUAL(Error::ok, decode_config(vectors::config, sizeof vectors::config, config));
    TEST_ASSERT_EQUAL_UINT64(1795510800123ULL, config.corrected_utc_ms);
    TEST_ASSERT_EQUAL_INT64(-123456789, config.demo_offset_ms);
    TEST_ASSERT_EQUAL_UINT16(0x0149, config.active_modes);
    TEST_ASSERT_TRUE(config.raw_stream_enabled);
    TEST_ASSERT_EQUAL_UINT8(2, config.dose_count);
    TEST_ASSERT_EQUAL_UINT8(2, config.threshold_count);
    TEST_ASSERT_EQUAL_UINT64(1795510801123ULL, config.dose_times_ms[0]);
    TEST_ASSERT_EQUAL_UINT64(1795510830123ULL, config.dose_times_ms[1]);
    TEST_ASSERT_EQUAL_UINT8(7, config.thresholds[0].id);
    TEST_ASSERT_EQUAL_FLOAT(0.3125f, config.thresholds[0].value);
    TEST_ASSERT_EQUAL_UINT8(8, config.thresholds[1].id);
    TEST_ASSERT_EQUAL_FLOAT(-2.75f, config.thresholds[1].value);
    uint8_t bytes[max_config_bytes]{};
    size_t length = 0;
    TEST_ASSERT_EQUAL(Error::ok, encode_config(config, bytes, sizeof bytes, length));
    TEST_ASSERT_EQUAL_UINT(sizeof vectors::config, length);
    TEST_ASSERT_EQUAL_UINT8_ARRAY(vectors::config, bytes, length);
}

void rejects_truncation_without_applying_partial_config() {
    Summary summary{};
    Event event{};
    Raw raw{};
    Config config{};
    config.active_modes = 0x0002;
    for (size_t size = 0; size < sizeof vectors::summary; ++size) {
        TEST_ASSERT_EQUAL(Error::short_record, decode_summary(vectors::summary, size, summary));
    }
    for (size_t size = 0; size < sizeof vectors::event; ++size) {
        TEST_ASSERT_EQUAL(Error::short_record, decode_event(vectors::event, size, event));
    }
    for (size_t size = 0; size < sizeof vectors::raw; ++size) {
        TEST_ASSERT_EQUAL(Error::short_record, decode_raw(vectors::raw, size, raw));
    }
    for (size_t size = 0; size < sizeof vectors::config; ++size) {
        TEST_ASSERT_EQUAL(Error::short_record, decode_config(vectors::config, size, config));
        TEST_ASSERT_EQUAL_UINT16(0x0002, config.active_modes);
    }
    uint8_t duplicate[sizeof vectors::config]{};
    for (size_t index = 0; index < sizeof duplicate; ++index) {
        duplicate[index] = vectors::config[index];
    }
    duplicate[sizeof duplicate - 5] = 7;
    TEST_ASSERT_EQUAL(Error::invalid_config, decode_config(duplicate, sizeof duplicate, config));
    TEST_ASSERT_EQUAL_UINT16(0x0002, config.active_modes);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(decodes_typescript_telemetry_and_encodes_the_same_bytes);
    RUN_TEST(decodes_typescript_config_and_encodes_the_same_bytes);
    RUN_TEST(rejects_truncation_without_applying_partial_config);
    return UNITY_END();
}
