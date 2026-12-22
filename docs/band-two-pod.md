# Two-pod band

<img src="images/band-two-pod.png" alt="The Reflow Band: a green fabric band with a light watch pod and the black R logo on its lid" width="440">

The Reflow Band is a fabric wristband with two 3D-printed pods. The team chose this design on 22 December 2026. It replaces the four pods in [Band pods](band-pods.md).

Nobody has built this version yet. The numbers here come from the 3D model and from simulations, not from tests on a real band.

The band can't measure glucose. It notices warning signs and tells the wearer to check with a meter.

| To find | Open |
|---|---|
| The 3D model, the wiring and the 22 build steps | [Reflow Band, two-pod version](https://claude.ai/artifact/ULNHbybzYp3pNXTPvxsmPx) |
| The print files and print settings | [Print the two-pod band](../Hardware/two-pod-band/README.md) |
| The full-size sewing pattern | [Reflow band sewing pattern](../Hardware/Reflow%20band%20sewing%20pattern.pdf) |
| The logo files | [Reflow logo](brand/README.md) |

## Why the four pods became two

- A XIAO ESP32-S3 Plus charges the battery itself, so the band no longer needs the TP4056 charger or the MT3608 boost module.
- The heart-rate pod that the team printed is too small for its MAX30102 board. The pocket is about 18.4 x 13.4 mm and the board is 20.6 x 15.5 mm.
- The four-pod spec leaves about 18 mm for the GY-521 motion sensor, which is 20.3 mm along its pin row.

## Pods

<img src="images/band-inside.png" alt="Both pods with the lid and the fabric hidden: battery, XIAO, motion sensor and sweat board in the watch pod, and the skin contacts and heart-rate window on the sensor pod" width="400">

| Pod | Where | Contents | Outside size, mm |
|---|---|---|---|
| Watch pod | Back of the wrist | XIAO, battery, GY-521 motion sensor, sweat and motor board, coin motor, switch, antenna | 51.2 x 46 x 13.1 |
| Sensor pod | Inside of the wrist | MAX30102 heart-rate board, two M3 steel skin contacts, one resistor | 41.8 x 20.4 x 8 |

- The band is about 53 g in the model. The target in the brief is under 70 g.
- The watch pod is 1.1 mm over the 12 mm height target in the brief. The XIAO sits on top of the motion sensor, and that stack sets the height.
- Every part has 0.3 mm of room on each side for printing error. The setting is **Room for printing error** in each base.
- The band is for the left wrist. The sewing pattern is drawn for a wrist of 172 mm and says how to change it for another size.

## Lid and logo

The lid carries the R logo and no text. The logo is three black pieces, printed on their own and glued into seats in the light lid, so each print needs only one colour.

| Part | Size |
|---|---|
| Lid thickness | 1.8 mm |
| Logo pieces | 0.8 mm thick, 22.4 x 25.6 mm together |
| Seats in the lid | 0.4 mm deep, 0.2 mm wider than the pieces on each side |

Three taps on the logo send an SOS. The firmware counts the taps with the motion sensor in the watch pod.

In a simulated 50 N press on the logo, the lid has a safety factor of 2.1 and bends 0.63 mm. The targets are a factor of 2 and at most 0.8 mm. The simulation assumes PETG with 3 walls and 100% infill, so print the lid at 100%.

## Pins

The GPIO numbers are the same as on the four-pod band, so the firmware code doesn't change.

| Signal | GPIO | XIAO pad |
|---|---|---|
| I2C SDA | 8 | D9 |
| I2C SCL | 9 | D10 |
| Motor transistor, through 1 k | 4 | D3 |
| Sweat circuit output | 7 | D8 |

`pio run -e band_xiao -t upload` builds and flashes the firmware. CI compiles the `band_xiao` environment when the firmware changes. Nobody has flashed it to a XIAO yet. The sweat input stays off until that environment sets `REFLOW_EDA_PIN` and a calibrated `REFLOW_EDA_RESPONSE_RISE_MV`.

## Sweat circuit

- Reference: 100 k from 3V3 to pin 3 of the MCP6002, then 10 k + 10 k from pin 3 to GND with 100 nF across them. That is about 0.55 V.
- Amplifier: 470 k and 100 nF side by side from pin 1 to pin 2. Pin 1 goes to D8.
- Skin contact 1: 100 k from pin 2.
- Skin contact 2: 100 k to GND, inside the sensor pod. Never leave it out. It is meant to limit the current through the wearer if a faulty USB charger makes the ground wire live.

Output = 0.55 V x (1 + 470 k / (200 k + skin resistance)). It is about 0.55 V with dry, open contacts and about 1.8 V with the contacts bridged by a wire. Calibrate `REFLOW_EDA_RESPONSE_RISE_MV` on this circuit, not on an older one.

## Charging

- Take the band off first, always.
- Turn the switch on. It sits between the battery and the charger, so the battery doesn't charge with the switch off.
- Charge indoors, below 35 °C, and stay with it. The XIAO's charger can't feel the battery's temperature.
- Use only a battery with a protection circuit. The XIAO isn't a substitute for one.
- Stop using a battery that swells, smells or gets hot.

## Parts for one band

| Part | Count |
|---|---|
| Seeed Studio XIAO ESP32-S3 Plus, with its flat antenna and no header pins | 1 |
| Protected LiPo battery, 3.7 V, 400 mAh, type 802035, at most 40 x 21 x 8.5 mm with its taped end | 1 |
| GY-521 motion sensor board, header pins removed | 1 |
| MAX30102 heart-rate board, black MH-ET LIVE type, 20.6 x 15.5 mm, header pins removed | 1 |
| Coin vibration motor, bare disc with two wires, 10 mm across, 2.7 mm thick, 3 V | 1 |
| Slide switch SS12D00 with a 3 to 4 mm lever | 1 |
| MCP6002 op-amp, 8-pin DIP | 1 |
| PN2222A transistor | 1 |
| 1N4148 diode, across the motor | 1 |
| Quarter-watt resistors | 1 k x 1, 10 k x 2, 100 k x 3, 470 k x 1 |
| Ceramic capacitors | 100 nF x 3, 10 µF (10 V or more) x 1 |
| Perfboard, 2.54 mm pitch, cut to 10 x 8 holes | 1 |
| M2 x 8 countersunk self-tapping screws for plastic, stainless | 3 |
| M2 x 6 countersunk self-tapping screws for plastic, stainless | 2 |
| M3 x 6 button-head screws, ISO 7380, A2 or A4 stainless, as skin contacts | 2 |
| M3 stainless nuts and M3 flat solder lugs | 2 of each |
| Silicone USB-C dust plug, head at most 11 x 6 mm | 1 |
| PETG filament | About 14 g light and 5 g black |
| Silicone wire | 28 AWG in 7 colours, 26 AWG in red and black |
| Polyester-spandex sports fabric | 270 x 110 mm |
| 3D air mesh, 3 mm thick | 190 x 90 mm |
| Sew-on hook-and-loop tape, 40 to 50 mm wide | 120 mm |

The build also uses small amounts of heat-shrink tube, polyimide tape, 0.2 mm double-sided tape, 1 mm EVA foam, 0.1 mm clear PET film, super glue gel, neutral-cure silicone, conformal coating and polyester thread.

## Still unproven

- The circuit, on real parts.
- The firmware, on a real XIAO.
- SOS while the motor runs. The motor now shares the watch pod with the motion sensor. In the four-pod band they were in different pods. Run a dose buzz and a long buzz, and check that neither one counts as taps.
- The fit of the printed pods around the real parts.
- The heart-rate signal through the clear window film.
- The strength of a real printed lid.
- Comfort, battery life and sweat resistance. The band is meant to take splashes, not showers or swimming.
- Safety. Have someone qualified in electronics check the band before anyone wears it.
