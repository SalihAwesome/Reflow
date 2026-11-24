# Verified facts

This file holds every fact that someone confirmed from a real source in a session: an endpoint, a library export, a clinical value, a timetable, a GTIN, a phone number, or a citation. `AGENTS.md` says that a unit may use a fact only from here, from a call made in the same session, or from the brief with the CLINICAL DRAFT tag. Where a fact here differs from the brief, this file wins.

## How to add a fact

Add one row per fact. Give the exact value, the source you opened, the date, and the unit. For a clinical value, give the page or section of the source. For a library, give the installed version.

| Fact | Value | Source | Date | Unit |
|---|---|---|---|---|
| Qatar medical emergency number | `999` requests an ambulance. | [Qatar Ministry of Public Health, Healthcare Services in Qatar](https://sportandhealth.moph.gov.qa/EN/faninfo/Pages/HealthcareServicesInQatar.aspx), “In The Event Of A Medical Emergency” | 2026-11-24 | U22 |
| Ramadan meter-check points | Morning, midday, mid-afternoon, and before iftar are the four fasting-day checkpoints in the seven-point guide. The guide says the number of checks varies by case. | [IDF-DAR Practical Guidelines 2021](https://idf.org/media/uploads/2024/07/IDF_DaR_Practical_Guidelines_Ramadan.pdf), Fig. 4, “A seven point blood glucose monitoring guide” | 2026-11-24 | U22 |
| IDF-DAR break-fast threshold comparison | The 2026 risk calculator updates risk scoring. The practical guideline cites below 70 mg/dL (3.9 mmol/L) and above 300 mg/dL, with 16.6 mmol/L in the general education flowchart and 16.7 mmol/L in the type 1 section. U22 retains the brief's clinical-draft values pending pharmacist review. | [2026 risk calculator](https://idf.org/about-diabetes/resources/idf-dar-risk-calculator-update-2026/) and [2021 Practical Guidelines](https://idf.org/media/uploads/2024/07/IDF_DaR_Practical_Guidelines_Ramadan.pdf), Fig. 1 p. 122 and §1.9 p. 191 | 2026-11-24 | U22 |
| Supabase hosted encryption at rest | Supabase encrypts customer data in hosted projects at rest by default with AES-256. | [Supabase Security, Data Encryption](https://supabase.com/security#data-encryption) and [Supabase project encryption documentation](https://supabase.com/docs/guides/database/extensions/pgsodium) | 2026-11-21 | U03 |
| IDF-DAR risk calculator version in use | The 2026 update. It replaces the 2021 version that the first draft of the brief cited. Never use the 2021 points. | Afandi B, Suliman M, Shaikh S, Beshyah SA, Hasannien M. "The 2026 Update of the IDF-DAR Risk Calculator for Fasting in People with Diabetes." J Diabetes Endocr Pract, published online 21 Nov 2025. DOI 10.1055/s-0045-1813010. CC BY 4.0. Copy in `docs/sources/idf-dar-risk-calculator-2026.pdf`. | 2026-11-20 | U12 |
| IDF-DAR 2026 risk categories | Low: score 0 to 3. Moderate: score 3.5 to 6. High: score above 6. | Same paper, Fig. 2, page 6, and the abstract, page 1 | 2026-11-20 | U12 |
| IDF-DAR 2026 point table | See "IDF-DAR 2026 point table" below. | Same paper, Fig. 1, page 5 | 2026-11-20 | U12 |
| IDF-DAR 2026 guidance per risk level | See "IDF-DAR 2026 guidance per risk level" below. | Same paper, Fig. 3, page 7 | 2026-11-20 | U19, U22 |
| Voltaat, an electronics shop in Qatar | Duhail, near Landmark Mall. Phone +974 5034 8228. Open Saturday to Thursday, 10am to 7pm. Stock of the band and tag parts not checked. | Homepage, https://www.voltaat.com/ | 2026-11-20 | Shopping list |
| SMARTQAT, an electronics shop in Qatar | Gulf Market, Gharrafa, 1st floor, office 112. Phone +974 5994 8356. Open Sunday to Thursday 7am to 3pm, Saturday 8am to 3pm, closed Friday. Stock of the band and tag parts not checked. | Homepage, https://smartqat.com/ | 2026-11-20 | Shopping list |
| UI packages on npm | Latest versions on 2026-11-21: `tailwindcss` 4.3.5, `@tailwindcss/postcss` 4.3.5, `shadcn` 4.23.0, `lucide-react` 1.77.0, `motion` 14.14.0, `sonner` 2.0.8, `recharts` 3.11.0, `@number-flow/react` 0.6.2, `clsx` 2.1.1, `tailwind-merge` 3.7.1, `class-variance-authority` 0.7.1. Only the names and versions are checked. Read the installed exports before use. | `npm view <package> version` | 2026-11-21 | U05 |
| PlatformIO ESP32 platform | Pin `platformio/espressif32@8.0.0`. The release lists Arduino ESP32 core 3.3.12. | [PlatformIO Espressif 32 v8.0.0](https://github.com/platformio/platform-espressif32/releases/tag/v8.0.0) | 2026-11-21 | U01 |
| PlatformIO board for the band | `seeed_xiao_esp32s3` for the Seeed Studio XIAO ESP32S3. | [Board manifest in the pinned platform](https://github.com/platformio/platform-espressif32/blob/v8.0.0/boards/seeed_xiao_esp32s3.json) | 2026-11-21 | U01 |
| PlatformIO board profile for the tag and rig | Use `esp32-c3-devkitm-1` as the build profile for both ESP32-C3 SuperMini targets, per Yahia's board choice. This platform version has no dedicated SuperMini board manifest. The profile specifies ESP32-C3 and 4 MB flash. Operation on the physical SuperMini remains to be checked. | [Board manifest in the pinned platform](https://github.com/platformio/platform-espressif32/blob/v8.0.0/boards/esp32-c3-devkitm-1.json); checked the v8.0.0 repository tree with the GitHub API | 2026-11-21 | U01 |
| WHO ATC code of insulin glargine | `A10AE04`, insulin glargine. Group A10AE, "Insulins and analogues for injection, long-acting", under A10A "Insulins and analogues". The group heading is the source for the drug database's `injection: true`. | [WHO ATC/DDD index, A10AE](https://atcddd.fhi.no/atc_ddd_index/?code=A10AE), page last updated 2026-01-20 | 2026-11-21 | U08 |
| WHO ATC code of metformin | `A10BA02`, metformin. Group A10BA, "Biguanides". | [WHO ATC/DDD index, A10BA](https://atcddd.fhi.no/atc_ddd_index/?code=A10BA), page last updated 2026-01-20 | 2026-11-21 | U08 |
| WHO ATC code of gliclazide | `A10BB09`, gliclazide. Group A10BB, "Sulfonylureas". The index has one code for gliclazide, and no separate code for the MR form. | [WHO ATC/DDD index, A10BB](https://atcddd.fhi.no/atc_ddd_index/?code=A10BB), page last updated 2026-01-20 | 2026-11-21 | U08 |
| WHO ATC code of bisoprolol | `C07AB07`, bisoprolol. Group C07AB, "Beta blocking agents, selective". | [WHO ATC/DDD index, C07AB](https://atcddd.fhi.no/atc_ddd_index/?code=C07AB), page last updated 2026-01-20 | 2026-11-21 | U08 |
| WHO ATC codes of levodopa | `N04BA01` levodopa. `N04BA02` levodopa and decarboxylase inhibitor. `N04BA03` levodopa, decarboxylase inhibitor and COMT inhibitor. Group N04BA, "Dopa and dopa derivatives". The drug database uses `N04BA01` because the brief names levodopa alone. The demo box decides which code applies. | [WHO ATC/DDD index, N04BA](https://atcddd.fhi.no/atc_ddd_index/?code=N04BA), page last updated 2026-01-20 | 2026-11-21 | U08 |
| WHO ATC code of glibenclamide | `A10BB01`, glibenclamide. Group A10BB, "Sulfonylureas". The sulfonylurea rule flags it as higher risk, as the brief says. | [WHO ATC/DDD index, A10BB](https://atcddd.fhi.no/atc_ddd_index/?code=A10BB), page last updated 2026-01-20 | 2026-11-21 | U13 |
| WHO ATC group A10AE members | A10AE "Insulins and analogues for injection, long-acting": `A10AE01` insulin (human), `A10AE02` insulin (beef), `A10AE03` insulin (pork), `A10AE04` insulin glargine, `A10AE05` insulin detemir, `A10AE06` insulin degludec, `A10AE07` insulin icodec, `A10AE30` combinations, `A10AE54` insulin glargine and lixisenatide, `A10AE56` insulin degludec and liraglutide, `A10AE57` insulin icodec and semaglutide. The basal insulin rule claims `A10AE01` to `A10AE06` only. | [WHO ATC/DDD index, A10AE](https://atcddd.fhi.no/atc_ddd_index/?code=A10AE), opened 2026-11-21 | 2026-11-21 | U13 |
| WHO ATC group A10BA members | A10BA "Biguanides": `A10BA01` phenformin, `A10BA02` metformin, `A10BA03` buformin. The metformin rule claims `A10BA02` only. | [WHO ATC/DDD index, A10BA](https://atcddd.fhi.no/atc_ddd_index/?code=A10BA), opened 2026-11-21 | 2026-11-21 | U13 |
| WHO ATC group N04BA members | N04BA "Dopa and dopa derivatives" also holds `N04BA04` melevodopa, `N04BA05` melevodopa and decarboxylase inhibitor, `N04BA06` etilevodopa and decarboxylase inhibitor, and `N04BA07` foslevodopa and decarboxylase inhibitor. The levodopa rule claims `N04BA01` to `N04BA03` only, the three levodopa codes. | [WHO ATC/DDD index, N04BA](https://atcddd.fhi.no/atc_ddd_index/?code=N04BA), opened 2026-11-21 | 2026-11-21 | U13 |
| WHO ATC group C07AB members | C07AB "Beta blocking agents, selective": `C07AB01` practolol, `C07AB02` metoprolol, `C07AB03` atenolol, `C07AB04` acebutolol, `C07AB05` betaxolol, `C07AB06` bevantolol, `C07AB07` bisoprolol, `C07AB08` celiprolol, `C07AB09` esmolol (DDD for route P only), `C07AB10` epanolol, `C07AB11` s-atenolol, `C07AB12` nebivolol, `C07AB13` talinolol, `C07AB14` landiolol (no DDD). The beta-blocker rule leaves out `C07AB09` and `C07AB14`. | [WHO ATC/DDD index, C07AB](https://atcddd.fhi.no/atc_ddd_index/?code=C07AB), opened 2026-11-21 | 2026-11-21 | U13 |
| PlatformIO host target | Pin `platformio/native@1.2.1`; it uses the host GCC toolchain without a board ID. | [Native v1.2.1](https://github.com/platformio/platform-native/releases/tag/v1.2.1) and [native toolchain guide](https://docs.platformio.org/en/latest/platforms/native.html) | 2026-11-21 | U01 |
| GS1 Application Identifier lengths | Every AI's data length, and whether it has a predefined length that needs no FNC1 separator, as `shared/gs1-ai.json` holds them. `web/scripts/gs1-ai-table.mjs` builds that file from the dictionary, and a test fails if the two differ. The dictionary marks a predefined-length AI with the flag `*`. 541 AIs, and no AI is a prefix of another. | GS1 Barcode Syntax Dictionary, maintained by GS1 AISBL, Apache-2.0, [commit c63d8a1](https://github.com/gs1/gs1-syntax-dictionary/blob/c63d8a12210dd0cfaceac4aae45ccf57b48eb15b/gs1-syntax-dictionary.txt). Copy in `docs/sources/gs1-syntax-dictionary.txt`. gs1.org and ref.gs1.org were not reachable from the session, so the GitHub copy is the source. | 2026-11-21 | U09 |
| GS1 AI (01) and AI (17) | `01 *? N14,csum,gcppos2 # GTIN`: 14 digits with a check digit, predefined length. `17 *? N6,yymmd0 # USE BY or EXPIRY`: 6 digits, predefined length. | Same dictionary, lines for AI 01 and AI 17 | 2026-11-21 | U09 |
| GS1 check digit | Weigh the digits before the check digit 3, 1, 3, ... counting from the right. The check digit makes the weighted sum a multiple of 10. GS1's test values: `02345673`, `416000336108`, `1234567890128`, `12345678901231` pass. `12345673`, `416000336109`, `1234567890129`, `12345678901232` fail. | [lint_csum.c](https://github.com/gs1/gs1-syntax-dictionary/blob/c63d8a12210dd0cfaceac4aae45ccf57b48eb15b/src/lint_csum.c), function `gs1_lint_csum` and its unit tests | 2026-11-21 | U09 |
| GS1 scan data | A scanner sends FNC1 between element strings as ASCII GS, character 29, and does not strip a trailing one. Symbology identifiers for GS1 data: `]d2` DataMatrix, `]Q3` QR Code, `]C1` GS1-128, `]J1` DotCode, `]e0` composite. `]d1`, `]Q1`, `]J0` mean plain data. `]E0` precedes the 13 digits of an EAN-13 or UPC-A, and `]E4` the 8 digits of an EAN-8. | [scandata.c](https://github.com/gs1/gs1-syntax-engine/blob/58c1dc85d9ff4eb9368293bcf5264a9fe70bfc72/src/c-lib/scandata.c), comments in `gs1_generateScanData` and its unit tests | 2026-11-21 | U09 |
| GTIN-8, GTIN-12, and GTIN-13 as GTIN-14 | Add leading zeros up to 14 digits. GS1's examples: `2112345678900` becomes `02112345678900`, `416000336108` becomes `00416000336108`, `02345673` becomes `00000002345673`. | [scandata.c](https://github.com/gs1/gs1-syntax-engine/blob/58c1dc85d9ff4eb9368293bcf5264a9fe70bfc72/src/c-lib/scandata.c) (EAN and UPC handling) and [dl.c](https://github.com/gs1/gs1-syntax-engine/blob/58c1dc85d9ff4eb9368293bcf5264a9fe70bfc72/src/c-lib/dl.c) ("Legacy handling of AI (01) to pad up to a GTIN-14") | 2026-11-21 | U09 |
| GS1 Digital Link GTIN | A Digital Link URI on any domain carries the GTIN as the path segment after `01`, such as `https://id.gs1.org/01/09520123456788/10/ABC1/21/12345?17=180426`. By default the GTIN there must be 14 digits: a zero-suppressed GTIN is the error `AI_VALUE_IS_TOO_SHORT`. | [dl.c](https://github.com/gs1/gs1-syntax-engine/blob/58c1dc85d9ff4eb9368293bcf5264a9fe70bfc72/src/c-lib/dl.c), `CANONICAL_DL_STEM` and the `test_parseDLuri` cases | 2026-11-21 | U09 |
| GS1 example codes used in U09's tests | GTINs `09520123456788` and `12312312312333`, and the element strings `^01095201234567881718042610ABC1^2112345` and `^011231231231233310ABC123^99TESTING`. These are GS1's own test data, not real medicines. | [dl.c](https://github.com/gs1/gs1-syntax-engine/blob/58c1dc85d9ff4eb9368293bcf5264a9fe70bfc72/src/c-lib/dl.c) and [scandata.c](https://github.com/gs1/gs1-syntax-engine/blob/58c1dc85d9ff4eb9368293bcf5264a9fe70bfc72/src/c-lib/scandata.c) unit tests | 2026-11-21 | U09 |
| Barcode Detection API | `BarcodeDetector` has `static getSupportedFormats()`, which resolves to a list of format names, and `detect(ImageBitmapSource)`, which resolves to a list of `DetectedBarcode` with `rawValue`, `format`, `boundingBox`, and `cornerPoints`. The constructor takes `{ formats }` and throws a `TypeError` for an empty list. Format names: `aztec`, `code_128`, `code_39`, `code_93`, `codabar`, `data_matrix`, `ean_13`, `ean_8`, `itf`, `pdf417`, `qr_code`, `unknown`, `upc_a`, `upc_e`. The supported list is platform dependent. TypeScript 6.0.3's `lib.dom.d.ts` does not declare `BarcodeDetector`. | WICG Shape Detection API, [index.bs, commit d955390](https://github.com/WICG/shape-detection-api/blob/d9553904e190581e319caaded98673726781d0c9/index.bs). MDN was not reachable from the session. | 2026-11-21 | U09 |
| `BarcodeDetector` in headless Chromium on Linux | Not defined. Playwright's Chromium, HeadlessChrome/157.0.8103.78 on X11 Linux, has no `BarcodeDetector`, so `@zxing/library` reads every code there. | `'BarcodeDetector' in globalThis` run in that browser in this session | 2026-11-21 | U09 |
| `BarcodeDetector.getSupportedFormats()` for the demo-phone check | `aztec`, `code_128`, `code_39`, `code_93`, `codabar`, `data_matrix`, `ean_13`, `ean_8`, `itf`, `pdf417`, `qr_code`, `upc_a`, `upc_e`. | Salih supplied a [Chrome console screenshot](sources/u09-barcode-detector-formats.png) of the call for the demo-phone check. The screenshot does not show the phone model or Chrome version. | 2026-11-23 | U09 |
| `@zxing/library` 0.23.0 | Installed exports used: `DataMatrixReader`, `QRCodeReader`, and `MultiFormatOneDReader` (each with `decode(bitmap, hints)`), `BinaryBitmap`, `HybridBinarizer`, `RGBLuminanceSource` (takes an `Int32Array` of RGB pixels, and supports `crop`), `DecodeHintType` (`POSSIBLE_FORMATS`, `TRY_HARDER`, `ASSUME_GS1`), `BarcodeFormat`, `NotFoundException`, `ChecksumException`, `FormatException`, and in tests `DataMatrixWriter`, `QRCodeWriter`, `EncodeHintType.GS1_FORMAT`. Its GS1 DataMatrix decode drops the leading FNC1 and turns each later FNC1 into ASCII 29. Its DataMatrix detector, `WhiteRectangleDetector`, starts from the middle of the image. `MultiFormatReader` calls `console.warn` for each reader that finds nothing, because its `instanceof ReaderException` check misses `NotFoundException`. Licence Apache-2.0. | `web/node_modules/@zxing/library/esm/index.d.ts`, `core/datamatrix/decoder/DecodedBitStreamParser.js`, `core/common/detector/WhiteRectangleDetector.js`, `core/MultiFormatReader.js`, and decodes run in this session | 2026-11-21 | U09 |
| `jpeg-js` 0.4.4 | `decode(buffer, { useTArray: true, formatAsRGBA: true })` returns `{ width, height, data }` with RGBA bytes. Licence BSD-3-Clause. Used only in tests, to read the box photos in Node. | `web/node_modules/jpeg-js/index.d.ts` | 2026-11-21 | U09 |
| Claude API image limits | Per image: 10 MB base64-encoded on the Claude API. Formats: `image/jpeg`, `image/png`, `image/gif`, `image/webp`. Largest image: 8000x8000 px. U10 caps the whole upload body at 7,500,000 bytes, which encode to at most 10,000,000 base64 bytes. | [Claude docs, Vision, "Image limits and costs"](https://platform.claude.com/docs/en/build-with-claude/vision) | 2026-11-21 | U10 |
| Box-reading model id | `claude-sonnet-5-5` (D14) is a current model id that accepts images. | Same Vision page, `supportedModels` list; the `claude-api` skill's model table, cached 2026-11-03 | 2026-11-21 | U10 |
| `@anthropic-ai/sdk` exports used | Installed version 1.12.0. Default export `Anthropic`, constructor options `apiKey`, `timeout` (ms), `maxRetries`. `client.messages.create(params)` with `output_config: { effort, format: { type: 'json_schema', schema } }`. `zodOutputFormat(schema)` from `@anthropic-ai/sdk/helpers/zod` returns `{ type, schema, parse }`; U10 sends only `type` and `schema`, and parses the reply with its own zod schema. `StopReason` is `end_turn`, `max_tokens`, `stop_sequence`, `tool_use`, `pause_turn`, `refusal`, or `model_context_window_exceeded`. | `web/node_modules/@anthropic-ai/sdk/client.d.ts`, `helpers/zod.d.ts`, `helpers/zod.js`, `resources/messages/messages.d.ts` | 2026-11-21 | U10 |
| `server-only` behavior | Installed version 0.0.1. Its `exports` map resolves to an empty module under the `react-server` condition and to a module that throws on import everywhere else, so a client import fails the build. Tests mock it with `vi.mock('server-only')`. | `web/node_modules/server-only/package.json` and `index.js` | 2026-11-21 | U10 |
| Next.js route `maxDuration` | `export const maxDuration = <seconds>` in `route.ts` sets the longest run of a route handler. Next reads it from the build output. | `web/node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/02-route-segment-config/maxDuration.md`, Next 16.4.6 | 2026-11-21 | U10 |
| Prayer-time library | `adhan` 4.4.6, MIT. Exports `CalculationMethod`, `CalculationParameters`, `Coordinates`, `HighLatitudeRule`, `Madhab`, `PolarCircleResolution`, `Prayer`, `PrayerTimes`, `Qibla`, `Rounding`, `Shafaq`, `SunnahTimes`. `CalculationMethod.Qatar()` is `new CalculationParameters('Qatar', 18, 0, 90)`: fajr at 18 degrees, isha 90 minutes after maghrib, no method adjustments. Times round to the nearest minute by default. `PrayerTimes` reads the calendar day from the `Date`'s local fields. | `npm view adhan version`, and the installed `node_modules/adhan/package.json`, `lib/esm/CalculationMethod.js`, `lib/esm/PrayerTimes.js`, `lib/esm/CalculationParameters.js` | 2026-11-21 | U07 |
| Doha coordinates | 25°17'N, 51°32'E (`+2517+05132`). | tzdata 2026e, `zone.tab` and `zone1970.tab`, row `Asia/Qatar` | 2026-11-21 | U07 |
| MPU-6050 sample rates | Accelerometer sample rate 1 kHz. Gyroscope sample rate 8 kHz with DLPFCFG=0, and 1 kHz with DLPFCFG=1 to 6. Accelerometer output data rate 4 to 1,000 Hz. The divider formula is in the register map, which this check did not open. | InvenSense MPU-6000/MPU-6050 Product Specification, PS-MPU-6000A-00, revision 3.2, released 2011-11-16, sections 6.2 and 6.6. [Copy at UPenn](https://alliance.seas.upenn.edu/~medesign/wiki/uploads/Guides/MPU6050_datasheet.pdf). Later revisions not checked. | 2026-11-23 | U31, U33 |
| MPU-6050 sample-rate divider | The sensor register and FIFO sample rate is the gyroscope output rate divided by `1 + SMPLRT_DIV`. With `DLPF_CFG` set to 1–6, the gyroscope output rate is 1,000 Hz, so register 25 (`0x19`) takes `SMPLRT_DIV = 19` for 50 Hz. | [InvenSense MPU-6000/MPU-6050 Register Map and Descriptions](https://invensense.tdk.com/wp-content/uploads/2015/02/MPU-6000-Register-Map.pdf), RM-MPU-6000A-00, revision 4.2, sections 4.2–4.3 | 2026-11-24 | U31, U33 |
| MPU-6050 FIFO | 1024 bytes. | Same specification, sections 3.1 and 5.3 | 2026-11-23 | U33 |
| MPU-6050 accelerometer noise | Power spectral density 400 µg/√Hz at 10 Hz, with AFS_SEL=0 and ODR 1 kHz. | Same specification, section 6.2 | 2026-11-23 | U32, U37 |
| MPU-6050 interrupts and taps | Section 8 describes three motion interrupts: free fall, motion, and zero motion. It describes no tap interrupt. Tap detection appears in the feature list, and section 5.4 places it in the DMP's programmable interrupt. | Same specification, sections 5.2, 5.4, and 8 | 2026-11-23 | U32 |
| MPU-6050 operating current | Accelerometer 500 µA. Gyroscope 3.6 mA. 3.9 mA with all 6 axes and the DMP on. | Same specification, sections 5.1 to 5.3 | 2026-11-23 | U34 |
| Asia/Qatar offset | UTC+03:00, with no change from 2026 through 2028. | tzdata 2026e, `zdump -v -c 2026,2028 Asia/Qatar` lists no transition | 2026-11-21 | U07 |
| Official Qatar prayer times, 21 November 2026 | Fajr 4:34, sunrise 5:55, dhuhr 11:21, asr 2:24, maghrib 4:46, isha 6:16, shown in 12-hour form with no AM or PM. Hijri date shown: 10 Jumada al-Akhirah 1448. The site says its times come from Qatar Calendar House (دار التقويم القطري). It shows only the current day: no date lookup, no download, no API. The team named it the official prayer times site. | [prayers.qa](https://prayers.qa/), home page | 2026-11-21 | U07 |
| Gap between the library and the official times, 21 November 2026 | With `CalculationMethod.Qatar()` at the Doha coordinates above: fajr 4:35, 1 minute late; maghrib 4:44, 2 minutes early. The largest gap is 2 minutes, on maghrib. This is a one-day check in November, not a check of the Ramadan 2027 timetable. The same day, `Dubai` and `MoonsightingCommittee` were within 1 minute on fajr and maghrib but 11 and 12 minutes off on isha. `Qatar` was within 2 minutes on all six times. | Comparison in this session against the row above | 2026-11-21 | U07 |
| WHO ATC code of insulin (human), premixed | `A10AD01`. The group covers fast-acting insulin combined with intermediate- or long-acting insulin for injection. | [WHO ATC/DDD Index, A10AD](https://atcddd.fhi.no/atc_ddd_index/?code=A10AD), row `A10AD01` | 2026-11-22 | U16 |
| WHO ATC code of insulin aspart, fast-acting | `A10AB05`. The group covers fast-acting insulin for injection. | [WHO ATC/DDD Index, A10AB](https://atcddd.fhi.no/atc_ddd_index/?code=A10AB), row `A10AB05` | 2026-11-22 | U16 |
| WHO ATC code of dapagliflozin | `A10BK01`. SGLT2 inhibitor. | [WHO ATC/DDD Index, A10BK](https://atcddd.fhi.no/atc_ddd_index/?code=A10BK), row `A10BK01` | 2026-11-22 | U16 |
| WHO ATC code of sitagliptin | `A10BH01`. DPP-4 inhibitor. | [WHO ATC/DDD Index, A10BH](https://atcddd.fhi.no/atc_ddd_index/?code=A10BH), row `A10BH01` | 2026-11-22 | U16 |
| WHO ATC code of hydrochlorothiazide | `C03AA03`. Thiazide diuretic. | [WHO ATC/DDD Index, C03AA](https://atcddd.fhi.no/atc_ddd_index/?code=C03AA), row `C03AA03` | 2026-11-22 | U16 |
| WHO ATC code of amlodipine | `C08CA01`. Dihydropyridine calcium channel blocker. | [WHO ATC/DDD Index, C08CA](https://atcddd.fhi.no/atc_ddd_index/?code=C08CA), row `C08CA01` | 2026-11-22 | U16 |
| WHO ATC code of atorvastatin | `C10AA05`. HMG CoA reductase inhibitor. | [WHO ATC/DDD Index, C10AA](https://atcddd.fhi.no/atc_ddd_index/?code=C10AA), row `C10AA05` | 2026-11-22 | U16 |
| WHO ATC code of levothyroxine sodium | `H03AA01`. The index includes a listing for oral use. | [WHO ATC/DDD Index, H03AA](https://atcddd.fhi.no/atc_ddd_index/?code=H03AA), row `H03AA01` | 2026-11-22 | U16 |
| WHO ATC code of omeprazole | `A02BC01`. Proton pump inhibitor. The index includes a listing for oral use. | [WHO ATC/DDD Index, A02BC](https://atcddd.fhi.no/atc_ddd_index/?code=A02BC), row `A02BC01` | 2026-11-22 | U16 |
| WHO ATC code of levetiracetam | `N03AX14`. Antiepileptic. The index includes a listing for oral use. | [WHO ATC/DDD Index, N03AX](https://atcddd.fhi.no/atc_ddd_index/?code=N03AX), row `N03AX14` | 2026-11-22 | U16 |
| WHO ATC code of carbamazepine | `N03AF01`. Antiepileptic. The index includes a listing for oral use. | [WHO ATC/DDD Index, N03AF](https://atcddd.fhi.no/atc_ddd_index/?code=N03AF), row `N03AF01` | 2026-11-22 | U16 |
| WHO ATC code of paracetamol | `N02BE01`. The index includes a listing for oral use. | [WHO ATC/DDD Index, N02BE](https://atcddd.fhi.no/atc_ddd_index/?code=N02BE), row `N02BE01` | 2026-11-22 | U16 |
| WHO ATC code of ibuprofen | `M01AE01`. The index includes a listing for oral use. | [WHO ATC/DDD Index, M01AE](https://atcddd.fhi.no/atc_ddd_index/?code=M01AE), row `M01AE01` | 2026-11-22 | U16 |
| WHO ATC code of warfarin | `B01AA03`. Vitamin K antagonist. The index includes a listing for oral use. | [WHO ATC/DDD Index, B01AA](https://atcddd.fhi.no/atc_ddd_index/?code=B01AA), row `B01AA03` | 2026-11-22 | U16 |
| U09 package GTIN for insulin-glargine | Lantus SoloStar, insulin glargine 100 units/mL, 5 prefilled pens of 3 mL. GS1 DataMatrix decodes to GTIN-14 `09007156000428`. | [Shop Apotheke, EURIM packaging photo and listed EAN](https://www.shop-apotheke.com/arzneimittel/11112417/lantus-100-e-ml-solostar.htm) and ZXing decode of `data/boxes/lantus-solostar.jpg`. | 2026-11-23 | U09 |
| U09 package GTIN for gliclazide-mr | Apo-Gliclazide MR, gliclazide 30 mg modified-release, 30 tablets. UPC-A decodes to GTIN-14 `00771313237604`. | [Malaysia NPRA, Apotex outer-carton artwork](https://quest3plus.bpfk.gov.my/front-end/attachment/681/pharma/228336/V_81466_20230619_163506_D2.pdf) and ZXing decode of `data/boxes/apo-gliclazide-mr.jpg`. | 2026-11-23 | U09 |
| U09 package GTIN for metformin | Chartwell Rx metformin hydrochloride 500 mg, 90 tablets. UPC-A decodes to GTIN-14 `00362135680909`. | [DailyMed, NDC 62135-680-90 label](https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=4d3dbf6f-1c8a-4daa-8343-8cd8f64a65cd&type=display) and ZXing decode of `data/boxes/chartwell-metformin.jpg`. | 2026-11-23 | U09 |
| U09 package GTIN for bisoprolol | Micro Labs bisoprolol fumarate 5 mg, 30 film-coated tablets. UPC-A decodes to GTIN-14 `00342571470302`. | [DailyMed, NDC 42571-470-30 label](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=c3ee566c-74c4-45f4-a947-526a7313e326) and ZXing decode of `data/boxes/micro-labs-bisoprolol.jpg`. | 2026-11-23 | U09 |
| U09 package GTIN for carbidopa-levodopa-sciegen | ScieGen carbidopa 25 mg and levodopa 250 mg, 30 tablets. UPC-A decodes to GTIN-14 `00350228459303`. | [DailyMed, NDC 50228-459-30 label, page 20](https://dailymed.nlm.nih.gov/dailymed/getFile.cfm?setid=a32afa84-7bc0-4bd3-bc50-55d738f3d7ce&type=pdf) and ZXing decode of `data/boxes/sciegen-carbidopa-levodopa.jpg`. | 2026-11-23 | U09 |
| Supabase Cron HTTP schedule | Hosted Supabase provides pg_cron and pg_net as Postgres extensions. A cron schedule of `* * * * *` invokes `net.http_post` every minute, including external HTTPS endpoints. Extension setup and Vault configuration are required for the deployed project. This was confirmed from the hosted documentation. | [Supabase Cron](https://supabase.com/docs/guides/cron) and [pg_net: call an endpoint every minute](https://supabase.com/docs/guides/database/extensions/pg_net#call-an-endpoint-every-minute-with-pg_cron) | 2026-11-24 | U23 |
| Web Push library for U23 | npm returned web-push 4.0.0 and @types/web-push 3.6.4. The installed module exports generateVAPIDKeys, sendNotification and WebPushError. Its FCM Web Push prefix is https://fcm.googleapis.com/fcm/send. | npm view for both packages and installed web-push/src/index.js and src/web-push-lib.js | 2026-11-24 | U23 |

## IDF-DAR 2026 point table

Copied from Fig. 1, page 5, of the paper above. The figure is an image in the PDF, so this table is the text copy that agents use. The total score is the sum of the points of every element. Element 4 says "select all that are relevant". Every other element takes one answer.

| Element | Answer | Points |
|---|---|---|
| 1. Pregnancy with any type of diabetes | Yes | 6.5 |
| 2. Diabetes type | Type 1 diabetes or LADA | 1 |
| 2. Diabetes type | Type 2 diabetes or any other type of diabetes | 0 |
| 3. Duration of diabetes | More than 20 years | 1 |
| 3. Duration of diabetes | 10 to 20 years | 0.5 |
| 3. Duration of diabetes | Less than 10 years | 0 |
| 4. Type of diabetes treatment (select all that are relevant) | Multiple daily premixed insulin injections | 2 |
| 4. Type of diabetes treatment | Once daily premixed insulin | 1.5 |
| 4. Type of diabetes treatment | Open loop insulin pump | 1.5 |
| 4. Type of diabetes treatment | Automated insulin delivery system | 1 |
| 4. Type of diabetes treatment | Standard basal insulin (NPH, Detemir or Glargine 100) | 1 |
| 4. Type of diabetes treatment | Ultra long-acting basal insulin (Glargine 300 or Degludec) | 0.75 |
| 4. Type of diabetes treatment | Short acting insulin | 0.75 |
| 4. Type of diabetes treatment | Glibenclamide or Glipizide | 0.75 |
| 4. Type of diabetes treatment | Modern sulfonylurea (Gliclazide, Gliclazide MR, Glimepiride) or Repaglinide | 0.5 |
| 4. Type of diabetes treatment | 2 or more glucose-lowering medications excluding insulin or sulfonylurea | 0.25 |
| 4. Type of diabetes treatment | Nutrition modification only or monotherapy (excluding insulin or sulfonylurea) | 0 |
| 5. Presence of hypoglycemia | Impaired hypoglycemia awareness | 6.5 |
| 5. Presence of hypoglycemia | Severe hypoglycemia during last 4 weeks | 5 |
| 5. Presence of hypoglycemia | Hypoglycemia more than once daily | 4 |
| 5. Presence of hypoglycemia | 6 to 7 episodes of hypoglycemia per week | 3 |
| 5. Presence of hypoglycemia | 3 to 5 episodes of hypoglycemia per week | 2 |
| 5. Presence of hypoglycemia | 1 to 2 episodes of hypoglycemia per week | 1 |
| 5. Presence of hypoglycemia | Hypoglycemia less than 1 time per week | 0.5 |
| 5. Presence of hypoglycemia | No hypoglycemia in last 4 weeks | 0 |
| 6. Level of A1c | More than 9% (more than 75 mmol/mol) | 1 |
| 6. Level of A1c | 7.5 to 9% (58 to 75 mmol/mol) | 0.5 |
| 6. Level of A1c | Less than 7.5% (less than 58 mmol/mol) | 0 |
| 7. Glucose monitoring | Not done | 2 |
| 7. Glucose monitoring | Suboptimally done | 1 |
| 7. Glucose monitoring | Done as indicated | 0 |
| 7. Glucose monitoring | Any type of CGM | -0.5 |
| 8. Hyperglycemic emergencies | DKA or HHS in the last month | 3.5 |
| 8. Hyperglycemic emergencies | DKA or HHS in last 2 to 3 months | 2 |
| 8. Hyperglycemic emergencies | DKA or HHS in last 4 to 6 months | 1 |
| 8. Hyperglycemic emergencies | No DKA or HHS in the last 6 months | 0 |
| 9. Macrovascular complications | Unstable macrovascular disease | 6.5 |
| 9. Macrovascular complications | Stable macrovascular disease | 2 |
| 9. Macrovascular complications | No macrovascular disease | 0 |
| 10a. Microvascular complications: nephropathy | eGFR below 30 mL/min | 6.5 |
| 10a. Microvascular complications: nephropathy | eGFR 30 to 45 mL/min | 4 |
| 10a. Microvascular complications: nephropathy | eGFR 45 to 60 mL/min | 2 |
| 10a. Microvascular complications: nephropathy | eGFR above 60 mL/min | 0 |
| 10b. Neuropathy, foot complications, or diabetic retinopathy | 3 microvascular complications | 3 |
| 10b. Neuropathy, foot complications, or diabetic retinopathy | 2 microvascular complications | 2 |
| 10b. Neuropathy, foot complications, or diabetic retinopathy | 1 microvascular complication | 1 |
| 10b. Neuropathy, foot complications, or diabetic retinopathy | 0 microvascular complications | 0 |
| 11. Cognitive function, frailty, and age | Impaired cognitive function | 6.5 |
| 11. Cognitive function, frailty, and age | Advanced frailty | 6.5 |
| 11. Cognitive function, frailty, and age | Mild to moderate frailty | 4 |
| 11. Cognitive function, frailty, and age | Age above 70 years with no home support | 1 |
| 11. Cognitive function, frailty, and age | Normal cognitive function and no frailty | 0 |
| 12. Physical labor | High intensity | 4 |
| 12. Physical labor | Moderate intensity | 2 |
| 12. Physical labor | Low intensity | 0 |
| 13. Fasting focused education | Yes | 0 |
| 13. Fasting focused education | No | 1 |
| 14. Fasting hours | 16 hours or more | 1 |
| 14. Fasting hours | Less than 16 hours | 0 |

Notes for U12:

- The figure shows the band edges at exact values only. The table above uses "10 to 20 years", "7.5 to 9%", and "eGFR 30 to 45" as printed. Where two bands share an edge, such as eGFR 45, the paper does not say which band takes it. That choice is D22 in the plan.
- Element 4 adds up. A patient on standard basal insulin and gliclazide MR scores 1 + 0.5 = 1.5.
- The text on page 6 says mild frailty scores 2.5 and moderate frailty 4. Fig. 1 has one row, "Mild to moderate frailty", at 4. The figure is the calculator, so use 4.
- Steps of 0.25 make a total of 3.25 possible, and Fig. 2 places it in no category. That choice is also D22.
- The 2021 calculator had a "Ramadan experience" element. The 2026 table has none.

## IDF-DAR 2026 guidance per risk level

Copied from Fig. 3, page 7.

| Risk level | Medical recommendations | Religious guidance |
|---|---|---|
| Low risk, score 0 to 3 | Fasting is probably safe: 1. Medical evaluation. 2. Possible medication adjustment. 3. Close monitoring. | 1. Fasting is obligatory. 2. Advice not to fast is not permitted, unless the patient is unable to fast due to the physical burden of fasting or needing to take medications, food, or drink during the fasting hours. |
| Moderate risk, score 3.5 to 6 | Fasting safety is uncertain: 1. Medical evaluation. 2. Medication adjustment. 3. Strict monitoring. | 1. Fasting is preferred but patients may choose not to fast if they are concerned about their health after consulting the doctor and considering the full medical circumstances and the patient's own previous experiences. 2. If the patient does fast, he/she must follow the medical recommendations, including regular blood glucose monitoring. |
| High risk, score above 6 | Fasting is unsafe. | Advise against fasting. |

## Clinical reviews

A person writes a row here when they review a rule, a threshold, or a template. An agent never writes in this table.

| Item | Reviewer | Role | Date | Result |
|---|---|---|---|---|
