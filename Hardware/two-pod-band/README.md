# Print the two-pod band

These are the five printed parts of the [two-pod band](../../docs/band-two-pod.md). Print one of each. The parts already lie the right way up, so don't rotate or scale them.

![The five printed parts: watch pod base and lid in a light colour, sensor pod base and lid and the three logo pieces in black](../../docs/images/band-printed-parts.png)

## Check two sizes before you print

1. Measure the battery with its taped end. It must be at most 40 x 21 x 8.5 mm to fit the watch pod base.
2. Measure from the middle of the glass chip on the heart-rate board to each end of the board. If the two long distances or the two short distances differ by more than 1 mm, set **Sensor chip off the board's middle** in the 3D model and export the sensor pod base again.

## Print the parts

Use a 0.4 mm nozzle, 0.2 mm layers, 3 walls and no supports for every part.

| STL file | Filament | Infill |
|---|---|---|
| `Light 1 - Watch pod base.stl` | White or light PETG | 15% |
| `Light 2 - Watch pod lid.stl` | White or light PETG | 100% |
| `Black 1 - Sensor pod base.stl` | Black PETG | 15% |
| `Black 2 - Sensor pod lid.stl` | Black PETG | 15% |
| `Black 3 - Logo pieces.stl` | Black PETG | 100% |

If you use Bambu Studio, open the two `.3mf` files instead. They hold the same parts with these settings, one file per colour, for a Bambu Lab P1S.

- Print the sensor pod in black. Room light through a light pod disturbs the heart-rate reading.
- Use PETG, not PLA. PLA softens at about 55 to 60 °C, which a parked car in Doha passes.
- Keep the lid at 100% infill. The strength check assumes it.

## Check the fit before you solder

1. Drop every part into its place, with no glue.
2. Close both lids by hand. They should sit flat.
3. If a part is tight, raise **Room for printing error** in that base from 0.3 to 0.4 mm in the 3D model, export the base and print it again.

The [3D model](https://claude.ai/artifact/ULNHbybzYp3pNXTPvxsmPx) has the build steps that come next. Glue in the logo pieces before you close the watch pod.
