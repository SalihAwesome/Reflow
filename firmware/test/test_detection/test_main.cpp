#include <unity.h>

#include <cmath>
#include <cstdint>
#include <cstdio>
#include <limits>

#include "detection.h"

using namespace reflow_detection;
using reflow_band::EventType;

namespace {
constexpr uint64_t second = 1000;
constexpr uint64_t minute = 60 * second;
constexpr uint64_t hour = 60 * minute;
constexpr Baseline resting{72, 1, 0.001f, BaselineKind::personal};
constexpr FeatureFrame quiet{0, 62, 1, 1.0f, 0.01f, 0.001f, 0.002f, 0.1f};

void evidence(const char* recording, const char* result) {
    std::printf("| %s | synthetic | %s |\n", recording, result);
}

void eventIs(const std::optional<Detection>& event, EventType type, uint64_t when) {
    TEST_ASSERT_TRUE(event.has_value());
    TEST_ASSERT_EQUAL_INT(static_cast<int>(type), static_cast<int>(event->type));
    TEST_ASSERT_EQUAL_UINT64(when, event->timeMs);
    TEST_ASSERT_GREATER_THAN_UINT16(0, event->confidenceBps);
    TEST_ASSERT_LESS_OR_EQUAL_UINT16(reflow_band::basis_points_max, event->confidenceBps);
}

std::optional<Detection> replayFall(bool hasFreeFall, bool becomesStill) {
    DetectionModes band;
    std::optional<Detection> alert;
    for (uint64_t t = 0; t <= 3 * second; t += 20) {
        const float g = t < 100 ? 1.0f
            : t < 200 ? (hasFreeFall ? 0.15f : 1.0f)
            : t < 240 ? 3.0f
            : t < 300 || !becomesStill ? (t % 40 ? 1.4f : 0.6f)
            : 1.0f;
        if (auto event = band.fall(t, {0, 0, g})) {
            TEST_ASSERT_FALSE(alert.has_value());
            alert = event;
        }
    }
    return alert;
}

std::optional<Detection> replayTaps(uint64_t third, uint64_t width) {
    DetectionModes band;
    std::optional<Detection> alert;
    for (uint64_t t = 0; t <= 2 * second; t += 20) {
        const bool spike = (t >= 100 && t < 100 + width)
            || (t >= 600 && t < 600 + width) || (t >= third && t < third + width);
        if (auto event = band.sos(t, {0, 0, spike ? 2.6f : 1.0f})) {
            TEST_ASSERT_FALSE(alert.has_value());
            alert = event;
        }
    }
    return alert;
}
}

void setUp() {}
void tearDown() {}

void resting_baseline_needs_five_continuous_minutes() {
    ShortBaseline builder;
    auto frame = quiet;
    std::optional<Baseline> baseline;
    for (uint64_t t = 0; t <= 6 * minute; t += second) {
        frame.timeMs = t;
        frame.activityShare = t == minute ? 0.6f : quiet.activityShare;
        baseline = builder.push(frame);
        TEST_ASSERT_FALSE(baseline.has_value());
    }
    frame.timeMs += second;
    baseline = builder.push(frame);
    TEST_ASSERT_TRUE(baseline.has_value());
    TEST_ASSERT_EQUAL_INT(static_cast<int>(BaselineKind::shortBaseline), static_cast<int>(baseline->kind));
    TEST_ASSERT_FLOAT_WITHIN(0.001f, quiet.heartRateBpm, baseline->heartRateBpm);
    TEST_ASSERT_FLOAT_WITHIN(0.00001f, quiet.fineTremorPowerG2, baseline->fineTremorPowerG2);
    evidence("Interrupted rest, then five continuous minutes", "short baseline after five continuous minutes");
}

void heart_rate_low_requires_sustained_stillness_and_both_limits() {
    DetectionModes still, walking, belowBaselineOnly;
    auto frame = quiet;
    for (uint64_t t = 0; t <= 5 * minute; t += second) {
        frame.timeMs = t;
        frame.heartRateBpm = 44;
        frame.activityShare = quiet.activityShare;
        const auto event = still.heartRateTooLow(frame, resting);
        if (t == 3 * minute) eventIs(event, EventType::heartRateTooLow, t);
        else TEST_ASSERT_FALSE(event.has_value());
        frame.activityShare = 0.65f;
        TEST_ASSERT_FALSE(walking.heartRateTooLow(frame, resting).has_value());
        frame.activityShare = quiet.activityShare;
        frame.heartRateBpm = 60;
        TEST_ASSERT_FALSE(belowBaselineOnly.heartRateTooLow(frame, resting).has_value());
    }
    evidence("Sustained low heart rate while still", "heartRateTooLow once");
    evidence("Walking with a low heart rate; below baseline only", "no heartRateTooLow");
}

void low_sugar_warning_needs_all_three_signal_changes_at_rest() {
    DetectionModes band, walking, noSweat, noTremor, noPulse, missing;
    FeatureFrame frame{0, 72, 1, 1.0f, 0.02f, 0.001f, 0.002f, 0.1f};
    TEST_ASSERT_FALSE(band.lowSugarWarning(frame, resting).has_value());
    frame.timeMs = second;
    frame.heartRateBpm = 94;
    frame.skinResponses = 5;
    frame.fineTremorPowerG2 = 0.014f;
    eventIs(band.lowSugarWarning(frame, resting), EventType::lowSugarWarning, second);
    frame.timeMs += second;
    TEST_ASSERT_FALSE(band.lowSugarWarning(frame, resting).has_value());

    auto negative = frame;
    negative.activityShare = 0.5f;
    TEST_ASSERT_FALSE(walking.lowSugarWarning(negative, resting).has_value());
    negative = frame;
    negative.skinResponses = 1;
    TEST_ASSERT_FALSE(noSweat.lowSugarWarning(negative, resting).has_value());
    negative = frame;
    negative.fineTremorPowerG2 = resting.fineTremorPowerG2;
    TEST_ASSERT_FALSE(noTremor.lowSugarWarning(negative, resting).has_value());
    negative = frame;
    negative.heartRateBpm = resting.heartRateBpm;
    TEST_ASSERT_FALSE(noPulse.lowSugarWarning(negative, resting).has_value());
    negative.heartRateBpm = std::numeric_limits<float>::quiet_NaN();
    TEST_ASSERT_FALSE(missing.lowSugarWarning(negative, resting).has_value());

    evidence("At rest with pulse, sweat responses and fine tremor rising", "lowSugarWarning once");
    evidence("Walking, missing pulse, or any unchanged signal", "no lowSugarWarning");
}

void fall_needs_free_fall_then_impact_then_stillness() {
    eventIs(replayFall(true, true), EventType::fall, 1320);
    TEST_ASSERT_FALSE(replayFall(false, true).has_value());
    TEST_ASSERT_FALSE(replayFall(true, false).has_value());
    evidence("Free fall, impact and stillness", "fall once");
    evidence("Sitting down hard; free fall and impact with movement", "no fall");
}

void seizure_needs_sustained_rhythm_then_sweat() {
    DetectionModes band, briefBurst, noRhythm, noSweat, earlySweat;
    for (uint64_t t = 0; t <= 28 * second; t += second) {
        auto frame = quiet;
        frame.timeMs = t;
        const bool burst = t >= second && t <= 12 * second;
        frame.activityShare = burst ? 0.85f : 0.4f;
        frame.motionPowerG2 = burst ? 0.24f : 0.003f;
        frame.rhythmicShare = burst ? 0.86f : 0.12f;
        frame.skinConductance = t >= 15 * second ? 1.45f : 1.0f;
        const auto event = band.seizure(frame);
        if (t == 15 * second) eventIs(event, EventType::seizure, t);
        else TEST_ASSERT_FALSE(event.has_value());

        auto negative = frame;
        negative.rhythmicShare = 0.20f;
        TEST_ASSERT_FALSE(noRhythm.seizure(negative).has_value());
        negative = frame;
        negative.skinConductance = 1.0f;
        TEST_ASSERT_FALSE(noSweat.seizure(negative).has_value());
        negative.skinConductance = t >= 2 * second ? 1.45f : 1.0f;
        TEST_ASSERT_FALSE(earlySweat.seizure(negative).has_value());
        negative = frame;
        if (t >= 7 * second) negative.motionPowerG2 = quiet.motionPowerG2;
        TEST_ASSERT_FALSE(briefBurst.seizure(negative).has_value());
    }
    evidence("Sustained high-energy rhythm, then skin conductance rise", "seizure once");
    evidence("Brief burst, irregular movement, or early or absent sweat rise", "no seizure");
}

void sleep_and_wake_are_distinct_and_short_sleep_checks_duration() {
    auto replay = [](uint64_t duration, bool shortExpected) {
        DetectionModes band;
        unsigned sleeps = 0;
        unsigned wakes = 0;
        for (uint64_t t = 0; t <= duration + 2 * minute; t += 2 * second) {
            auto frame = quiet;
            frame.timeMs = t;
            const bool asleep = t >= minute && t < duration + minute;
            frame.activityShare = asleep ? 0.01f : 0.5f;
            frame.heartRateBpm = asleep ? 62 : 75;
            const auto transition = band.sleep(frame, resting);
            if (!transition) continue;
            const auto shortSleep = band.shortSleep(*transition);
            if (transition->event.type == EventType::sleep) {
                eventIs(transition->event, EventType::sleep, minute);
                TEST_ASSERT_FALSE(shortSleep.has_value());
                ++sleeps;
            } else {
                eventIs(transition->event, EventType::wake, duration + minute);
                TEST_ASSERT_TRUE(transition->sleepDurationMs.has_value());
                TEST_ASSERT_EQUAL_UINT64(duration, *transition->sleepDurationMs);
                if (shortExpected) eventIs(shortSleep, EventType::shortSleep, duration + minute);
                else TEST_ASSERT_FALSE(shortSleep.has_value());
                ++wakes;
            }
        }
        TEST_ASSERT_EQUAL_UINT(1, sleeps);
        TEST_ASSERT_EQUAL_UINT(1, wakes);
    };

    replay(3 * hour, true);
    replay(7 * hour, false);
    DetectionModes band;
    for (uint64_t t = 0; t <= 20 * minute; t += 2 * second) {
        auto sitting = quiet;
        sitting.timeMs = t;
        sitting.heartRateBpm = 72;
        TEST_ASSERT_FALSE(band.sleep(sitting, resting).has_value());
    }
    evidence("Three-hour sleep, then active wake", "sleep, wake and shortSleep");
    evidence("Seven-hour sleep, then active wake", "sleep and wake; no shortSleep");
    evidence("Quiet sitting with waking heart rate", "no sleep or wake");
}

void sleep_survives_a_single_missing_frame_but_not_a_longer_outage() {
    constexpr uint64_t featureHop = 2560;
    constexpr uint64_t wakeAt = (3 * hour / featureHop) * featureHop;
    constexpr uint64_t midSleep = wakeAt / (2 * featureHop) * featureHop;
    const float missing = std::numeric_limits<float>::quiet_NaN();

    for (const bool dropped : {true, false}) {
        for (const bool longOutage : {false, true}) {
            DetectionModes band;
            unsigned sleeps = 0;
            unsigned wakes = 0;
            const uint64_t gapStart = longOutage ? wakeAt - 2 * featureHop : midSleep;
            const uint64_t gapEnd = longOutage ? wakeAt : midSleep + featureHop;
            for (uint64_t t = 0; t < wakeAt + minute; t += featureHop) {
                const bool missingFrame = t >= gapStart && t < gapEnd;
                if (missingFrame && dropped) continue;

                auto frame = quiet;
                frame.timeMs = t;
                if (missingFrame) {
                    frame.activityShare = missing;
                    frame.heartRateBpm = missing;
                } else if (t >= wakeAt) {
                    frame.activityShare = 0.5f;
                    frame.heartRateBpm = 75;
                }
                const auto transition = band.sleep(frame, resting);
                if (!transition) continue;
                if (transition->event.type == EventType::sleep) {
                    eventIs(transition->event, EventType::sleep, 0);
                    ++sleeps;
                } else {
                    eventIs(transition->event, EventType::wake, wakeAt);
                    TEST_ASSERT_TRUE(transition->sleepDurationMs.has_value());
                    TEST_ASSERT_EQUAL_UINT64(wakeAt, *transition->sleepDurationMs);
                    eventIs(band.shortSleep(*transition), EventType::shortSleep, wakeAt);
                    ++wakes;
                }
            }
            TEST_ASSERT_EQUAL_UINT(1, sleeps);
            TEST_ASSERT_EQUAL_UINT_MESSAGE(longOutage ? 0 : 1, wakes,
                dropped ? "Dropped feature frames" : "Frames missing pulse and activity");
        }
    }
    evidence("Three-hour sleep with one dropped or empty frame", "wake and shortSleep preserve the original onset");
    evidence("Two consecutive dropped or empty frames before waking", "no wake or shortSleep from the stale onset");
}

void sos_counts_three_separate_short_spikes_in_time() {
    eventIs(replayTaps(1600, 40), EventType::sos, 1600);
    TEST_ASSERT_FALSE(replayTaps(1620, 40).has_value());
    TEST_ASSERT_FALSE(replayTaps(1000, 180).has_value());

    DetectionModes band;
    for (uint64_t t = 0; t <= 3 * second; t += 20) {
        const float bounce = t > 100 && t < 240 && t % 40 ? 2.6f : 1.0f;
        TEST_ASSERT_FALSE(band.sos(t, {0, 0, bounce}).has_value());
    }
    evidence("Three single spikes spanning 1.5 seconds", "sos once");
    evidence("Late third spike, broad hits or ringing", "no sos");
}

void sos_keeps_recent_taps_when_the_oldest_expires() {
    DetectionModes band;
    std::optional<Detection> alert;
    for (uint64_t t = 0; t <= 2 * second; t += 20) {
        const bool spike = t == 100 || t == 1000 || t == 1620 || t == 1740;
        if (auto event = band.sos(t, {0, 0, spike ? 2.6f : 1.0f})) {
            TEST_ASSERT_FALSE(alert.has_value());
            alert = event;
        }
    }
    eventIs(alert, EventType::sos, 1740);
    evidence("Four taps with the last three inside 1.5 seconds", "sos once");
}

void motion_spectrum_distinguishes_repetition_from_spread_power() {
    reflow_dsp::MotionWindow rhythmic{};
    reflow_dsp::MotionWindow spread{};
    constexpr float rateHz = 50;
    constexpr double twoPi = 6.283185307179586;
    for (std::size_t i = 0; i < rhythmic.size(); ++i) {
        const double time = i / static_cast<double>(rateHz);
        rhythmic[i] = 0.8 * std::sin(twoPi * 4 * time);
        spread[i] = 0.5 * (std::sin(twoPi * 4 * time) + std::sin(twoPi * 8 * time)
            + std::sin(twoPi * 12 * time));
    }
    reflow_dsp::MotionSpectrum spectrum{};
    TEST_ASSERT_TRUE(reflow_dsp::analyzeMotion(rhythmic, rateHz, spectrum));
    TEST_ASSERT_GREATER_THAN_FLOAT(0.9f, spectrum.rhythmicShare);
    TEST_ASSERT_TRUE(reflow_dsp::analyzeMotion(spread, rateHz, spectrum));
    TEST_ASSERT_LESS_THAN_FLOAT(0.5f, spectrum.rhythmicShare);
    evidence("One strong frequency versus three equally strong frequencies", "rhythmic power separated");
}

void gaps_do_not_count_toward_sustained_alerts() {
    DetectionModes band;
    auto frame = quiet;
    frame.heartRateBpm = 44;
    TEST_ASSERT_FALSE(band.heartRateTooLow(frame, resting).has_value());
    frame.timeMs = 3 * minute;
    TEST_ASSERT_FALSE(band.heartRateTooLow(frame, resting).has_value());
    evidence("Missing samples between low pulse readings", "no heartRateTooLow");
}

void sleep_and_wake_use_distinct_wire_codes() {
    reflow_band::Event output{};
    for (auto type : {EventType::sleep, EventType::wake}) {
        uint8_t bytes[reflow_band::wire::event::size]{};
        const reflow_band::Event event{1000, true, type, 7500, 0, 60, 1, 0};
        TEST_ASSERT_EQUAL_INT(0, static_cast<int>(reflow_band::encode_event(event, bytes, sizeof bytes)));
        TEST_ASSERT_EQUAL_INT(0, static_cast<int>(reflow_band::decode_event(bytes, sizeof bytes, output)));
        TEST_ASSERT_EQUAL_INT(static_cast<int>(type), static_cast<int>(output.type));
    }
    evidence("Sleep and wake wire records", "distinct codes round-trip");
}

int main() {
    std::puts("| Recording | Source | Result |\n| --- | --- | --- |");
    UNITY_BEGIN();
    RUN_TEST(resting_baseline_needs_five_continuous_minutes);
    RUN_TEST(heart_rate_low_requires_sustained_stillness_and_both_limits);
    RUN_TEST(low_sugar_warning_needs_all_three_signal_changes_at_rest);
    RUN_TEST(fall_needs_free_fall_then_impact_then_stillness);
    RUN_TEST(seizure_needs_sustained_rhythm_then_sweat);
    RUN_TEST(sleep_and_wake_are_distinct_and_short_sleep_checks_duration);
    RUN_TEST(sleep_survives_a_single_missing_frame_but_not_a_longer_outage);
    RUN_TEST(sos_counts_three_separate_short_spikes_in_time);
    RUN_TEST(sos_keeps_recent_taps_when_the_oldest_expires);
    RUN_TEST(motion_spectrum_distinguishes_repetition_from_spread_power);
    RUN_TEST(gaps_do_not_count_toward_sustained_alerts);
    RUN_TEST(sleep_and_wake_use_distinct_wire_codes);
    return UNITY_END();
}
