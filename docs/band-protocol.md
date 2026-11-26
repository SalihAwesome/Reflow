# Reflow Band protocol, version 1

The band advertises the service UUID. Put the complete local name `Reflow Band` in the scan response so the 128-bit UUID has room in the advertisement. Filter for the service UUID when pairing.

| GATT item | UUID | Property |
| --- | --- | --- |
| Service | `244411d6-220a-4f11-a551-57736c9df54e` | |
| Summary | `29d8c987-8081-4e47-bc92-35824df46a8f` | Notify |
| Event | `9a61a448-2ac2-4142-a89b-aeffca85fb5b` | Indicate |
| Config | `fe9f90c7-a5ba-485e-b788-6b9178a2f4d3` | Write with response |
| Raw recording | `aa5eeaac-6b19-4829-9541-80a7dfe623af` | Notify |

D15 sets one summary per minute, storage for up to 48 hours of offline events, and a raw stream that starts disabled. Events go out when they occur. The app carries the source flag through to the UI and labels data from the simulator as simulated.

## Wire records

All offsets are in bytes from the start of the record. The first byte is the record ID. Multi-byte fields are little-endian. Each record is at most 20 bytes.

Telemetry flag bit 0 marks simulated data. A real band clears it. Flags with unassigned bits set are invalid. A heart rate of zero represents a missing reading. Basis points encode a unitless fraction from 0 to 10,000, where 10,000 is 100%. Activity carries the band's unsigned activity count and battery carries a whole percent from 0 through 100.

| Record | ID | Bytes | Fields by byte offset |
| --- | --- | --- | --- |
| Summary | 1 | 19 | 1 flags (u8), 2 time (u48), 8 tremor share (u16 basis points), 10 tremor minutes (u16), 12 heart rate (u16 bpm), 14 skin conductance response count (u16), 16 activity (u16), 18 battery percent (u8) |
| Event | 2 | 19 | 1 flags (u8), 2 time (u48), 8 event type (u8), 9 confidence (u16 basis points), 11 tremor share (u16 basis points), 13 heart rate (u16 bpm), 15 skin conductance response count (u16), 17 activity (u16) |
| Config header | 3 | 18 | 1 flags (u8, bit 0 enables raw recordings), 2 corrected UTC time (u48), 8 demo offset (i48, two's complement), 14 active modes (u16 bitmask), 16 dose record count (u8), 17 threshold record count (u8) |
| Config dose | 4 | 7 | 1 scheduled dose time (u48) |
| Config threshold | 5 | 6 | 1 threshold ID (u8, nonzero), 2 value (finite IEEE 754 binary32) |
| Raw recording | 6 | 20 | 1 flags (u8), 2 time (u48), 8 channel (u8), 9 payload length (u8), 10 payload (1–10 opaque bytes followed by zero padding) |

Raw channel IDs are 1 for motion, 2 for PPG, and 3 for skin conductance. Channel payloads use the sensor encoding selected by the sampling firmware. Raw recording is for validation.

| Event type | Code |
| --- | --- |
| `sleep` | 1 |
| `sos` | 2 |
| `fall` | 3 |
| `doseBuzz` | 4 |
| `heartRateTooLow` | 5 |
| `lowSugarWarning` | 6 |
| `wearingOff` | 7 |
| `seizure` | 8 |
| `shortSleep` | 9 |
| `doseFired` | 10 |
| `longBuzz` | 11 |
| `wake` | 12 |

The `sleep` event records the confirmed sleep-onset time, and `wake` records the start of confirmed waking. Both are produced by the sleep mode. The optional `shortSleep` warning carries the same timestamp as the corresponding wake event.

A `doseFired` timestamp records when the band began the dose buzz. A `longBuzz` timestamp records when the check-the-app buzz began.

## Config writes and clocks

Send the header, the counted dose records, then the counted threshold records together in one long write. A config supports up to 64 dose and threshold items combined. A header with both counts zero is valid. Each threshold ID appears once per write. Detection units assign threshold IDs and their measurement units.

Stage the complete config before applying it. Keep the current config if the write is truncated, an item is invalid, the records are out of order, or extra bytes follow the counted records. The same record boundaries also permit a transport to stage consecutive one-record writes if the phone needs that fallback. Restart from the header when retrying.

Every timestamp uses Unix epoch milliseconds. The header carries skew-corrected server UTC milliseconds and a separate signed demo offset in milliseconds. The band adds the offset once to obtain the app's demo clock. Dose times use that clock, as do summary, event, and raw timestamps. A demo jump or reset changes the offset independently of clock synchronization.

The mode bitmask uses these bit positions.

| Bit | Mode |
| --- | --- |
| 0 | `sleep` |
| 1 | `sos` |
| 2 | `fall` |
| 3 | `doseBuzz` |
| 4 | `heartRateTooLow` |
| 5 | `lowSugarWarning` |
| 6 | `wearingOff` |
| 7 | `seizure` |
| 8 | `shortSleep` |

## Code and checks

The TypeScript codec reads [the shared protocol](../shared/band-protocol.json). Regenerate the C++ layout after changing it with `node tools/generate-band-protocol.mjs` from the repository root. The web test checks that the native layout matches the shared file and that the TypeScript encoders produce the vectors the native test decodes.

Run `npm exec -- vitest run tests/band-protocol.test.ts` from `web/` and `pio test -e native` from `firmware/`. The simulator supplies timed packets for rest, a low-sugar warning, a fall, three taps, and a wearing-off rise. Playback takes a caller-supplied clock so a test can advance through the scenes without waiting for real minutes.

## Detection inputs

The detection library takes motion and feature timestamps from a monotonic clock in milliseconds. The sampling firmware converts detection timestamps to the synchronized wire clock and attaches the feature snapshot. It selects modes from the active plan. Sleep runs for every patient, and the sampling firmware evaluates the short-sleep warning on wake when that mode is enabled.

Fall and SOS use raw 50 Hz acceleration in g. The remaining modes use regularly spaced feature frames. Activity is the fraction of active IMU transitions in the window. Motion and fine tremor use the total and 8–12 Hz acceleration power in g². Rhythm uses the share of non-DC power around the largest FFT peak. Each frame carries a skin-conductance response count and a conductance level in consistent units. Missing features are represented as NaN inside the library.

The demo builder labels five minutes of continuous resting data as a short baseline. Threshold IDs, units, and reasons are in [the shared defaults](../shared/band-thresholds.json). Generate the firmware constants with `node tools/generate-band-thresholds.mjs`. CI checks the generated header. Wire confidence expresses rule evidence in basis points. It has no probability calibration.

Replay the synthetic detection recordings with `pio test -e native -f test_detection -v` from `firmware/`. Raw-stream negative recordings are due after U34.
