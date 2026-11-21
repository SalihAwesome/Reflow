# Tag protocol

Tags send HTTPS requests with keep-alive. The poll interval and light rules are in [tag-protocol.json](../shared/tag-protocol.json). Treat the tag token as a secret. U28 will implement token validation.

## Poll

Send `GET /api/tags/<id>`. The response contains the following fields.

| Field | Meaning |
|---|---|
| status | active when the tag has an accepted plan. inactive otherwise. |
| planVersion | An object with value set to the active version ID. For an inactive tag, value is null and reason explains why. |
| slots | Dose windows for this box. Each entry has doseId, slot, scheduledAt, dueFrom, and dueUntil. An inactive tag gets an empty list. A window includes dueFrom and ends before dueUntil. |
| image | For a new packed image, kind is packed and the object contains etag and base64. For an image already in the tag cache, kind is cached and the object contains etag. When no image is available, value is null and reason explains why. |
| serverTime | Current server time in UTC. |
| demoOffsetMs | Signed offset in milliseconds to add to the corrected clock for scheduling. |

The tag retains the last complete schedule and image if the connection drops.

## Cache and clock

Store the weak response ETag and send it in `If-None-Match` on the next poll. The response ETag covers the plan version, dose windows, image ETag, and demo offset. Server time changes every poll and does not affect the ETag.

A matching ETag returns HTTP 304 with no body. Keep the cached schedule and image. The server includes the Date header on 304. Use it with the measured round-trip time to correct the clock. On HTTP 200, use serverTime from the body. See [RFC 9110, Section 15.4.5](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5).

Send the image ETag in the `Reflow-Image-ETag` request header only when you have the packed bytes. The server can then return an image with kind set to cached. If the bytes are missing, repeat the poll without either validator to retrieve them.

## Pickup event

Send `POST /api/tags/<id>/events` with the JSON fields below. Record the version at pickup time so a queued request keeps the same version after reconnecting.

| Field | Meaning |
|---|---|
| eventId | UUID generated once per pickup. Resend with the same ID on retry. |
| occurredAt | Pickup time in UTC on the corrected schedule clock, with the demo offset already applied. |
| planVersion | The version object from the most recent poll at pickup time. Send a null value with a reason when the tag has no version. |

The server deduplicates the event by ID and classifies it against the recorded version and due window. A pickup with no version cannot record a dose or create a versioned plan event. The tag can buzz immediately for a pickup outside a due window.
