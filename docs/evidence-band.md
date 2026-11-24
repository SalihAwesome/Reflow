# Band evidence

## Tremor frequency

The vibration rig reference instrument is `null` because the team has yet to choose a tachometer, Hall sensor, or phone accelerometer app. The six planned setpoints come from U37 in the software plan.

| Setpoint (Hz) | Band (Hz) | Reference (Hz) | Absolute error (Hz) | Status |
| --- | --- | --- | --- | --- |
| 3 | | | | not measured |
| 4 | | | | not measured |
| 6 | | | | not measured |
| 8 | | | | not measured |
| 10 | | | | not measured |
| 12 | | | | not measured |

Mean absolute error is not available until readings are measured.

## Resting heart rate

The reference is a finger pulse oximeter. Record the band's heart rate and the oximeter's reading at the same time for each of the ten resting trials.

| Trial | Band (bpm) | Reference (bpm) | Absolute error (bpm) | Status |
| --- | --- | --- | --- | --- |
| 1 | | | | not measured |
| 2 | | | | not measured |
| 3 | | | | not measured |
| 4 | | | | not measured |
| 5 | | | | not measured |
| 6 | | | | not measured |
| 7 | | | | not measured |
| 8 | | | | not measured |
| 9 | | | | not measured |
| 10 | | | | not measured |

Mean absolute error is not available until readings are measured.

## Recording results

- Record the reference instrument for the rig and identify the oximeter used.
- Enter both readings for each measured row and calculate the absolute difference between them. For the rig, use the independently measured speed in Hz. The target setpoint identifies the trial.
- Give the mean of the absolute differences for each check in its own units, rounded to two decimal places. Include every paired reading, including poor results. Keep any unmeasured rows marked `not measured`.

## Rig operation

Build the `rig` environment from `firmware/`. The ESP32-C3 SuperMini exposes its command console over native USB. Connect GPIO 4 to the active-high PWM input of the motor driver and use the driver's specified carrier frequency. Supply the motor through the driver.

1. Send `configure <carrier_hz>` to enable PWM with the motor stopped.
2. Send `duty <0-255>` and adjust it using the external speed reference. When the motor has reached the selected speed, send `save <setpoint_hz>` to keep that duty for the target. Repeat for each setpoint being measured.
3. Send `run <setpoint_hz>` to apply its saved calibration. The console prints the target. Record the reference instrument's reading with the band reading for each trial because motor speed can drift.
4. Send `stop` to set duty to zero. The rig starts stopped and clears its setpoints on reset.
