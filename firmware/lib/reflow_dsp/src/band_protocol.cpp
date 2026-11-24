#include "band_protocol.h"

#include <cmath>
#include <cstring>
#include <limits>

namespace reflow_band {
namespace {

namespace summary_wire = wire::summary;
namespace event_wire = wire::event;
namespace raw_wire = wire::raw;
namespace header_wire = wire::config_header;
namespace dose_wire = wire::config_dose;
namespace threshold_wire = wire::config_threshold;

constexpr uint64_t uint48_max = (uint64_t{1} << 48) - 1;
constexpr int64_t int48_limit = int64_t{1} << 47;
constexpr size_t time_bytes = 6;
static_assert(sizeof(float) == 4 && std::numeric_limits<float>::is_iec559, "Wire thresholds use binary32");

uint64_t read_unsigned(const uint8_t* bytes, size_t width) {
    uint64_t value = 0;
    for (size_t byte = 0; byte < width; ++byte) {
        value |= uint64_t{bytes[byte]} << (8 * byte);
    }
    return value;
}

void write_unsigned(uint8_t* bytes, size_t width, uint64_t value) {
    for (size_t byte = 0; byte < width; ++byte) {
        bytes[byte] = static_cast<uint8_t>(value >> (8 * byte));
    }
}

uint16_t read_u16(const uint8_t* bytes) {
    return static_cast<uint16_t>(read_unsigned(bytes, 2));
}

Error check_record(const uint8_t* bytes, size_t length, uint8_t id, size_t expected) {
    if (length < expected) return Error::short_record;
    if (length > expected) return Error::trailing_bytes;
    if (bytes[0] != id) return Error::unknown_record;
    return Error::ok;
}

bool valid_raw(uint8_t channel, size_t length) {
    return is_raw_channel(channel) && length > 0 && length <= raw_payload_bytes;
}

bool valid_config_shape(unsigned dose_count, unsigned threshold_count, uint16_t modes) {
    return dose_count + threshold_count <= max_config_items && (modes & ~mode_mask) == 0;
}

size_t config_size(const Config& config) {
    return header_wire::size + config.dose_count * dose_wire::size + config.threshold_count * threshold_wire::size;
}

Error add_threshold(bool (&seen)[256], const Threshold& threshold) {
    if (threshold.id == 0 || !std::isfinite(threshold.value)) return Error::invalid_field;
    if (seen[threshold.id]) return Error::invalid_config;
    seen[threshold.id] = true;
    return Error::ok;
}

}

Error decode_summary(const uint8_t* bytes, size_t length, Summary& summary) {
    const auto error = check_record(bytes, length, summary_wire::id, summary_wire::size);
    if (error != Error::ok) return error;
    const auto flags = bytes[summary_wire::flags];
    const auto tremor_share = read_u16(bytes + summary_wire::tremor_share_bps);
    const auto battery = bytes[summary_wire::battery_percent];
    if ((flags & ~simulated_flag) || tremor_share > basis_points_max || battery > battery_percent_max) {
        return Error::invalid_field;
    }
    summary = {
        read_unsigned(bytes + summary_wire::time_ms, time_bytes),
        (flags & simulated_flag) != 0,
        tremor_share,
        read_u16(bytes + summary_wire::tremor_minutes),
        read_u16(bytes + summary_wire::heart_rate_bpm),
        read_u16(bytes + summary_wire::skin_conductance_responses),
        read_u16(bytes + summary_wire::activity),
        battery,
    };
    return Error::ok;
}

Error encode_summary(const Summary& summary, uint8_t* bytes, size_t capacity) {
    if (capacity < summary_wire::size) return Error::short_record;
    if (summary.time_ms > uint48_max || summary.tremor_share_bps > basis_points_max ||
        summary.battery_percent > battery_percent_max) return Error::invalid_field;
    bytes[0] = summary_wire::id;
    bytes[summary_wire::flags] = summary.simulated ? simulated_flag : 0;
    write_unsigned(bytes + summary_wire::time_ms, time_bytes, summary.time_ms);
    write_unsigned(bytes + summary_wire::tremor_share_bps, 2, summary.tremor_share_bps);
    write_unsigned(bytes + summary_wire::tremor_minutes, 2, summary.tremor_minutes);
    write_unsigned(bytes + summary_wire::heart_rate_bpm, 2, summary.heart_rate_bpm);
    write_unsigned(bytes + summary_wire::skin_conductance_responses, 2, summary.skin_conductance_responses);
    write_unsigned(bytes + summary_wire::activity, 2, summary.activity);
    bytes[summary_wire::battery_percent] = summary.battery_percent;
    return Error::ok;
}

Error decode_event(const uint8_t* bytes, size_t length, Event& event) {
    const auto error = check_record(bytes, length, event_wire::id, event_wire::size);
    if (error != Error::ok) return error;
    const auto flags = bytes[event_wire::flags];
    const auto code = bytes[event_wire::type];
    const auto confidence = read_u16(bytes + event_wire::confidence_bps);
    const auto tremor_share = read_u16(bytes + event_wire::tremor_share_bps);
    if ((flags & ~simulated_flag) || !is_event_code(code) || confidence > basis_points_max || tremor_share > basis_points_max) {
        return Error::invalid_field;
    }
    event = {
        read_unsigned(bytes + event_wire::time_ms, time_bytes),
        (flags & simulated_flag) != 0,
        static_cast<EventType>(code),
        confidence,
        tremor_share,
        read_u16(bytes + event_wire::heart_rate_bpm),
        read_u16(bytes + event_wire::skin_conductance_responses),
        read_u16(bytes + event_wire::activity),
    };
    return Error::ok;
}

Error encode_event(const Event& event, uint8_t* bytes, size_t capacity) {
    if (capacity < event_wire::size) return Error::short_record;
    const auto code = static_cast<uint8_t>(event.type);
    if (event.time_ms > uint48_max || !is_event_code(code) || event.confidence_bps > basis_points_max ||
        event.tremor_share_bps > basis_points_max) return Error::invalid_field;
    bytes[0] = event_wire::id;
    bytes[event_wire::flags] = event.simulated ? simulated_flag : 0;
    write_unsigned(bytes + event_wire::time_ms, time_bytes, event.time_ms);
    bytes[event_wire::type] = code;
    write_unsigned(bytes + event_wire::confidence_bps, 2, event.confidence_bps);
    write_unsigned(bytes + event_wire::tremor_share_bps, 2, event.tremor_share_bps);
    write_unsigned(bytes + event_wire::heart_rate_bpm, 2, event.heart_rate_bpm);
    write_unsigned(bytes + event_wire::skin_conductance_responses, 2, event.skin_conductance_responses);
    write_unsigned(bytes + event_wire::activity, 2, event.activity);
    return Error::ok;
}

Error decode_raw(const uint8_t* bytes, size_t length, Raw& raw) {
    const auto error = check_record(bytes, length, raw_wire::id, raw_wire::size);
    if (error != Error::ok) return error;
    const auto flags = bytes[raw_wire::flags];
    const auto channel = bytes[raw_wire::channel];
    const auto payload_length = bytes[raw_wire::length];
    if ((flags & ~simulated_flag) || !valid_raw(channel, payload_length)) return Error::invalid_field;
    for (size_t index = payload_length; index < raw_payload_bytes; ++index) {
        if (bytes[raw_wire::payload + index] != 0) return Error::invalid_field;
    }
    Raw result{};
    result.time_ms = read_unsigned(bytes + raw_wire::time_ms, time_bytes);
    result.simulated = (flags & simulated_flag) != 0;
    result.channel = channel;
    result.length = payload_length;
    std::memcpy(result.payload, bytes + raw_wire::payload, payload_length);
    raw = result;
    return Error::ok;
}

Error encode_raw(const Raw& raw, uint8_t* bytes, size_t capacity) {
    if (capacity < raw_wire::size) return Error::short_record;
    if (raw.time_ms > uint48_max || !valid_raw(raw.channel, raw.length)) return Error::invalid_field;
    bytes[0] = raw_wire::id;
    bytes[raw_wire::flags] = raw.simulated ? simulated_flag : 0;
    write_unsigned(bytes + raw_wire::time_ms, time_bytes, raw.time_ms);
    bytes[raw_wire::channel] = raw.channel;
    bytes[raw_wire::length] = raw.length;
    std::memset(bytes + raw_wire::payload, 0, raw_payload_bytes);
    std::memcpy(bytes + raw_wire::payload, raw.payload, raw.length);
    return Error::ok;
}

Error decode_config(const uint8_t* bytes, size_t length, Config& config) {
    if (length < header_wire::size) return Error::short_record;
    if (bytes[0] != header_wire::id) return Error::invalid_config;
    const auto flags = bytes[header_wire::flags];
    Config result{};
    result.active_modes = read_u16(bytes + header_wire::active_modes);
    result.dose_count = bytes[header_wire::dose_count];
    result.threshold_count = bytes[header_wire::threshold_count];
    if ((flags & ~raw_enabled_flag) || !valid_config_shape(result.dose_count, result.threshold_count, result.active_modes)) {
        return Error::invalid_config;
    }
    const size_t expected = config_size(result);
    if (length < expected) return Error::short_record;
    if (length > expected) return Error::trailing_bytes;
    result.corrected_utc_ms = read_unsigned(bytes + header_wire::corrected_utc_ms, time_bytes);
    const auto offset = static_cast<int64_t>(read_unsigned(bytes + header_wire::demo_offset_ms, time_bytes));
    result.demo_offset_ms = offset >= int48_limit ? offset - 2 * int48_limit : offset;
    result.raw_stream_enabled = (flags & raw_enabled_flag) != 0;
    size_t cursor = header_wire::size;
    for (size_t index = 0; index < result.dose_count; ++index, cursor += dose_wire::size) {
        if (bytes[cursor] != dose_wire::id) return Error::invalid_config;
        result.dose_times_ms[index] = read_unsigned(bytes + cursor + dose_wire::time_ms, time_bytes);
    }
    bool seen[256]{};
    for (size_t index = 0; index < result.threshold_count; ++index, cursor += threshold_wire::size) {
        if (bytes[cursor] != threshold_wire::id) return Error::invalid_config;
        auto& threshold = result.thresholds[index];
        threshold.id = bytes[cursor + threshold_wire::key];
        const auto word = static_cast<uint32_t>(read_unsigned(bytes + cursor + threshold_wire::value, 4));
        std::memcpy(&threshold.value, &word, sizeof word);
        const auto error = add_threshold(seen, threshold);
        if (error != Error::ok) return error;
    }
    config = result;
    return Error::ok;
}

Error encode_config(const Config& config, uint8_t* bytes, size_t capacity, size_t& length) {
    length = 0;
    if (!valid_config_shape(config.dose_count, config.threshold_count, config.active_modes)) return Error::invalid_config;
    if (capacity < config_size(config)) return Error::short_record;
    if (config.corrected_utc_ms > uint48_max || config.demo_offset_ms < -int48_limit ||
        config.demo_offset_ms >= int48_limit) return Error::invalid_field;
    for (size_t index = 0; index < config.dose_count; ++index) {
        if (config.dose_times_ms[index] > uint48_max) return Error::invalid_field;
    }
    bool seen[256]{};
    for (size_t index = 0; index < config.threshold_count; ++index) {
        const auto error = add_threshold(seen, config.thresholds[index]);
        if (error != Error::ok) return error;
    }
    bytes[0] = header_wire::id;
    bytes[header_wire::flags] = config.raw_stream_enabled ? raw_enabled_flag : 0;
    write_unsigned(bytes + header_wire::corrected_utc_ms, time_bytes, config.corrected_utc_ms);
    write_unsigned(bytes + header_wire::demo_offset_ms, time_bytes, static_cast<uint64_t>(config.demo_offset_ms));
    write_unsigned(bytes + header_wire::active_modes, 2, config.active_modes);
    bytes[header_wire::dose_count] = config.dose_count;
    bytes[header_wire::threshold_count] = config.threshold_count;
    size_t cursor = header_wire::size;
    for (size_t index = 0; index < config.dose_count; ++index, cursor += dose_wire::size) {
        bytes[cursor] = dose_wire::id;
        write_unsigned(bytes + cursor + dose_wire::time_ms, time_bytes, config.dose_times_ms[index]);
    }
    for (size_t index = 0; index < config.threshold_count; ++index, cursor += threshold_wire::size) {
        const auto& threshold = config.thresholds[index];
        uint32_t word = 0;
        std::memcpy(&word, &threshold.value, sizeof word);
        bytes[cursor] = threshold_wire::id;
        bytes[cursor + threshold_wire::key] = threshold.id;
        write_unsigned(bytes + cursor + threshold_wire::value, 4, word);
    }
    length = cursor;
    return Error::ok;
}

}
