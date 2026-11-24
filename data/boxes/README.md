# Package barcode fixtures

U09 decodes these images with ZXing and compares each GTIN with `shared/drugs.json`. Sources are public package photos or manufacturer artwork. These public placeholders let U09 test static labels while the team's demo packages are unavailable. U11's phone scan and U39's physical box-reading evidence are separate checks.

| File | Package | Barcode and GTIN-14 | Source |
| --- | --- | --- | --- |
| [lantus-solostar.jpg](lantus-solostar.jpg) | Lantus SoloStar, insulin glargine 100 units/mL, 5 prefilled pens of 3 mL | GS1 DataMatrix `09007156000428` | [Shop Apotheke, EURIM packaging photo and listed EAN](https://www.shop-apotheke.com/arzneimittel/11112417/lantus-100-e-ml-solostar.htm) |
| [apo-gliclazide-mr.jpg](apo-gliclazide-mr.jpg) | Apo-Gliclazide MR, gliclazide 30 mg modified-release, 30 tablets | UPC-A `00771313237604` | [Malaysia NPRA, Apotex outer-carton artwork](https://quest3plus.bpfk.gov.my/front-end/attachment/681/pharma/228336/V_81466_20230619_163506_D2.pdf) |
| [chartwell-metformin.jpg](chartwell-metformin.jpg) | Chartwell Rx metformin hydrochloride 500 mg, 90 tablets | UPC-A `00362135680909` | [DailyMed, NDC 62135-680-90 label](https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=4d3dbf6f-1c8a-4daa-8343-8cd8f64a65cd&type=display) |
| [micro-labs-bisoprolol.jpg](micro-labs-bisoprolol.jpg) | Micro Labs bisoprolol fumarate 5 mg, 30 film-coated tablets | UPC-A `00342571470302` | [DailyMed, NDC 42571-470-30 label](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=c3ee566c-74c4-45f4-a947-526a7313e326) |
| [sciegen-carbidopa-levodopa.jpg](sciegen-carbidopa-levodopa.jpg) | ScieGen carbidopa 25 mg and levodopa 250 mg, 30 tablets | UPC-A `00350228459303` | [DailyMed, NDC 50228-459-30 label, page 20](https://dailymed.nlm.nih.gov/dailymed/getFile.cfm?setid=a32afa84-7bc0-4bd3-bc50-55d738f3d7ce&type=pdf) |

The Lantus photo is the original package photo. The fixture uses its German GS1 DataMatrix. The same package also shows a separate Austrian linear code. A phone that reads both product codes returns a GTIN conflict. Frame the German DataMatrix alone for a single-code scan. The Apotex carton is rendered from the PDF, cropped to the outer carton faces with the product barcode, and rotated. Chartwell and Micro Labs labels are rotated to put the UPC-A bars upright. The ScieGen image is the 30-tablet label extracted from the PDF. Each barcode comes from its source image.

The ScieGen package maps to carbidopa and levodopa. The levodopa-only demo entry still needs a package image and GTIN.

The web build copies the same fixtures to the product photo directory.

Keep new fixtures as JPEG files and record the exact package and source with each GTIN. Do not add patient photos, prescriptions, or pharmacy stickers.
