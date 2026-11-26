#include <unity.h>

#include <map>

#include "band_control.h"
#include "band_event_backlog.h"
#include "detection.h"

using namespace reflow_band;

namespace {

constexpr uint64_t epoch = 1700000000000ULL;

Config scheduleConfig() {
    Config config{};
    config.corrected_utc_ms = epoch;
    config.active_modes = static_cast<uint16_t>(Mode::doseBuzz);
    config.dose_count = 1;
    config.dose_times_ms[0] = epoch + 5000;
    return config;
}

class MemoryEventFiles final : public EventFiles {
public:
    bool restore(std::vector<EventKey>& keys) override {
        for (const auto& entry : events) keys.push_back(entry.first);
        return true;
    }

    bool save(EventKey key, const Event& event) override {
        return events.emplace(key, event).second;
    }

    bool read(EventKey key, Event& event) override {
        const auto entry = events.find(key);
        if (entry == events.end()) return false;
        event = entry->second;
        return true;
    }

    bool erase(EventKey key) override { return events.erase(key) == 1; }

    std::map<EventKey, Event> events;
};

Event eventAt(EventType type, uint64_t wireTime) {
    Event event{};
    event.type = type;
    event.time_ms = wireTime;
    return event;
}

void test_dose_fires_on_the_synchronized_monotonic_clock_once() {
    BandControl control;
    TEST_ASSERT_FALSE(control.takeDose(5999));
    Config config = scheduleConfig();
    TEST_ASSERT_TRUE(control.apply(config, 1000));
    TEST_ASSERT_FALSE(control.takeDose(5999));
    TEST_ASSERT_TRUE(control.takeDose(6000));
    config.corrected_utc_ms += 4999;
    TEST_ASSERT_TRUE(control.apply(config, 6001));
    TEST_ASSERT_FALSE(control.takeDose(6002));
    TEST_ASSERT_FALSE(control.takeDose(6003));
}

void test_dose_fires_on_the_new_offset_and_rearms_after_demo_rewind() {
    BandControl control;
    Config config = scheduleConfig();
    TEST_ASSERT_TRUE(control.apply(config, 1000));
    config.corrected_utc_ms += 1000;
    config.demo_offset_ms = 3000;
    TEST_ASSERT_TRUE(control.apply(config, 2000));
    TEST_ASSERT_FALSE(control.takeDose(2999));
    TEST_ASSERT_TRUE(control.takeDose(3000));
    TEST_ASSERT_FALSE(control.takeDose(3001));
    config.corrected_utc_ms += 1001;
    config.demo_offset_ms = 0;
    TEST_ASSERT_TRUE(control.apply(config, 3001));
    TEST_ASSERT_FALSE(control.takeDose(5999));
    TEST_ASSERT_TRUE(control.takeDose(6000));
}

void test_offset_jump_skips_elapsed_doses_and_invalid_config_is_atomic() {
    BandControl control;
    Config config = scheduleConfig();
    TEST_ASSERT_TRUE(control.apply(config, 1000));
    config.demo_offset_ms = 10000;
    config.dose_count = 2;
    config.dose_times_ms[1] = epoch + 11000;
    TEST_ASSERT_TRUE(control.apply(config, 1000));
    Config invalid = config;
    invalid.threshold_count = 1;
    invalid.thresholds[0] = {255, 1};
    invalid.active_modes = 0;
    TEST_ASSERT_FALSE(control.apply(invalid, 1500));
    TEST_ASSERT_FALSE(control.takeDose(1999));
    TEST_ASSERT_TRUE(control.takeDose(2000));
    TEST_ASSERT_FALSE(control.takeDose(2001));
}

void test_haptics_emit_one_event_for_each_pattern() {
    BandControl control;
    BandHaptics haptics;
    TEST_ASSERT_TRUE(control.apply(scheduleConfig(), 1000));
    TEST_ASSERT_FALSE(haptics.tick(5999, control).has_value());
    TEST_ASSERT_FALSE(haptics.motorOn());

    const auto dose = haptics.tick(6000, control);
    TEST_ASSERT_TRUE(dose && *dose == EventType::doseFired);
    TEST_ASSERT_TRUE(haptics.motorOn());
    haptics.requestCheck();
    TEST_ASSERT_FALSE(haptics.tick(6150, control).has_value());
    TEST_ASSERT_FALSE(haptics.motorOn());
    TEST_ASSERT_FALSE(haptics.tick(6300, control).has_value());
    TEST_ASSERT_TRUE(haptics.motorOn());
    TEST_ASSERT_FALSE(haptics.tick(6450, control).has_value());
    TEST_ASSERT_FALSE(haptics.motorOn());
    const auto warning = haptics.tick(6600, control);
    TEST_ASSERT_TRUE(warning && *warning == EventType::longBuzz);
    TEST_ASSERT_TRUE(haptics.motorOn());
    TEST_ASSERT_FALSE(haptics.tick(6750, control).has_value());
    TEST_ASSERT_TRUE(haptics.motorOn());
    TEST_ASSERT_FALSE(haptics.tick(7250, control).has_value());
    TEST_ASSERT_FALSE(haptics.motorOn());
    TEST_ASSERT_FALSE(haptics.tick(7400, control).has_value());
}

void test_configured_sos_threshold_reaches_the_three_tap_detector() {
    using namespace reflow_detection;
    BandControl control;
    auto config = scheduleConfig();
    config.active_modes = static_cast<uint16_t>(Mode::sos);
    config.threshold_count = 1;
    config.thresholds[0] = {static_cast<uint8_t>(thresholds::Id::sosSpikeDeviationG),
                            thresholds::sosSpikeDeviationG / 2};
    TEST_ASSERT_TRUE(control.apply(config, 0));
    TEST_ASSERT_TRUE(control.enabled(Mode::sos));
    TEST_ASSERT_FALSE(control.enabled(Mode::doseBuzz));
    DetectionModes detector(control.settings());
    DetectionModes defaults;
    unsigned count = 0;
    for (uint64_t t = 0; t <= 1700; t += 20) {
        const bool spike = t == 100 || t == 600 || t == 1600;
        const float g = spike ? 1 + thresholds::sosSpikeDeviationG * 0.75f : 1;
        TEST_ASSERT_FALSE(defaults.sos(t, {0, 0, g}).has_value());
        if (const auto event = detector.sos(t, {0, 0, g})) {
            TEST_ASSERT_TRUE(event->type == EventType::sos);
            TEST_ASSERT_EQUAL_UINT64(1600, event->timeMs);
            ++count;
        }
    }
    TEST_ASSERT_EQUAL_UINT32(1, count);
    config.thresholds[0] = {static_cast<uint8_t>(thresholds::Id::sosTapCount), 2};
    TEST_ASSERT_FALSE(control.apply(config, 1700));
}

void test_reconnect_replays_in_capture_order_and_requires_confirmation() {
    MemoryEventFiles files;
    {
        EventBacklog offline(files);
        TEST_ASSERT_TRUE(offline.restore());
        TEST_ASSERT_TRUE(offline.append(epoch + 20, eventAt(EventType::sos, epoch - 100)));
        TEST_ASSERT_TRUE(offline.append(epoch + 10, eventAt(EventType::fall, epoch + 10000)));
        TEST_ASSERT_TRUE(offline.append(epoch + 20, eventAt(EventType::longBuzz, epoch - 100)));
    }
    EventBacklog reconnect(files);
    TEST_ASSERT_TRUE(reconnect.restore());
    Event event{};
    TEST_ASSERT_TRUE(reconnect.peek(epoch + 30, event));
    TEST_ASSERT_TRUE(event.type == EventType::fall);
    TEST_ASSERT_TRUE(reconnect.peek(epoch + 31, event));
    TEST_ASSERT_TRUE(event.type == EventType::fall);
    TEST_ASSERT_TRUE(reconnect.acknowledge());
    TEST_ASSERT_TRUE(reconnect.peek(epoch + 32, event));
    TEST_ASSERT_TRUE(event.type == EventType::sos);
    TEST_ASSERT_EQUAL_UINT64(epoch - 100, event.time_ms);
    TEST_ASSERT_TRUE(reconnect.acknowledge());
    TEST_ASSERT_TRUE(reconnect.peek(epoch + 33, event));
    TEST_ASSERT_TRUE(event.type == EventType::longBuzz);
    TEST_ASSERT_TRUE(reconnect.acknowledge());
    TEST_ASSERT_FALSE(reconnect.peek(epoch + 34, event));
}

void test_event_age_uses_utc_across_demo_offset_changes() {
    MemoryEventFiles files;
    EventBacklog store(files);
    TEST_ASSERT_TRUE(store.restore());
    const auto reconnect = epoch + eventRetentionMs;
    TEST_ASSERT_TRUE(store.append(epoch, eventAt(EventType::sos, reconnect + 6000)));
    TEST_ASSERT_TRUE(store.append(epoch + 1, eventAt(EventType::doseFired, epoch - 6000)));
    Event event{};
    TEST_ASSERT_TRUE(store.peek(reconnect, event));
    TEST_ASSERT_TRUE(event.type == EventType::doseFired);
    TEST_ASSERT_EQUAL_UINT32(1, files.events.size());
}

}

void setUp() {}
void tearDown() {}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_dose_fires_on_the_synchronized_monotonic_clock_once);
    RUN_TEST(test_dose_fires_on_the_new_offset_and_rearms_after_demo_rewind);
    RUN_TEST(test_offset_jump_skips_elapsed_doses_and_invalid_config_is_atomic);
    RUN_TEST(test_haptics_emit_one_event_for_each_pattern);
    RUN_TEST(test_configured_sos_threshold_reaches_the_three_tap_detector);
    RUN_TEST(test_reconnect_replays_in_capture_order_and_requires_confirmation);
    RUN_TEST(test_event_age_uses_utc_across_demo_offset_changes);
    return UNITY_END();
}
