# Dose moment timing

The foreground notification worker samples the phone's corrected clock as it calls the browser to show a dose notification. It records the sample only if that call succeeds. Existing notifications and background push do not produce a foreground timing sample. The band timestamps its first motor pulse and sends the `doseFired` event through the existing Bluetooth relay.

For each demo trial, note the active plan version and keep the phone on the Devices screen with the band paired and notifications enabled. Dismiss the dose notifications before rewinding for the next trial so the browser can show them again. If several medicines are due together, use the first phone notification that appears.

Use the Supabase SQL editor to retrieve timing rows for the trial's plan version. The phone's `received_at` helps distinguish trial runs. Compare the corrected timestamps shown below. If a band row is missing or several rows cannot be matched to the trial, record the missing or ambiguous evidence.

```sql
select id, dose_id, fired_at_ms, received_at
from reflow_private.notification_firings
where version_id = '<plan version UUID>'
order by received_at, fired_at_ms;

select id, (extract(epoch from occurred_at) * 1000)::bigint as fired_at_ms, simulated
from public.band_events
where plan_version_id = '<plan version UUID>' and type = 'doseFired'
order by occurred_at;
```

Run once per matched pair from the repository root.

```sh
node tools/dose-moment-spread.mjs <phone-fired-at-ms> <band-fired-at-ms>
```

Use non-simulated band rows for the physical trials. The log measures the phone's browser display request and the band's motor start command. For the one-second physical check, count frames between the visible phone notification and audible band buzz in each of the three videos.
