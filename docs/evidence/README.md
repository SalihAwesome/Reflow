# Generate the U39 evidence

Run the commands from `web/` after `npm ci`. Each command writes its Markdown report and raw CSV sheet, then prints the report.

```sh
node scripts/run-evidence.mjs plans
node scripts/run-evidence.mjs boxes /path/to/box-photos
```

## Review plans

The [plan sheet](../../supabase/seed/evidence-plans.csv) has one row per draft line. A pharmacist or pharmacy student marks each row `agree` or `disagree` and describes every dangerous error. Record those results in [plan-review.json](plan-review.json). Set `reason` to `null` after the reviewer supplies their name. For each row, copy `line_id` to `lineId` and fill `verdict`, `dangerousError`, and `note`. Use `null` for an empty finding or note. Run the plan command again. If the engine or case changes a reviewed row, the command rejects the old row ID.

## Measure box reading

Photograph the fronts of the 30 physical boxes on a plain background. Use one upload-ready JPEG per box and remove pharmacy stickers or other identifying information. Use the app's photo settings in [D12](../software-plan.md#defaults). Keep the photos outside the repository. Set the server environment's `FIREWORKS_API_KEY`. The box command sends each listed JPEG to the configured vision model.

In [box-input.json](box-input.json), set the top-level `reason` to `null` and replace `boxes` with an array. Each box has an `id`, a distinct JPEG filename in `photo`, an `expected` object, and a `confirmation` field. Set the reference `label` from the physical package before the run. Use the matching catalog `productId` and a `null` reason. For a package outside the catalog, use a `null` product ID and record the reason. Such a package can remain unresolved or be misidentified. The AI-only measure uses the application's exact-product matcher and includes the raw extraction in the sheet.

Start with `confirmation` set to `null`. A teammate who did not build U11 tests each wrong overall suggestion in the patient confirmation flow. For a tested box, enter `photoSha256` and `suggestedProductId` from the raw result, plus `caught` and a `note` describing what happened. The script counts the result when the photo and wrong suggestion match. A suggestion that the cross-check already marked unresolved is a miss in product identification and does not enter the confirmation denominator.

To apply confirmation results to the same readings, run `node scripts/run-evidence.mjs boxes` without a photo directory. This reads [box-reads.json](box-reads.json) without calling the model. Keep the saved readings and [box sheet](boxes.csv) with the report. With the checked-in empty manifest, the same command records that measurements are pending.
