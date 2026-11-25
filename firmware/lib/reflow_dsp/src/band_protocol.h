#pragma once

#include <stddef.h>
#include <stdint.h>

#include "band_protocol_layout.h"

namespace reflow_band {

enum class Error { ok, short_record, unknown_record, trailing_bytes, invalid_field, invalid_config };

constexpr size_t raw_payload_bytes = wire::raw::size - wire::raw::payload;
constexpr size_t max_config_bytes = wire::config_header::size + max_config_items * wire::config_dose::size;
static_assert(wire::config_dose::size >= wire::config_threshold::size, "Config buffer must fit either item type");

struct Summary {
    uint64_t time_ms;
    bool simulated;
    uint16_t tremor_share_bps;
    uint16_t tremor_minutes;
    uint16_t heart_rate_bpm;  // heart_rate_missing represents an absent reading.
    uint16_t skin_conductance_responses;
    uint16_t activity;
    uint8_t battery_percent;
};

struct Event {
    uint64_t time_ms;
    bool simulated;
    EventType type;
    uint16_t confidence_bps;
    uint16_t tremor_share_bps;
    uint16_t heart_rate_bpm;
    uint16_t skin_conductance_responses;
    uint16_t activity;
};

struct Raw {
    uint64_t time_ms;
    bool simulated;
    uint8_t channel;
    uint8_t length;
    uint8_t payload[raw_payload_bytes];
};

struct Threshold {
    uint8_t id;
    float value;
};

struct Config {
    uint64_t corrected_utc_ms;
    int64_t demo_offset_ms;
    uint16_t active_modes;
    bool raw_stream_enabled;
    uint8_t dose_count;
    uint8_t threshold_count;
    uint64_t dose_times_ms[max_config_items];
    Threshold thresholds[max_config_items];
};

Error decode_summary(const uint8_t* bytes, size_t length, Summary& summary);
Error decode_event(const uint8_t* bytes, size_t length, Event& event);
Error decode_raw(const uint8_t* bytes, size_t length, Raw& raw);
Error decode_config(const uint8_t* bytes, size_t length, Config& config);

Error encode_summary(const Summary& summary, uint8_t* bytes, size_t capacity);
Error encode_event(const Event& event, uint8_t* bytes, size_t capacity);
Error encode_raw(const Raw& raw, uint8_t* bytes, size_t capacity);
Error encode_config(const Config& config, uint8_t* bytes, size_t capacity, size_t& length);

}
