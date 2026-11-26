#include <Arduino.h>
#include <BLE2902.h>
#include <BLEDevice.h>
#include <esp_timer.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>

#include "band_control.h"
#include "band_telemetry.h"
#include "detection.h"
#include "event_flash.h"
#include "sensors.h"

namespace {
using namespace band_firmware;
using namespace reflow_band;
using namespace reflow_detection;
using namespace reflow_dsp;

// The service identity is defined by shared/band-protocol.json.
constexpr char deviceName[] = "Reflow Band";
constexpr char serviceUuid[] = "244411d6-220a-4f11-a551-57736c9df54e";
constexpr char summaryUuid[] = "29d8c987-8081-4e47-bc92-35824df46a8f";
constexpr char eventUuid[] = "9a61a448-2ac2-4142-a89b-aeffca85fb5b";
constexpr char configUuid[] = "fe9f90c7-a5ba-485e-b788-6b9178a2f4d3";
constexpr char rawUuid[] = "aa5eeaac-6b19-4829-9541-80a7dfe623af";

struct ConfigWrite {
    Config config;
    uint64_t uptimeMs;
    unsigned connection;
};

struct Clocks {
    BandClock utc;
    BandClock demo;
};

struct EventPacket {
    Event event;
    uint64_t utcMs;
};

struct PendingEvent {
    EventPacket packet;
    uint64_t uptimeMs;
    bool stamped;
};

struct DetectionInput {
    FeatureFrame frame;
    Acceleration acceleration;
    Event snapshot;
    bool motion;
};

#ifndef REFLOW_MOTOR_PIN
#define REFLOW_MOTOR_PIN D3
#endif
static_assert(REFLOW_MOTOR_PIN != SDA && REFLOW_MOTOR_PIN != SCL, "Motor pin conflicts with the sensors");
#ifdef REFLOW_EDA_PIN
static_assert(REFLOW_MOTOR_PIN != REFLOW_EDA_PIN, "Motor pin conflicts with the EDA input");
#endif

QueueHandle_t sensorQueue;
QueueHandle_t summaryQueue;
QueueHandle_t detectionQueue;
QueueHandle_t eventQueue;
QueueHandle_t configQueue;
QueueHandle_t clockQueue;
QueueHandle_t rawQueue;
TaskHandle_t bluetoothHandle;
std::atomic<bool> recordRaw{false};
std::atomic<float> configuredActivityTransitionG{thresholds::activityTransitionG};
std::atomic<bool> connected{false};
std::atomic<bool> restartAdvertising{false};
std::atomic<unsigned> connection{0};

uint64_t uptimeMs() { return static_cast<uint64_t>(esp_timer_get_time()) / 1000; }

void wakeBluetooth() { xTaskNotifyGive(bluetoothHandle); }

void acceptSample(const Sample& sample) {
    if (sample.channel == RawChannel::motion) {
        DetectionInput input{};
        input.motion = true;
        input.frame.timeMs = sample.uptimeMs;
        input.acceleration = unpackAcceleration(sample.data);
        xQueueSend(detectionQueue, &input, 0);
    }
    xQueueSend(sensorQueue, &sample, 0);
}

class SignalFeatures {
public:
    explicit SignalFeatures(MinuteTelemetry& minute) : minute_(minute) {}

    void push(const Sample& sample) {
        const auto channel = static_cast<uint8_t>(sample.channel) - 1;
        const bool gap = seen_[channel] && sample.sequence != lastSequence_[channel] + uint32_t{1};
        seen_[channel] = true;
        lastSequence_[channel] = sample.sequence;
        switch (sample.channel) {
            case RawChannel::motion:
                motion(sample, gap);
                break;
            case RawChannel::ppg:
                optical(sample, gap);
                break;
            case RawChannel::skinConductance:
                conductance(sample, gap);
                break;
        }
    }

private:
    void motion(const Sample& sample, bool gap) {
        if (gap) {
            for (auto& analyzer : analyzers_) {
                MotionSpectrum unused{};
                analyzer.push(NAN, unused);
            }
            activityCount_ = 0;
            activity_ = NAN;
            activityCountForEvent_ = 0;
        }

        const auto axes = unpackAcceleration(sample.data);
        const float values[] = {axes.x, axes.y, axes.z};
        MotionSpectrum spectra[3]{};
        bool windowReady = false;
        for (unsigned axis = 0; axis < 3; ++axis) {
            windowReady |= analyzers_[axis].push(values[axis], spectra[axis]);
        }
        double total = 0;
        double tremor = 0;
        double fineTremor = 0;
        double rhythmicPower = 0;
        MotionSpectrum strongest{};
        for (const auto& spectrum : spectra) {
            total += spectrum.totalPower;
            tremor += spectrum.tremorBandPower;
            fineTremor += spectrum.fineTremorBandPower;
            rhythmicPower += spectrum.totalPower * spectrum.rhythmicShare;
            if (spectrum.totalPower > strongest.totalPower) {
                strongest = spectrum;
            }
        }
        if (total > 0) {
            minute_.addMotion(total, tremor, strongest.peakHz);
        }

        motionWindow_[activityCount_++] = axes;
        if (activityCount_ == motionWindow_.size()) {
            const auto transitions = motionWindow_.size() - 1;
            const auto count = countBandActivity(motionWindow_.data(), motionWindow_.size(),
                                                 configuredActivityTransitionG.load());
            minute_.addActivity(count);
            activityCountForEvent_ = static_cast<uint16_t>(count);
            activity_ = static_cast<float>(count) / transitions;
            motionWindow_[0] = motionWindow_.back();
            activityCount_ = 1;  // Keep the transition across consecutive windows.
        }
        if (windowReady) {
            DetectionInput input{};
            const auto rhythm = total > 0 ? static_cast<float>(rhythmicPower / total) : 0.0f;
            const bool opticalFresh = fresh(opticalLastMs_, sample.uptimeMs);
            const bool conductanceFresh = fresh(conductanceLastMs_, sample.uptimeMs);
            input.frame = {sample.uptimeMs, opticalFresh ? heartRate_ : NAN,
                           conductanceFresh ? responses_ : NAN, conductanceFresh ? skinLevel_ : NAN, activity_,
                           static_cast<float>(fineTremor), static_cast<float>(total), rhythm};
            input.snapshot.tremor_share_bps = total > 0
                ? static_cast<uint16_t>(std::lround(std::min(1.0, tremor / total) * basis_points_max)) : 0;
            input.snapshot.heart_rate_bpm = opticalFresh && std::isfinite(heartRate_)
                ? static_cast<uint16_t>(std::lround(heartRate_)) : heart_rate_missing;
            input.snapshot.skin_conductance_responses = conductanceFresh && std::isfinite(responses_)
                ? static_cast<uint16_t>(responses_) : 0;
            input.snapshot.activity = activityCountForEvent_;
            xQueueSend(detectionQueue, &input, 0);
        }
    }

    static bool fresh(std::optional<uint64_t> lastMs, uint64_t now) {
        return lastMs && (now <= *lastMs || now - *lastMs <= thresholds::featureGapMs);
    }

    void optical(const Sample& sample, bool gap) {
        opticalLastMs_ = sample.uptimeMs;
        if (gap) {
            opticalCount_ = 0;
            heartRate_ = NAN;
            minute_.addHeartRate(heart_rate_missing);
        }
        ppg_[opticalCount_++] = static_cast<float>(unpackInfrared(sample.data));
        if (opticalCount_ == ppg_.size()) {
            const auto range = std::minmax_element(ppg_.begin(), ppg_.end());
            const auto minimumRise = (*range.second - *range.first) / 2;
            float bpm = 0;
            const bool measured = minimumRise > 0 &&
                *range.first != 0 && *range.second != 0x3ffff &&
                estimateHeartRate(ppg_.data(), ppg_.size(), opticalAndMotionRateHz, minimumRise, 2, bpm);
            heartRate_ = measured ? bpm : NAN;
            minute_.addHeartRate(measured ? static_cast<uint16_t>(std::lround(bpm)) : heart_rate_missing);
            opticalCount_ = 0;
        }
    }

    void conductance(const Sample& sample, bool gap) {
#ifdef REFLOW_EDA_RESPONSE_RISE_MV
        conductanceLastMs_ = sample.uptimeMs;
        if (gap) {
            conductanceCount_ = 0;
            recentConductanceCount_ = 0;
            responses_ = NAN;
        }
        skinLevel_ = (uint16_t(sample.data[0]) << 8) | sample.data[1];
        conductance_[conductanceCount_++] = skinLevel_;
        if (recentConductanceCount_ == recentConductance_.size()) {
            std::move(recentConductance_.begin() + 1, recentConductance_.end(), recentConductance_.begin());
            --recentConductanceCount_;
        }
        recentConductance_[recentConductanceCount_++] = skinLevel_;
        if (recentConductanceCount_ == recentConductance_.size()) {
            size_t responses = 0;
            responses_ = countSkinConductanceResponses(recentConductance_.data(), recentConductance_.size(),
                                                       REFLOW_EDA_RESPONSE_RISE_MV, responses)
                ? static_cast<float>(responses) : NAN;
        }
        if (conductanceCount_ == conductance_.size()) {
            size_t responses = 0;
            if (countSkinConductanceResponses(conductance_.data(), conductance_.size(),
                                              REFLOW_EDA_RESPONSE_RISE_MV, responses)) {
                minute_.addResponses(responses);
            }
            conductanceCount_ = 0;
        }
#else
        (void)sample;
        (void)gap;
#endif
    }

    MinuteTelemetry& minute_;
    MotionAnalyzer analyzers_[3]{MotionAnalyzer(opticalAndMotionRateHz),
                                 MotionAnalyzer(opticalAndMotionRateHz),
                                 MotionAnalyzer(opticalAndMotionRateHz)};
    std::array<Acceleration, motionWindowSize> motionWindow_{};
    MotionWindow ppg_{};
    size_t activityCount_ = 0;
    size_t opticalCount_ = 0;
    float heartRate_ = NAN;
    float responses_ = NAN;
    float skinLevel_ = NAN;
    float activity_ = NAN;
    std::optional<uint64_t> opticalLastMs_;
    std::optional<uint64_t> conductanceLastMs_;
    uint16_t activityCountForEvent_ = 0;
#ifdef REFLOW_EDA_RESPONSE_RISE_MV
    std::array<float, conductanceRateHz * 60> conductance_{};
    std::array<float, conductanceRateHz * 5> recentConductance_{};
    size_t conductanceCount_ = 0;
    size_t recentConductanceCount_ = 0;
#endif
    bool seen_[3]{};
    uint32_t lastSequence_[3]{};
};

class ServerCallbacks final : public BLEServerCallbacks {
    void onConnect(BLEServer*) override {
        connected = true;
        wakeBluetooth();
    }

    void onDisconnect(BLEServer*) override {
        connected = false;
        ++connection;
        recordRaw = false;
        restartAdvertising = true;
        wakeBluetooth();
    }
};

class ConfigCallbacks final : public BLECharacteristicCallbacks {
    void onWrite(BLECharacteristic* characteristic) override {
        ConfigWrite write{};
        write.connection = connection;
        write.uptimeMs = uptimeMs();
        const auto bytes = characteristic->getValue();
        if (decode_config(reinterpret_cast<const uint8_t*>(bytes.c_str()), bytes.length(), write.config) == Error::ok) {
            xQueueOverwrite(configQueue, &write);
        }
    }
};

class EventCallbacks final : public BLECharacteristicCallbacks {
public:
    bool confirmed = false;

    void onStatus(BLECharacteristic*, Status status, uint32_t) override {
        confirmed = status == Status::SUCCESS_INDICATE;
    }
};

void featuresTask(void*) {
    MinuteTelemetry minute(uptimeMs());
    SignalFeatures features(minute);
    for (;;) {
        Sample sample{};
        if (xQueueReceive(sensorQueue, &sample, pdMS_TO_TICKS(20)) == pdTRUE) {
            features.push(sample);
            if (recordRaw && xQueueSend(rawQueue, &sample, 0) == pdTRUE) {
                wakeBluetooth();
            }
        }
        Summary summary{};
        const auto now = uptimeMs();
        if (minute.take(now, now, summary)) {
            xQueueOverwrite(summaryQueue, &summary);
            wakeBluetooth();
        }
    }
}

class DetectionRuntime {
public:
    void apply(const ConfigWrite& write) {
        const auto previousSettings = control_.settings();
        if (!control_.apply(write.config, write.uptimeMs)) return;
        configuredActivityTransitionG = control_.settings().activityTransitionG;
        if (!(previousSettings == control_.settings())) {
            baselineBuilder_ = ShortBaseline(control_.settings());
            modes_ = DetectionModes(control_.settings());
        } else if (activeModes_ != write.config.active_modes) {
            modes_ = DetectionModes(control_.settings());
        }
        activeModes_ = write.config.active_modes;
        const Clocks clocks{control_.utc(), control_.demo()};
        xQueueOverwrite(clockQueue, &clocks);
        recordRaw = connected && write.connection == connection && write.config.raw_stream_enabled;
        if (!connected || write.connection != connection) recordRaw = false;
        flushPending();
        wakeBluetooth();
    }

    void push(const DetectionInput& input) {
        if (input.motion) {
            if (control_.enabled(Mode::sos)) submit(modes_.sos(input.frame.timeMs, input.acceleration));
            if (control_.enabled(Mode::fall)) submit(modes_.fall(input.frame.timeMs, input.acceleration));
            return;
        }
        snapshot_ = input.snapshot;
        const auto& frame = input.frame;
        if (control_.enabled(Mode::seizure)) submit(modes_.seizure(frame));
        const auto baseline = baselineBuilder_.push(frame);
        if (!baseline) return;
        if (control_.enabled(Mode::heartRateTooLow)) submit(modes_.heartRateTooLow(frame, *baseline));
        if (control_.enabled(Mode::lowSugarWarning)) submit(modes_.lowSugarWarning(frame, *baseline));
        if (control_.enabled(Mode::sleep)) {
            if (const auto sleep = modes_.sleep(frame, *baseline)) {
                submit(sleep->event);
                if (control_.enabled(Mode::shortSleep)) submit(modes_.shortSleep(*sleep));
            }
        }
    }

    void tick(uint64_t now) {
        const bool wasOn = haptics_.motorOn();
        const auto started = haptics_.tick(now, control_);
        if (wasOn != haptics_.motorOn()) digitalWrite(REFLOW_MOTOR_PIN, haptics_.motorOn() ? HIGH : LOW);
        if (started) publish(*started, now, basis_points_max);
        if (pendingCount_) flushPending();
    }

private:
    void submit(std::optional<Detection> detection) {
        if (!detection) return;
        publish(detection->type, detection->timeMs, detection->confidenceBps);
        if (needsCheckBuzz(detection->type)) haptics_.requestCheck();
    }

    void publish(EventType type, uint64_t uptime, uint16_t confidence) {
        Event event = snapshot_;
        event.type = type;
        event.confidence_bps = confidence;
        if (pendingCount_ == pending_.size()) {
            log_e("Band event staging queue full");
            return;
        }
        PendingEvent pending{{event, 0}, uptime, false};
        stamp(pending);
        pending_[pendingCount_++] = pending;
        flushPending();
    }

    void stamp(PendingEvent& pending) const {
        pending.stamped = control_.utc().at(pending.uptimeMs, pending.packet.utcMs) &&
                          control_.demo().at(pending.uptimeMs, pending.packet.event.time_ms);
    }

    void flushPending() {
        uint64_t currentTime = 0;
        const bool synchronized = control_.demo().at(uptimeMs(), currentTime);
        size_t delivered = 0;
        for (; delivered < pendingCount_; ++delivered) {
            auto& pending = pending_[delivered];
            if (!pending.stamped) stamp(pending);
            if (!pending.stamped) {
                if (!synchronized) break;
                log_e("Band event time outside the wire range");
                continue;
            }
            if (xQueueSend(eventQueue, &pending.packet, 0) != pdTRUE) break;
        }
        if (delivered) {
            std::move(pending_.begin() + delivered, pending_.begin() + pendingCount_, pending_.begin());
            pendingCount_ -= delivered;
            wakeBluetooth();
        }
    }

    BandControl control_;
    BandHaptics haptics_;
    DetectionModes modes_;
    ShortBaseline baselineBuilder_;
    Event snapshot_{};
    uint16_t activeModes_ = static_cast<uint16_t>(Mode::sos);
    std::array<PendingEvent, max_config_items> pending_{};
    size_t pendingCount_ = 0;
};

void detectionTask(void*) {
    DetectionRuntime runtime;
    for (;;) {
        ConfigWrite write{};
        if (xQueueReceive(configQueue, &write, 0) == pdTRUE &&
            connected && write.connection == connection) runtime.apply(write);
        runtime.tick(uptimeMs());

        DetectionInput input{};
        if (xQueueReceive(detectionQueue, &input, pdMS_TO_TICKS(10)) == pdTRUE) runtime.push(input);
    }
}

void bluetoothTask(void*) {
    if (!BLEDevice::init(deviceName)) {
        vTaskDelete(nullptr);
        return;
    }
    auto* server = BLEDevice::createServer();
    server->setCallbacks(new ServerCallbacks());
    auto* service = server->createService(serviceUuid);
    auto* summaryCharacteristic = service->createCharacteristic(summaryUuid, BLECharacteristic::PROPERTY_NOTIFY);
    auto* eventCharacteristic = service->createCharacteristic(eventUuid, BLECharacteristic::PROPERTY_INDICATE);
    auto* configCharacteristic = service->createCharacteristic(configUuid, BLECharacteristic::PROPERTY_WRITE);
    auto* rawCharacteristic = service->createCharacteristic(rawUuid, BLECharacteristic::PROPERTY_NOTIFY);
    configCharacteristic->setCallbacks(new ConfigCallbacks());
    auto* eventCallbacks = new EventCallbacks();
    eventCharacteristic->setCallbacks(eventCallbacks);
#ifdef CONFIG_BLUEDROID_ENABLED
    summaryCharacteristic->addDescriptor(new BLE2902());
    eventCharacteristic->addDescriptor(new BLE2902());
    rawCharacteristic->addDescriptor(new BLE2902());
#endif
    service->start();

    auto* advertising = BLEDevice::getAdvertising();
    BLEAdvertisementData advertisement;
    advertisement.setFlags(0x06);  // General discoverable, BR/EDR unsupported.
    advertisement.setCompleteServices(BLEUUID(serviceUuid));
    BLEAdvertisementData scanResponse;
    scanResponse.setName(deviceName);
    advertising->setScanResponse(true);
    advertising->setAdvertisementData(advertisement);
    advertising->setScanResponseData(scanResponse);
    advertising->start();

    FlashEventFiles eventFiles;
    EventBacklog backlog(eventFiles);
    const bool flashAvailable = backlog.restore();
    if (!flashAvailable) log_e("Band event flash unavailable");
    uint64_t retryEventAt = 0;
    for (;;) {
        ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(20));
        if (restartAdvertising.exchange(false)) {
            xQueueReset(rawQueue);
            advertising->start();
            retryEventAt = 0;
        }

        Clocks clocks;
        if (xQueuePeek(clockQueue, &clocks, 0) != pdTRUE) continue;
        const auto now = uptimeMs();
        uint64_t utcNow = 0;
        if (!clocks.utc.at(now, utcNow)) continue;

        EventPacket pending{};
        if (flashAvailable) {
            backlog.expire(utcNow);
            while (xQueuePeek(eventQueue, &pending, 0) == pdTRUE) {
                if (!backlog.append(pending.utcMs, pending.event)) break;
                xQueueReceive(eventQueue, &pending, 0);
            }
        }

        uint8_t bytes[max_record_bytes]{};
        if (connected && now >= retryEventAt) {
            Event next{};
            bool available = false;
            if (flashAvailable) {
                available = backlog.peek(utcNow, next);
            } else if (xQueuePeek(eventQueue, &pending, 0) == pdTRUE) {
                next = pending.event;
                available = true;
            }
            if (available && encode_event(next, bytes, sizeof(bytes)) == Error::ok) {
                eventCallbacks->confirmed = false;
                eventCharacteristic->setValue(bytes, wire::event::size);
                eventCharacteristic->indicate();
                if (eventCallbacks->confirmed) {
                    if (flashAvailable) {
                        if (!backlog.acknowledge()) retryEventAt = uptimeMs() + 250;
                    } else {
                        xQueueReceive(eventQueue, &pending, 0);
                    }
                } else {
                    retryEventAt = uptimeMs() + 250;
                }
            }
        }

        Summary summary{};
        if (xQueueReceive(summaryQueue, &summary, 0) == pdTRUE && connected &&
            clocks.demo.at(summary.time_ms, summary.time_ms) &&
            encode_summary(summary, bytes, sizeof(bytes)) == Error::ok) {
            summaryCharacteristic->setValue(bytes, wire::summary::size);
            summaryCharacteristic->notify();
        }

        Sample sample{};
        for (unsigned burst = 0; burst < 4 && xQueueReceive(rawQueue, &sample, 0) == pdTRUE; ++burst) {
            Raw raw{0, false, static_cast<uint8_t>(sample.channel), sample.size, {}};
            if (recordRaw && connected && clocks.demo.at(sample.uptimeMs, raw.time_ms)) {
                std::copy_n(sample.data, sample.size, raw.payload);
                if (encode_raw(raw, bytes, sizeof(bytes)) == Error::ok) {
                    rawCharacteristic->setValue(bytes, wire::raw::size);
                    rawCharacteristic->notify();
                }
            }
        }
    }
}
}

void setup() {
    pinMode(REFLOW_MOTOR_PIN, OUTPUT);
    digitalWrite(REFLOW_MOTOR_PIN, LOW);
    sensorQueue = xQueueCreate(256, sizeof(Sample));
    summaryQueue = xQueueCreate(1, sizeof(Summary));
    detectionQueue = xQueueCreate(64, sizeof(DetectionInput));
    eventQueue = xQueueCreate(max_config_items, sizeof(EventPacket));
    configQueue = xQueueCreate(1, sizeof(ConfigWrite));
    clockQueue = xQueueCreate(1, sizeof(Clocks));
    rawQueue = xQueueCreate(32, sizeof(Sample));
    if (!sensorQueue || !summaryQueue || !detectionQueue || !eventQueue ||
        !configQueue || !clockQueue || !rawQueue) {
        return;
    }
    if (xTaskCreate(bluetoothTask, "band-ble", 6144, nullptr, 2, &bluetoothHandle) != pdPASS) {
        return;
    }
    xTaskCreate(featuresTask, "band-features", 16384, nullptr, 2, nullptr);
    xTaskCreate(detectionTask, "band-detection", 8192, nullptr, 3, nullptr);
    xTaskCreate([](void*) { sampleSensors(acceptSample); }, "band-sampling", 4096, nullptr, 4, nullptr);
}

void loop() { vTaskDelay(portMAX_DELAY); }
