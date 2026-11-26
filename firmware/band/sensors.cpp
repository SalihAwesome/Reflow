#include "sensors.h"

#include <Arduino.h>
#include <Wire.h>
#include <esp_timer.h>

namespace band_firmware {
namespace {

using reflow_band::RawChannel;
constexpr unsigned samplePeriodMs = 1000 / opticalAndMotionRateHz;
constexpr unsigned conductancePeriodMs = 1000 / conductanceRateHz;
constexpr unsigned pollTicks = 1;

uint64_t uptimeMs() { return static_cast<uint64_t>(esp_timer_get_time()) / 1000; }

bool writeRegister(uint8_t address, uint8_t reg, uint8_t value) {
    Wire.beginTransmission(address);
    Wire.write(reg);
    Wire.write(value);
    return Wire.endTransmission() == 0;
}

bool readRegisters(uint8_t address, uint8_t reg, uint8_t* data, size_t length) {
    Wire.beginTransmission(address);
    Wire.write(reg);
    if (Wire.endTransmission(false) != 0 || Wire.requestFrom(address, length) != length) {
        return false;
    }
    for (size_t index = 0; index < length; ++index) {
        data[index] = static_cast<uint8_t>(Wire.read());
    }
    return true;
}

#if REFLOW_MPU6050
namespace mpu {

// TDK RM-MPU-6000A-00 rev 4.2, sections 4.2–4.6, 4.17, 4.28–4.32.
constexpr uint8_t address = 0x68;
constexpr uint8_t sampleDivider = 0x19;
constexpr uint8_t config = 0x1a;
constexpr uint8_t accelerationConfig = 0x1c;
constexpr uint8_t fifoSources = 0x23;
constexpr uint8_t interruptEnable = 0x38;
constexpr uint8_t interruptStatus = 0x3a;
constexpr uint8_t userControl = 0x6a;
constexpr uint8_t power = 0x6b;
constexpr uint8_t fifoCount = 0x72;
constexpr uint8_t fifoData = 0x74;
constexpr uint8_t whoAmI = 0x75;
constexpr uint8_t fifoOverflow = 0x10;
constexpr unsigned fifoCapacityBytes = 1024;

bool initialize() {
    uint8_t id = 0;
    if (!readRegisters(address, whoAmI, &id, 1) || id != address ||
        !writeRegister(address, power, 0x01)) {
        return false;
    }
    vTaskDelay(pdMS_TO_TICKS(100));  // Allow the PLL and sensors to settle.
    return writeRegister(address, userControl, 0) &&
           writeRegister(address, userControl, 0x04) &&
           writeRegister(address, config, 0x04) &&  // 21 Hz accelerometer DLPF.
           writeRegister(address, sampleDivider, 1000 / opticalAndMotionRateHz - 1) &&
           writeRegister(address, accelerationConfig, 0x08) &&  // ±4 g.
           writeRegister(address, fifoSources, 0x08) &&  // XYZ acceleration.
           writeRegister(address, interruptEnable, fifoOverflow) &&
           writeRegister(address, userControl, 0x40);
}

bool readFifo(SampleSink sink, uint32_t& sequence) {
    uint8_t status = 0;
    uint8_t countBytes[2]{};
    if (!readRegisters(address, interruptStatus, &status, 1) ||
        !readRegisters(address, fifoCount, countBytes, sizeof(countBytes))) {
        return false;
    }
    const unsigned byteCount = (unsigned(countBytes[0]) << 8) | countBytes[1];
    if ((status & fifoOverflow) || byteCount >= fifoCapacityBytes) {
        return false;
    }
    const uint64_t newest = uptimeMs();
    uint8_t frames[motionFrameSize * 8]{};
    for (unsigned remaining = byteCount / motionFrameSize; remaining > 0;) {
        const unsigned chunk = min(remaining, unsigned(sizeof(frames) / motionFrameSize));
        if (!readRegisters(address, fifoData, frames, chunk * motionFrameSize)) {
            return false;
        }
        for (unsigned index = 0; index < chunk; ++index) {
            const auto age = uint64_t(--remaining) * samplePeriodMs;
            Sample sample{RawChannel::motion, sequence++, newest >= age ? newest - age : 0, motionFrameSize, {}};
            memcpy(sample.data, frames + index * motionFrameSize, motionFrameSize);
            sink(sample);
        }
    }
    return true;
}

}
#endif

#if REFLOW_MAX30102
namespace max30102 {

// Analog Devices MAX30102 rev 1, Register Map and Register Details.
constexpr uint8_t address = 0x57;
constexpr uint8_t statusRegister = 0x00;
constexpr uint8_t fifoWritePointer = 0x04;
constexpr uint8_t fifoData = 0x07;
constexpr uint8_t fifoConfig = 0x08;
constexpr uint8_t modeConfig = 0x09;
constexpr uint8_t opticalConfig = 0x0a;
constexpr uint8_t redCurrent = 0x0c;
constexpr uint8_t infraredCurrent = 0x0d;
constexpr uint8_t partIdRegister = 0xff;
constexpr uint8_t resetBit = 0x40;
constexpr uint8_t fifoFullBit = 0x80;
constexpr uint8_t fifoPointerMask = 0x1f;

bool initialize() {
    uint8_t id = 0;
    if (!readRegisters(address, partIdRegister, &id, 1) || id != 0x15 ||
        !writeRegister(address, modeConfig, resetBit)) {
        return false;
    }
    vTaskDelay(pdMS_TO_TICKS(20));
    uint8_t mode = 0;
    return readRegisters(address, modeConfig, &mode, 1) && !(mode & resetBit) &&
           writeRegister(address, opticalConfig, 0x27) &&  // 100 Hz, 411 µs, 4096 nA.
           writeRegister(address, fifoConfig, 0x20) &&  // Average 2, no rollover, effective 50 Hz.
           writeRegister(address, redCurrent, 0x1f) &&
           writeRegister(address, infraredCurrent, 0x3f) &&
           writeRegister(address, modeConfig, 0x03);  // Red then IR; only pulse rate is calculated.
}

bool readFifo(SampleSink sink, uint32_t& sequence) {
    uint8_t pointers[3]{};
    uint8_t status = 0;
    if (!readRegisters(address, statusRegister, &status, 1) ||
        !readRegisters(address, fifoWritePointer, pointers, sizeof(pointers)) ||
        (status & fifoFullBit) || pointers[1] != 0) {
        return false;
    }
    const uint64_t newest = uptimeMs();
    unsigned remaining = (unsigned(pointers[0]) + 32 - pointers[2]) & fifoPointerMask;
    // Keep each burst smaller than Wire's default buffer.
    uint8_t frames[opticalFrameSize * 8]{};
    while (remaining > 0) {
        const unsigned chunk = min(remaining, unsigned(sizeof(frames) / opticalFrameSize));
        if (!readRegisters(address, fifoData, frames, chunk * opticalFrameSize)) {
            return false;
        }
        for (unsigned index = 0; index < chunk; ++index) {
            const auto age = uint64_t(--remaining) * samplePeriodMs;
            Sample sample{RawChannel::ppg, sequence++, newest >= age ? newest - age : 0, opticalFrameSize, {}};
            memcpy(sample.data, frames + index * opticalFrameSize, opticalFrameSize);
            sink(sample);
        }
    }
    return true;
}

}
#endif

template<typename Open, typename Read>
void pollSensor(bool& ready, uint64_t& retryMs, uint32_t& sequence, uint64_t now,
                SampleSink sink, Open initialize, Read readFifo) {
    if (!ready && now >= retryMs) {
        ready = initialize();
        retryMs = now + 1000;
    }
    if (ready && !readFifo(sink, sequence)) {
        ready = false;
        ++sequence;  // Mark the discontinuity before collecting another window.
    }
}

}

void sampleSensors(SampleSink sink) {
    Wire.begin(SDA, SCL, 400000);
    Wire.setTimeOut(10);
#if REFLOW_MPU6050
    bool motionReady = false;
    uint64_t motionRetryMs = 0;
    uint32_t motionSequence = 0;
#endif
#if REFLOW_MAX30102
    bool opticalReady = false;
    uint64_t opticalRetryMs = 0;
    uint32_t opticalSequence = 0;
#endif
#ifdef REFLOW_EDA_PIN
    uint64_t conductanceNextMs = uptimeMs();
    uint32_t conductanceSequence = 0;
#endif
    for (;;) {
        const auto now = uptimeMs();
#if REFLOW_MPU6050
        pollSensor(motionReady, motionRetryMs, motionSequence, now, sink, mpu::initialize, mpu::readFifo);
#endif
#if REFLOW_MAX30102
        pollSensor(opticalReady, opticalRetryMs, opticalSequence, now, sink, max30102::initialize, max30102::readFifo);
#endif
#ifdef REFLOW_EDA_PIN
        if (now >= conductanceNextMs) {
            const auto skipped = (now - conductanceNextMs) / conductancePeriodMs;
            conductanceSequence += skipped;
            conductanceNextMs += (skipped + 1) * conductancePeriodMs;
            const auto millivolts = analogReadMilliVolts(REFLOW_EDA_PIN);
            const Sample sample{RawChannel::skinConductance, conductanceSequence++, now, 2,
                                {static_cast<uint8_t>(millivolts >> 8), static_cast<uint8_t>(millivolts)}};
            sink(sample);
        }
#endif
        vTaskDelay(pollTicks);
    }
}

}
