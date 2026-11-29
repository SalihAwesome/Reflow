# Reflow Band firmware

The `band` build uses the XIAO ESP32-S3 profile, the GY-521 MPU-6050 and the MAX30102. The sensors share the board's SDA and SCL I²C pins. The driver build flags are in `firmware/platformio.ini`. Both sensors supply 50 FIFO frames per second to the DSP. The MAX30102 uses two-sample hardware averaging and keeps the red and infrared channels available for recordings. The firmware derives heart rate from the infrared channel. It does not calculate oxygen saturation.

The team has a GOOUUU ESP32-S3 dev board with an ESP32-S3-N16R8 module, not a XIAO (team decision, 29 Nov). The `band` build still targets the XIAO. The analog wiring has not been confirmed.

```json
{
  "boardBought": {
    "value": "GOOUUU ESP32-S3 dev board, ESP32-S3-N16R8 module (16 MB flash, 8 MB octal PSRAM)",
    "reason": "The team has this board and no XIAO. No PlatformIO environment for it exists yet."
  },
  "edaInputPin": {
    "value": null,
    "reason": "The team has not confirmed the skin-conductance circuit's ADC connection and response calibration. The planned pin is GPIO7."
  },
  "batteryGauge": {
    "value": null,
    "reason": "The band powers the board through a TP4056 charger and an MT3608 5 V boost, and no battery measurement circuit has been specified."
  }
}
```

## Planned wiring on the GOOUUU board

The power chain and pod layout are in the Reflow Band hardware section of `docs/project-brief.md`. The board is powered at 5 V through V5IN.

| Signal | Board pin | Note |
|---|---|---|
| I²C SDA for the MPU-6050 and MAX30102 | G8 | The ESP32-S3 Arduino default `SDA`, so `Wire.begin(SDA, SCL)` in `sensors.cpp` needs no change |
| I²C SCL | G9 | The ESP32-S3 Arduino default `SCL` |
| Motor transistor | G4 | The same GPIO as the XIAO's D3 |
| EDA op-amp output | G7 | An ADC1 pin, which keeps working while Bluetooth is on |
| Sensor power | 3V3 and GND | The GY-521 and MAX30102 run on 3.3 V |

Keep these pins free:

- G35, G36 and G37. The module's octal PSRAM uses them.
- G0, G3, G45 and G46. They are strapping pins that set how the chip boots.
- G19 and G20. They carry the OTG USB port.
- G43 and G44. They are TX and RX for the TTL USB port.
- G38 and G48. One of them drives the board's RGB LED.

A build environment for this board needs these settings:

- `board = esp32-s3-devkitc-1` with `board_upload.flash_size = 16MB` and `board_build.partitions = default_16MB.csv`, so LittleFS has room for the event store.
- `-D REFLOW_MOTOR_PIN=4`, because `main.cpp` defaults the motor to the XIAO pin name `D3`, which the generic ESP32-S3 profile may not define.
- `-D REFLOW_EDA_PIN=7` once the skin-conductance circuit is wired and calibrated.
- `-D ARDUINO_USB_CDC_ON_BOOT=1` only to flash and monitor through the OTG port. The TTL port works without it.

The firmware does not use PSRAM, so the environment does not need a PSRAM memory setting.

If the skin-conductance circuit is ready, set `REFLOW_EDA_PIN` and the calibrated `REFLOW_EDA_RESPONSE_RISE_MV` in the build flags. The ADC samples at 8 Hz. With the circuit disabled, the required v1 response-count field carries zero. The required v1 battery byte also carries zero on this build as a placeholder for an unavailable reading.

## Check the summaries

Once a person has assembled and flashed the band, use nRF Connect to connect to the advertised Reflow Band service. Subscribe to Summary notifications and write a valid U30 config header with the current Unix time in milliseconds, zero demo offset, and zero modes, doses, thresholds and flags. The config write sets the clock. The band reports one summary per elapsed minute after startup once it has a clock. The heart-rate field is zero when the DSP does not have a reading.

The motion fields report the ratio of total tremor-band power to total motion power and the cumulative number of minutes that contain a window with a peak in the tremor band and at least half its power there. Activity counts adjacent samples whose acceleration vectors differ by at least `activityTransitionG`. Its demo default is in `shared/band-thresholds.json`, and a config write can change it. The detection frame uses the same count as its activity share. The pulse readings and the motion readings still need the physical checks in U33 and U37.

The raw characteristic starts disabled and is enabled by the raw flag on a valid config write. It stops on disconnect. Motion payloads contain three signed big-endian 16-bit accelerometer counts in X, Y, Z order, at 8192 counts per g. Optical payloads contain the three-byte red value followed by the three-byte infrared value, MSB first. Skin-conductance payloads carry two big-endian bytes in millivolts. The raw characteristic is for bench recordings. Delivery is best effort.

## Config, alerts and replay

The band applies the full config after decoding a complete write. The write replaces the enabled modes, dose times and threshold overrides. Omitted threshold IDs use the shared defaults. An unknown threshold ID, an invalid value or an attempt to change the fixed three-tap SOS count leaves the previous config in effect.

The motor output uses the XIAO D3 pin (GPIO4) through the transistor driver. A build can override it with `REFLOW_MOTOR_PIN`. A dose plays two 150 ms pulses separated by 150 ms. A check-the-app alert plays one 650 ms pulse. `doseFired` and `longBuzz` carry the timestamp of the start of their pattern. The band skips dose times that already passed when it receives the schedule. Resyncing with the same demo offset preserves fired times. A change in offset re-evaluates the schedule against the new demo clock.

The band detects SOS from the raw accelerometer samples. Detection modes that need skin conductance or a complete resting baseline need the wired and calibrated EDA input described above. A missing sensor reading cannot supply that evidence.

LittleFS holds the most recent 512 events for up to 48 hours. Confirmed Bluetooth indications remove entries. Pending events replay oldest first by corrected UTC, even across demo offset changes, and retain their original wire timestamps. After a power cycle the phone supplies a fresh clock before replay. Before the first sync of a boot, untimestamped events wait in RAM until a clock is available.
