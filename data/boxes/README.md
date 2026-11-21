# Box photos

This folder holds the photos of the real demo boxes, and later the 30 evidence boxes. U09's check decodes the barcode in each photo and compares it with `shared/drugs.json`.

- Photograph the front of each box on a plain background, with its barcode or QR code in the frame.
- Save each photo as a JPEG (`.jpg` or `.jpeg`). The check reads no other format.
- In `shared/drugs.json`, set the box's `photo` to `{ "value": "<file name>", "source": "<who photographed which box, and when>" }`, and its `gtin` to the GTIN printed under the barcode, with the same kind of source.
- No photo of a patient, a prescription, or a pharmacy label goes here. Only the box itself.
