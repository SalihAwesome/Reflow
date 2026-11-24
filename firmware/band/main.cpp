#include <Arduino.h>
#include <BLE2902.h>
#include <BLEDevice.h>
#include <esp_timer.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>

#include "band_telemetry.h"
#include "events.h"
#include "sensors.h"

namespace {
using namespace band_firmware;
using namespace reflow_band;
using namespace reflow_dsp;

// The service identity is defined by shared/band-protocol.json.
constexpr char deviceName[] = "Reflow Band";
constexpr char serviceUuid[] = "244411d6-220a-4f11-a551-57736c9df54e";
constexpr char summaryUuid[] = "29d8c987-8081-4e47-bc92-35824df46a8f";
constexpr char eventUuid[] = "9a61a448-2ac2-4142-a89b-aeffca85fb5b";
constexpr char configUuid[] = "fe9f90c7-a5ba-485e-b788-6b9178a2f4d3";
constexpr char rawUuid[] = "aa5eeaac-6b19-4829-9541-80a7dfe623af";

struct ClockUpdate {
    uint64_t utcMs;
    int64_t offsetMs;
    uint64_t uptimeMs;
    bool rawEnabled;
};

struct EventPacket {
    Event event;
    uint64_t uptimeMs;
};

QueueHandle_t sensorQueue;
QueueHandle_t summaryQueue;
QueueHandle_t detectionQueue;
QueueHandle_t eventQueue;
QueueHandle_t configQueue;
QueueHandle_t rawQueue;
TaskHandle_t bluetoothHandle;
std::atomic<bool> recordRaw{false};
std::atomic<bool> connected{false};
std::atomic<bool> restartAdvertising{false};

uint64_t uptimeMs() { return static_cast<uint64_t>(esp_timer_get_time()) / 1000; }

void wakeBluetooth() { xTaskNotifyGive(bluetoothHandle); }

void acceptSample(const Sample& sample) {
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
        }

        const auto axes = unpackAcceleration(sample.data);
        const float values[] = {axes.x, axes.y, axes.z};
        MotionSpectrum spectra[3]{};
        for (unsigned axis = 0; axis < 3; ++axis) {
            analyzers_[axis].push(values[axis], spectra[axis]);
        }
        double total = 0;
        double tremor = 0;
        MotionSpectrum strongest{};
        for (const auto& spectrum : spectra) {
            total += spectrum.totalPower;
            tremor += spectrum.tremorBandPower;
            if (spectrum.totalPower > strongest.totalPower) {
                strongest = spectrum;
            }
        }
        if (total > 0) {
            minute_.addMotion(total, tremor, strongest.peakHz);
        }

        activity_[activityCount_++] = axes;
        if (activityCount_ == activity_.size()) {
            // RMS change gives a per-window reference in the same units as countActivity.
            double squares = 0;
            for (size_t index = 1; index < activity_.size(); ++index) {
                const auto& current = activity_[index];
                const auto& previous = activity_[index - 1];
                const double x = current.x - previous.x;
                const double y = current.y - previous.y;
                const double z = current.z - previous.z;
                squares += x * x + y * y + z * z;
            }
            if (squares > 0) {
                const auto reference = static_cast<float>(std::sqrt(squares / (activity_.size() - 1)));
                size_t count = 0;
                if (countActivity(activity_.data(), activity_.size(), reference, count)) {
                    minute_.addActivity(count);
                }
            }
            activity_[0] = activity_.back();
            activityCount_ = 1;  // Keep the transition across consecutive windows.
        }
    }

    void optical(const Sample& sample, bool gap) {
        if (gap) {
            opticalCount_ = 0;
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
            minute_.addHeartRate(measured ? static_cast<uint16_t>(std::lround(bpm)) : heart_rate_missing);
            opticalCount_ = 0;
        }
    }

    void conductance(const Sample& sample, bool gap) {
#ifdef REFLOW_EDA_RESPONSE_RISE_MV
        if (gap) {
            conductanceCount_ = 0;
        }
        conductance_[conductanceCount_++] = (uint16_t(sample.data[0]) << 8) | sample.data[1];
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
    std::array<Acceleration, motionWindowSize> activity_{};
    MotionWindow ppg_{};
    size_t activityCount_ = 0;
    size_t opticalCount_ = 0;
#ifdef REFLOW_EDA_RESPONSE_RISE_MV
    std::array<float, conductanceRateHz * 60> conductance_{};
    size_t conductanceCount_ = 0;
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
        recordRaw = false;
        connected = false;
        restartAdvertising = true;
        wakeBluetooth();
    }
};

class ConfigCallbacks final : public BLECharacteristicCallbacks {
    void onWrite(BLECharacteristic* characteristic) override {
        const auto bytes = characteristic->getValue();
        Config config{};
        if (decode_config(reinterpret_cast<const uint8_t*>(bytes.c_str()), bytes.length(), config) == Error::ok) {
            const ClockUpdate update{config.corrected_utc_ms, config.demo_offset_ms, uptimeMs(), config.raw_stream_enabled};
            xQueueOverwrite(configQueue, &update);
            wakeBluetooth();
        }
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

void detectionTask(void*) {
    // U34 feeds this queue from the U32 mode rules and owns the offline event store.
    for (;;) {
        EventPacket packet{};
        if (xQueueReceive(detectionQueue, &packet, portMAX_DELAY) == pdTRUE &&
            xQueueSend(eventQueue, &packet, 0) == pdTRUE) {
            wakeBluetooth();
        }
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

    BandClock clock;
    for (;;) {
        ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(20));
        if (restartAdvertising.exchange(false)) {
            xQueueReset(configQueue);
            xQueueReset(rawQueue);
            recordRaw = false;
            advertising->start();
        }

        ClockUpdate update{};
        if (xQueueReceive(configQueue, &update, 0) == pdTRUE &&
            clock.synchronize(update.utcMs, update.offsetMs, update.uptimeMs)) {
            recordRaw = connected && update.rawEnabled;
        }

        uint8_t bytes[max_record_bytes]{};
        EventPacket pending{};
        if (xQueueReceive(eventQueue, &pending, 0) == pdTRUE && connected &&
            clock.at(pending.uptimeMs, pending.event.time_ms) &&
            encode_event(pending.event, bytes, sizeof(bytes)) == Error::ok) {
            eventCharacteristic->setValue(bytes, wire::event::size);
            eventCharacteristic->indicate();
        }

        Summary summary{};
        if (xQueueReceive(summaryQueue, &summary, 0) == pdTRUE && connected &&
            clock.at(summary.time_ms, summary.time_ms) &&
            encode_summary(summary, bytes, sizeof(bytes)) == Error::ok) {
            summaryCharacteristic->setValue(bytes, wire::summary::size);
            summaryCharacteristic->notify();
        }

        Sample sample{};
        for (unsigned burst = 0; burst < 4 && xQueueReceive(rawQueue, &sample, 0) == pdTRUE; ++burst) {
            Raw raw{0, false, static_cast<uint8_t>(sample.channel), sample.size, {}};
            if (recordRaw && connected && clock.at(sample.uptimeMs, raw.time_ms)) {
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

namespace band_firmware {

bool submitDetectedEvent(reflow_band::Event event, uint64_t sampleUptimeMs) {
    event.simulated = false;
    const EventPacket packet{event, sampleUptimeMs};
    return xQueueSend(detectionQueue, &packet, 0) == pdTRUE;
}

}

void setup() {
    sensorQueue = xQueueCreate(256, sizeof(Sample));
    summaryQueue = xQueueCreate(1, sizeof(Summary));
    detectionQueue = xQueueCreate(16, sizeof(EventPacket));
    eventQueue = xQueueCreate(16, sizeof(EventPacket));
    configQueue = xQueueCreate(1, sizeof(ClockUpdate));
    rawQueue = xQueueCreate(32, sizeof(Sample));
    if (!sensorQueue || !summaryQueue || !detectionQueue || !eventQueue || !configQueue || !rawQueue) {
        return;
    }
    if (xTaskCreate(bluetoothTask, "band-ble", 6144, nullptr, 2, &bluetoothHandle) != pdPASS) {
        return;
    }
    xTaskCreate(featuresTask, "band-features", 16384, nullptr, 2, nullptr);
    xTaskCreate(detectionTask, "band-detection", 3072, nullptr, 3, nullptr);
    xTaskCreate([](void*) { sampleSensors(acceptSample); }, "band-sampling", 4096, nullptr, 4, nullptr);
}

void loop() { vTaskDelay(portMAX_DELAY); }
