# Tag protocol

Tags send HTTPS requests with keep-alive and `Authorization: Bearer <device token>`. The poll interval and light rules are in [tag-protocol.json](../shared/tag-protocol.json). A missing or wrong device token returns 401.

Provisioning writes a device token and a separate pairing code to stdout once. Run `node tools/tag-sim/provision.mjs <pharmacy-id> <tag-name>` with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set in the local environment. Set `REFLOW_TAG_SIMULATED=1` for a simulator in a fake pharmacy. Put the pairing code in the tag QR and keep the device token in the tag's local configuration. Store both outside git. Patients link the QR to a confirmed box in Devices.

The scanner uses the browser's [Barcode Detection API](https://wicg.github.io/shape-detection-api/#barcode-detection-api) for QR photos. Enter the pairing code manually on browsers without QR detection. Install the pinned canvas package before starting the local app with `npm ci --prefix tools/tag-render --omit=dev` at the repository root.

## Poll

Send `GET /api/tags/<id>`. The response contains the following fields.

| Field | Meaning |
|---|---|
| status | active when the tag has an accepted plan. inactive otherwise. |
| planVersion | An object with value set to the active version ID. For an inactive tag, value is null and reason explains why. |
| slots | Dose windows for this box. Each entry has doseId, slot, scheduledAt, dueFrom, and dueUntil. A pharmacist-set fixed clock time has `slot: null`. An inactive tag gets an empty list. A window includes dueFrom and ends before dueUntil. |
| image | For a new packed image, kind is packed and the object contains etag and base64. For an image already in the tag cache, kind is cached and the object contains etag. When no image is available, value is null and reason explains why. |
| serverTime | Current server time in UTC. |
| demoOffsetMs | Signed offset in milliseconds to add to the corrected clock for scheduling. |

The tag retains the last complete schedule and image if the connection drops. An inactive response clears both. The packed reference image is 200 × 200, 25 bytes per row, most significant bit first, and one for white.

## Cache and clock

Store the weak response ETag and send it in `If-None-Match` on the next poll. The response ETag covers the plan version, dose windows, image ETag, and demo offset. Server time changes every poll and does not affect the ETag.

A matching ETag returns HTTP 304 with no body. Keep the cached schedule and image. Prefer `Reflow-Server-Time` for millisecond precision and fall back to the Date header. Use the time with the measured round-trip to correct the clock. On HTTP 200, use serverTime from the body. See [RFC 9110, Section 15.4.5](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5).

Send the image ETag in the `Reflow-Image-ETag` request header only when you have the packed bytes. The server can then return an image with kind set to cached. If the bytes are missing, repeat the poll without either validator to retrieve them.

## Pickup event

Send `POST /api/tags/<id>/events` with the JSON fields below. Record the version at pickup time so a queued request keeps the same version after reconnecting.

| Field | Meaning |
|---|---|
| eventId | UUID generated once per pickup. Resend with the same ID on retry. |
| occurredAt | Pickup time in UTC on the corrected schedule clock, with the demo offset already applied. |
| planVersion | The version object from the most recent poll at pickup time. Send a null value with a reason when the tag has no version. |

Store the `Reflow-Tag-Binding` response header alongside the pickup and send it as a request header. A rebind changes this identifier. A stale binding returns 409, so a queued event never applies to the newly linked box.

The server deduplicates the event by ID and classifies it against the recorded accepted version and due window. A pickup with no version cannot record a dose or create a versioned plan event. The tag can buzz immediately for a pickup outside a due window.

With `REFLOW_TAG_ORIGIN`, `REFLOW_TAG_ID`, and `REFLOW_TAG_TOKEN` set, run `node tools/tag-sim/run.mjs`. The simulator polls every five seconds. Press Enter to queue a pickup. A retry uses the same event ID and binding.
