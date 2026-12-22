# Band pods: design spec for 3D printing

> The team replaced this design on 22 December 2026 with the [two-pod band](band-two-pod.md). Don't print or build from this file. It stays as the record of the four-pod design.

This file describes the printed pods of the Reflow Band in enough detail to model them in CAD. Give it to whoever builds the 3D files, person or AI. The four-pod band used the GOOUUU ESP32-S3 dev board with a separate charger and boost module.

All sizes are in millimetres. Sizes marked "measure" are estimates. Measure them with calipers on the real part before you model or print, and change the number in this file.

## What changed from the brief

The team's part sizes didn't fit the three pods in the brief, so the layout changed:

- The band has four pods, not three. The MT3608 boost module moves to its own small pod D, next to pod A. Pod B keeps the battery, the charger and the switch in one row along the arm, so it stays narrow enough for the pinky side of the arm.
- The GY-521 motion sensor moves from pod C to pod D. Any pod fixed firmly to the wrist feels the same tremor and taps, and pod C had no room left for it.
- The pods have flat undersides with chamfered edges, not undersides curved to the wrist. A flat board on a curved floor wastes about 2 mm of height, and the 3D air mesh fills the gap between a flat pod and the arm. Flat undersides also print flat on the bed, with no supports.
- The skin electrodes are two stainless M3 button-head screws, not snaps. The team's ECG snap leads don't fit inside pod C. Each head is 25 to 32 × 14 to 18 × 6 to 9 mm, as big as the heart-rate sensor and its window together, and it is taller than the pod's inside. Keep the snap leads for bench tests of the sweat circuit with gel electrodes.
- The band is 90 mm tall, not 70 to 80 mm. Pods A and B are 73 to 74 mm long, and the wires need an 8 mm channel along one edge.
- The band is for the left wrist. See "Band layout" for why.

## Part sizes

| Part | Size used in this spec, L × W × H | Source | Notes |
|---|---|---|---|
| GOOUUU ESP32-S3 board | 69 × 28 × 5.0 | Team estimate 67–69 × 27–28; height is 1.6 PCB + 3.4 tallest part | Pin headers removed. With headers it is 13–15 tall and pod A would be about 19 mm tall. Measure the 4 mounting holes: diameter and centre positions. |
| 802035 LiPo | 35 × 20 × 8 | Team estimate | Includes the protection board under the yellow tape. Cut the plug off and solder the wires. |
| TP4056 USB-C module with protection | 28 × 17.5 × 5 | Typical module, measure | Includes the USB-C socket. Measure the socket's centre height and where the two LEDs sit. |
| MT3608 boost module | 37 × 17.5 × 6 max | Buying limit | Buy a version with a small flat trimmer. The common version with a tall blue 3296 trimmer is about 12 mm tall and does not fit. Measure the trimmer position. |
| SS12D00G4 slide switch | Body 8.6 × 3.6 × 3.5, lever 4 | Typical part, measure | Measure the lever's travel. |
| GY-521 / MPU-6050 | 20 × 16 × 3.5 | Team estimate 20 × 16; height without pins | Don't solder the header. Solder wires to the pads. Measure the 2 mounting holes, about Ø3. |
| MAX30102 board | 18 × 13 × 4 | Team estimate | Measure the position of the sensor chip, 5.6 × 3.3 × 1.55, and of any other part on the sensor side. |
| Coin vibration motor | Ø10 × 2.7 | Team, as labeled | Excludes wires. |
| Sweat circuit perfboard | 24 × 14 × 7.2 | Design choice | 9 × 5 holes at 2.54 mm. Holds the 8-pin DIP op-amp, the motor transistor and diode, and resistors. The DIP sits flat on the board, and its legs are cut to 1 mm below the board. |
| Electrode screw | M3 × 6, ISO 7380 button head, A2 stainless | To buy | Head Ø5.7 × 1.65. |

## Rules for every pod

### Axes

- Z = 0 is the outer face of the floor, the side toward the skin. +Z points up toward the lid.
- X runs along the arm. −X is the elbow end and +X is the hand end.
- Y runs around the wrist. +Y faces the next pod along the chain A → D → B → C. For pod C, +Y faces pod B.

### Walls, floor and lid

- Walls 1.6 thick, which is 4 lines with a 0.4 mm nozzle.
- Floor 1.2 thick, except where a pod section below says otherwise.
- Lid plate 1.6 thick, with a lip 0.8 deep and 1.2 wide that fits inside the walls with 0.2 clearance per side. The lip only locates the lid, so it can be in pieces. Leave it out wherever a part comes within 1.5 of a wall at the lip's height.
- Vertical corners rounded R3 on the outside. Top edges R1.5.
- Bottom long edges, the ones that run along the arm: 2.5 × 2.5 mm 45° chamfer blended with R1. Bottom short edges R1. Chamfers print floor-down with no supports. Rounds on a bottom edge would need them.

### How each lid closes

Every lid closes the same way. A tab at one end hooks under the end wall, and two M2 screws hold the other end.

- Tab: 10 wide, 1.2 thick, sticks out 1.2 past the lid lip. It slides into a slot 10.6 wide × 1.5 tall × 1.4 deep in the inside face of the end wall, just under the lid. Thicken that end wall inward to 2.4 over the slot's width, in the top 2.5 only. Where a part is in the way, thicken it outward instead.
- To close a lid, tilt it, push the tab into the slot, lay the lid down and fit the two screws.
- Screw heads sit in counterbores Ø4.2 × 0.8 deep in the lid's top face, so nothing sticks out. The lid's top faces the outer fabric, so no screw head ever touches the skin.
- The pods use two screw systems:
  - Pods A and D: M2 × 8 machine screws pass through the lid, through a boss on the lid's underside, and through the circuit board's own mounting hole. They thread into an M2 nut held in a hex pocket in a floor standoff. The same two screws hold the board and the lid. These pods have no free corner for a full-height screw post.
  - Pods B and C: M2 × 6 self-tapping screws go into full-height posts, Ø5 outside with a Ø1.6 pilot hole at least 5 deep. Posts merge into the walls.
- A screw tip must stay at least 0.4 inside the floor's outer face.

### Fit allowances

Printed holes and pockets come out smaller than drawn. These allowances are already in the sizes below.

| Feature | Allowance |
|---|---|
| A part in a pocket, per side | 0.3 |
| The battery, per side | 0.5 |
| A lid lip inside the walls, per side | 0.2 |
| M2 pilot hole for a self-tapping screw | Ø1.6 |
| M2 clearance hole | Ø2.4 |
| M3 clearance hole | Ø3.2 |
| M2 nut pocket | 4.3 across flats, 1.7 deep |
| M3 nut pocket | 5.8 across flats, 1.6 deep |
| Peg into a board hole | Hole diameter − 0.3 |

### Holding parts

- No part may rattle. Every part is held by a pocket or ribs on its sides, and by a screw, a lid presser or foam from above.
- A lid presser is a post or rib on the lid's underside that stops 1 mm above a part, with 1 mm EVA foam glued to its end.
- Pressers touch only bare board, never a component.

### Openings and wire exits

- Size a USB-C opening 9.4 × 3.8 with R1.5 corners, centred on the socket. Around it on the outside, cut a recess 12.5 × 7.0 that leaves the wall 0.8 thick, so a cable's plastic body can reach the socket.
- A wire exit is a slot in a wall at the given position. After the final test, fill the slot with a flexible glue such as E6000 or neutral-cure silicone, not hot glue, which softens in a hot car. Leave about 10 mm of slack inside or just outside the pod, so a pull on the wire reaches the glue and not the solder joint.
- Wire: 26 AWG silicone for battery and 5 V lines, 28 AWG silicone for signals.

### Printing

- PETG, 0.2 mm layers, 4 walls, 5 top and bottom layers, 15–20% infill. Print a PLA test copy of each pod first.
- Print each base floor-down and each lid top-face-down. Neither needs supports.
- Print pod C in black PETG, so its walls block outside light from the heart-rate sensor. The other pods can be any colour.

## Band layout

| Pod | Where on the left forearm | Contents | Outside size, X × Y × Z |
|---|---|---|---|
| A | Back of the wrist | ESP32-S3 board | 72.8 × 31.8 × 9.5 |
| D | Between A and B, toward the pinky side | MT3608 boost, GY-521 | 63.9 × 21.3 × 9.3 |
| B | Pinky side | LiPo, TP4056, switch | 74.2 × 26.3 × 11.6 |
| C | Inside of the wrist, against the skin | MAX30102, 2 electrodes, coin motor, perfboard | 40.6 × 32.4 × 10.6 |

- The band sits on the forearm. Its hand-side edge is about 15 mm above the wrist crease, so the pods stay clear of the wrist bones and the hand can bend back freely.
- Every pod's long side runs along the arm. The fabric bends in the gaps between pods.
- The pods take about 112 mm around the arm, plus about 5 mm in each of the three gaps, so about 127 mm. That leaves room for the hook-and-loop opening on the thumb side on a forearm of 150 mm or more.
- Pod C is centred on the inside of the forearm. The other pods follow it around the pinky side in the order C, B, D, A, so pod A ends up a little toward the thumb from the centre of the back.
- The wires from A to C run in a channel about 8 mm wide along the elbow-side edge of the band. The short links between neighbours, A to D and D to B, cross directly through the seam between their pockets.
- Each pocket opens at its elbow end, the same end as the pod's ports. A hook-and-loop flap with a notch for the wires closes each opening, so the pod can't slide out.

Why the left wrist: lay the ESP32 board components-up with its USB end toward the elbow on a left forearm. Its header with 3V3, GND and G4 to G9 then faces the pinky side, which is where every wire leaves. On a right wrist that header faces the thumb, and 10 wires would have to cross under the board. A right-wrist band needs pod A turned with the USB end toward the hand.

### Wires between pods

| Link | Wires |
|---|---|
| B → D | Switched battery + (TP4056 OUT+ through the switch), GND |
| D → A | 5 V (MT3608 OUT+ to V5IN), GND, 3V3, SDA (G8), SCL (G9) for the GY-521 |
| A → C | 3V3, GND, SDA, SCL, motor (G4), EDA (the pin set by `REFLOW_EDA_PIN`) |

## Power

This section moved here from `docs/project-brief.md` on 22 December 2026.

The band does not connect the battery to the board directly. The board needs a steady 3.3 V, and the battery gives 4.2 V when full and about 3.3 V when nearly empty. The board's own regulator was made for USB, and a 3.7 V battery on its 5V pin (V5IN) leaves the chip too little voltage once the battery drains. The battery on the 3V3 pin gives the chip up to 4.2 V, which is above its 3.6 V limit.

```
USB cable ──► TP4056 ── B+/B− ──► 400 mAh LiPo
                 │
             OUT+/OUT−
                 │
           SS12D00 switch
                 │
          MT3608 (5.0 V) ──► board V5IN and GND
```

- The TP4056 charges the battery whether the switch is on or off.
- Set the MT3608 to 5.0 V with a multimeter before you connect the board. Out of the bag it can output much more and destroy the board.
- Most TP4056 modules come set to 1 A, which is too fast for a 400 mAh cell. Replace the module's R_PROG resistor (often marked R3) with 3 kΩ for about 400 mA, or 5 kΩ for about 250 mA.
- Neither module switches itself off at low current. Avoid IP5306 charge-and-boost modules. They turn off after about 30 seconds below about 50 mA, and the band draws less.
- Charge with the switch off. While the band runs, the TP4056 counts the band's current as charge current, never sees the battery as full, and holds the cell at 4.2 V. A supervised hour on the charger is fine. Overnight is not.
- Switch the battery off before you plug USB into the ESP32 board to flash it, so USB and the battery never power the board together.
- Until the pods go into the fabric band, the battery's plug can stand in for the switch.

## Pod A: ESP32-S3 board

Top view, lid off:

```
  −X elbow end                                             +X hand end
  ┌──────────────────────────────────────────────────────────────┐ +Y (wire exit wall)
  │ [S]  ═══ 3V3 · G4..G9 header ═══════════════════════  [P]    │
 ═╡USB│                                                          │
 ═╡USB│          ESP32-S3 board, components up            antenna│ ← no metal here
  │ [S]  ═══ V5IN header ═══════════════════════════════  [P]    │
  └──────────────────────────────────────────────────────────────┘ −Y
   S = screw through board into nut    P = peg    lid tab at +X end
```

- Inside cavity: 69.6 × 28.6. Floor top at Z 1.2. Lid underside at Z 7.9. Lid top at Z 9.5.
- Leave the lid lip out along the −X wall, where the USB sockets touch it.
- Board position: components up. Its USB end touches the −X inside wall with no gap, and its antenna end has 0.6 clearance to the +X wall. Board bottom at Z 2.4, board top at Z 4.0, tallest part up to Z 7.4.
- The 1.2 gap under the board leaves room for one wire. Only the V5IN wire crosses under the board, from the −Y header to the +Y side. All other wires solder to the +Y header.
- Standoffs: four, Ø5.5, under the board's four mounting holes, top at Z 2.4.
  - The two at the −X (USB) end each have an M2 nut pocket from Z 0.8 to Z 2.4, open at the top, and a Ø2.2 hole below it down to Z 0.6. Drop the nuts in before the board.
  - The two at the +X end each have a peg 1.2 tall that goes into the board's hole.
- Lid bosses: four, Ø5, from the lid underside down to the board top at Z 4.0, one over each board hole. The two at the −X end have Ø2.4 holes for the M2 × 8 screws. The two at the +X end are solid and press the board down. Check that no component sits within 2.5 of a hole centre on the board's top.
- Lid tab: at the +X end, above the antenna. Use plastic only at this end.
- Openings in the −X wall: one USB-C opening per socket. The socket centres are about 6 either side of the board's centre line and at about Z 5.6. Measure both. Either socket can then flash the board without opening the lid.
- Wire exit: a slot 8 long × 3.0 tall in the +Y wall, starting 10 from the −X inside wall, from Z 4.2 to Z 7.2. It carries 11 wires: 5 to pod D and 6 to pod C.
- The BOOT and RST buttons are reached by opening the lid.
- Keep metal at least 10 mm from the antenna: no screws, nuts or wires near the +X end.

## Pod D: boost module and motion sensor

```
  −X elbow end                                         +X hand end
  ┌─────────────────────────────────────────────────────────┐ +Y (toward B)
 ═╡VIN  MT3608 boost (≤ 37 × 17.5 × 6)  VOUT│  │pads GY-521 [S]│
  │                                         │  │           [S]│
  └──────────────────────────────╥──────────────────────────┘ −Y (toward A)
   lid tab at −X end             wire exit to A     S = screw through GY-521 into nut
```

- Inside cavity: 60.7 × 18.1. Floor top at Z 1.2. Lid underside at Z 7.7. Lid top at Z 9.3.
- Along X from the −X inside wall: 0.3 gap, MT3608 37.0, 0.3 gap, rib 1.0 thick and 3.0 tall, 1.5 wire gap, 0.3 gap, GY-521 20.0, 0.3 gap.
- MT3608: straight on the floor, with no tape under it, because a 6.0 tall module leaves only 0.5 under the lid. VIN pads toward −X, VOUT pads toward the GY-521. Side ribs hold it in Y. A lid presser rib holds it down on bare board. Keep the presser off the inductor and the trimmer.
- Trimmer access: a Ø3 hole in the lid over the trimmer, so the team can recheck 5.0 V without opening the pod. Measure its position.
- GY-521: its pad row faces −X, toward the MT3608, and its mounting-hole edge faces +X.
  - Two standoffs under its holes, top at Z 2.4, each with an M2 nut pocket from Z 0.8 to Z 2.4 and a Ø2.2 hole below it down to Z 0.4.
  - A support rib 1.2 wide with its top at Z 2.4 runs under the board, 4 from its pad edge, so all three sides rest firmly.
  - The GY-521 top sits at Z 5.9.
  - The two lid screws, M2 × 8, pass through lid bosses Ø5 about 1.8 long, through the GY-521's holes, into the nuts. The motion sensor is then screwed hard to the pod, as tremor measurement needs. A loose sensor measures its own rattle instead of the wrist.
- Lid tab: at the −X end.
- Wire exits:
  - +Y wall at the −X end: slot 4 × 2.4 for the 2 wires from pod B to VIN.
  - −Y wall between the MT3608 and the GY-521: slot 6 × 2.6 for the 5 wires to pod A.

## Pod B: battery, charger and switch

```
  −X elbow end                                                  +X hand end
  ┌──────────────────────────────────────────────────────────────────┐ +Y (toward C)
 ═╡USB  TP4056 (28 × 17.5)       │rib│ [P]   LiPo 802035 (35 × 20 × 8)   │
 ═╡SW │ switch │                 │   │ [P]   on 0.5 foam tape, foam above │
  └──────╥───────────────────────────────────────────────────────────┘ −Y (toward D)
   wire exit to D        P = lid screw post          lid tab at +X end
```

- Inside cavity: 71.0 × 23.1. Floor top at Z 1.2. Lid underside at Z 10.0. Lid top at Z 11.6. This is the tallest pod because the battery is 8 mm thick.
- Along X from the −X inside wall: TP4056 28.0 touching the wall, 0.3 gap, stop rib 1.2 thick and 3.0 tall, 4.5 bay for the screw posts and wires, battery pocket end wall 1.0 thick and 4.0 tall, then the battery pocket: 0.5 gap, battery 35.0, 0.5 gap.
- Leave the lid lip out along the −X wall, where the switch touches it. The ribs beside the battery stop at Z 8.8, under the lip.
- TP4056: on the floor with its USB-C socket in the −X wall's opening. Its front edge bears on the inside of the wall, and the stop rib behind it takes the push of a plug going in. A rib 0.8 wide on its −Y side separates it from the switch. A lid presser rib holds the back end of its board down, clear of the solder pads. The socket centre is at about Z 3.8. Measure it.
- Switch: SS12D00G4 beside the TP4056 on the −Y side, lever pointing out of the −X wall, sliding up and down (along Z).
  - Pocket against the −X wall: 3.9 in Y × 9.1 in Z × 3.8 deep. The body is 8.6 tall, more than the inside, so the lid has a 0.6 deep recess over the switch.
  - Lever slot in the −X wall: 2.0 wide × (travel + 1.9) tall, centred on the lever's middle position.
  - On the outside, a recess 6 × 8 × 1.4 deep around the slot. The lever tip stays about 0.4 under the pod's outer face, so a sleeve or a bump can't switch it. Move it with a fingernail or a pen tip.
  - The pins point +X into the pod. Solder the wires straight onto them.
- Lid screw posts: two, Ø5, full height, in the bay, centred 31.5 from the −X inside wall and merged into the ±Y walls and the stop rib. M2 × 6 self-tapping screws. The battery pocket's 1.0 end wall separates the posts from the battery, so a screw can never reach the cell. The battery wires pass over that wall, which is only 4.0 tall.
- Battery: in a pocket 36 × 21. Ribs fill the 1.05 left on each side between the pocket and the walls.
  - Stick it to the floor with 0.5 double-sided foam tape.
  - Glue 1 mm EVA foam to the lid's underside over the battery. The battery top is at Z 9.7 and the lid underside at Z 10.0, so the foam holds the cell lightly without squeezing it.
  - Leave the 0.3 gap as room for the cell to swell. No screws, sharp edges or ribs press on the cell.
- Charger LEDs: a Ø2 hole in the lid over each TP4056 LED, so the team can see charging through the pocket opening or a small window in the outer fabric. Measure the LED positions.
- Lid tab: at the +X end.
- Openings in the −X wall: the USB-C opening and the switch slot. Both sit at the pocket opening, which is how the patient charges the band and switches it off.
- Wire exit: −Y wall, a slot 5 × 2.4 starting 9 from the −X inside wall, from Z 4.0 to Z 6.4. It carries 2 wires to pod D.

## Pod C: heart rate, sweat and vibration

Top view, lid off:

```
  −X elbow end                                     +X hand end
  ┌───────────────────────────────────────────────────┐ +Y (toward B)
  ╞ wires   perfboard 24 × 14 (op-amp, transistor)  ( motor Ø10 )  [P]
  │                                                    [P]
  │ (E)        ┌── MAX30102 18 × 13 ──┐           (E)  │
  │            │    [window 6.2×4.0]  │                │
  └───────────────────────────────────────────────────┘ −Y (thumb side)
   E = electrode screw   P = lid screw post   lid tab at −X end
```

Coordinates in this section are from the pod's centre in X and Y.

- Inside cavity: 37.4 × 29.2, so X from −18.7 to +18.7 and Y from −14.6 to +14.6. Floor top at Z 1.2. Lid underside at Z 9.0. Lid top at Z 10.6.
- Underside: flat, with the standard chamfers. The window and the electrodes sit on one line on the flat part, so they press on the skin together.
- The sensor row is on the −Y side, toward the thumb, which puts the sensor closer to the radial artery. The electronics row is on the +Y side, toward the wires.

### MAX30102 and window

- The board sits sensor-side down, 18 along X and 13 along Y, centred at X 0, Y −7.8.
- Window: 6.2 × 4.0 straight through the floor, centred on the sensor chip. The chip may not be centred on its board. Measure where it is.
- The board's bottom rests on a seat ring 0.6 tall, top at Z 1.8, 1.5 wide around the window. Four corner ribs form a pocket 18.4 × 13.4 that stops it moving. If the board has other parts on its sensor side, cut keep-out pockets for them in the seat.
- With the board on the seat, the chip's face is at Z 0.25, 0.25 behind the skin-side face. That is close enough to touch the skin when the band is snug, and it keeps the chip off the table when the band lies flat.
- A lid presser post, Ø4 with 1 mm foam, holds the board down on its centre. Keep it off its parts.
- The window is open, with no clear plastic over it. Plastic would reflect LED light straight back into the light sensor. Coat the board, but not the chip's face, with clear nail polish or conformal coating against sweat.
- The pod is black PETG, so the walls of the window block outside light.

### Electrodes

- Two M3 × 6 ISO 7380 stainless button-head screws at X −14.5 and X +14.5, both at Y −7.8, so 29 apart with the window between them.
- From the outside: a counterbore Ø6.1 × 1.2 for each head, and a Ø3.2 hole through. Each head sticks out 0.45, which keeps it pressed on the skin.
- Inside: a boss Ø9 with its top at Z 3.0 gives 1.8 of material under each head. The bosses merge into the ±X end walls.
- On top of each boss, a hex collar from Z 3.8 to Z 5.4 holds an M3 nut, 5.8 across flats, 1.2 wall. A slot 1.6 wide in the collar faces +Y for the ring terminal's tongue.
- Stack on each screw, bottom to top: boss, M3 ring terminal crimped or soldered to the wire, M3 nut in the collar. Tighten with a hex key from outside. The screw tip ends at Z 7.2, under the lid.
- Put a drop of neutral-cure silicone in each hole before the screw, so sweat can't creep along the thread into the pod.
- The mesh cut-out around pod C keeps its fabric edge at least 5 from each electrode centre. The pod's end is 5.8 from each centre, so the fabric edge can sit at the pod's edge.

### Motor and perfboard

- Motor: in a recess Ø10.6 × 0.6 in the floor top, centred at X +11.5, Y +7.3. The floor under it is 0.6, which lets the buzz reach the skin. Stick it down with its own adhesive pad or a thin layer of epoxy.
- Perfboard: 24 × 14, from X −18.4 to +5.6 and Y +0.3 to +14.3, on four corner ledges 1.2 tall. Its bottom is at Z 2.4 and the op-amp top at Z 8.6, leaving 0.4 under the lid. Ribs at two corners stop it moving. A lid presser rib holds one edge down, away from the chip.
- Lid screw posts: two, Ø5, full height, merged into the +X wall, centred at about X +17.0, Y −0.5 and X +17.0, Y +13.0. M2 × 6 self-tapping screws. Check that each post clears the electrode boss and the motor.
- Lid tab: at the −X end.
- Wire exit: in the −X wall at the +Y corner, a slot 6 × 2.6 from Z 3.0 to Z 5.6, next to the perfboard. It carries the 6 wires from pod A.

## Screws and small parts for 2 bands

| Part | Count | Used in |
|---|---|---|
| M2 × 8 machine screw, pan or button head | 8 | Pods A and D |
| M2 nut | 8 | Pods A and D |
| M2 × 6 self-tapping screw | 8 | Pods B and C |
| M3 × 6 ISO 7380 button-head screw, A2 stainless | 4 | Pod C electrodes |
| M3 nut, stainless | 4 | Pod C electrodes |
| M3 ring terminal for 26–28 AWG wire | 4 | Pod C electrodes |
| 0.5 mm double-sided foam tape | 1 roll | Pods B and D |
| 1 mm EVA foam sheet | 1 sheet | Lid pressers, battery |
| Flexible glue, E6000 or neutral-cure silicone | 1 tube | Wire exits, electrode holes |
| Black PETG filament | 1 roll | Pod C, and the others if wanted |

Buy a few spares of each screw. The printed holes wear after many openings.

## Build order

1. Measure every part marked "measure" and update this file.
2. Model and print pod A in PLA. Fit the real board and the lid, then plug a USB-C cable into both sockets through the wall.
3. Model and print pods D, B and C in PLA. Fit their parts. Check that nothing rattles when you shake each pod.
4. Tape the four PLA pods to a sleeve on several forearms: the team's, and if possible an older adult's. Check that pod C stays flat on the inside of the forearm and that no edge digs in when the wrist bends.
5. Change the sizes if needed, then print all four pods in PETG.
6. Weigh the full band. The target is under 70 g.
7. Take the PETG pods, this file and a sketch of the layout to the tailor.

## Measurements still needed

- ESP32 board: the diameter and centre position of each of the 4 mounting holes. The antenna tab's width and how far it sticks out. The centre of each USB-C socket.
- TP4056: board size, socket centre height, LED positions.
- MT3608: the exact module the team buys, its height, and its trimmer position.
- SS12D00: the lever's travel and length.
- GY-521: the 2 mounting holes, diameter and spacing.
- MAX30102: the sensor chip's position on its board, and any other parts on that side.
- The op-amp's part number, from its marking.
