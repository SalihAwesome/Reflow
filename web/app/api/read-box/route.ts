import { logExtraction } from '../../../lib/ai/box-reader';
import { createModelClient } from '../../../lib/ai/client';
import { createReadBoxHandler } from '../../../lib/ai/read-box-handler';
import { wallTime } from '../../../lib/clock';

// Next reads this value statically. A test keeps it equal to shared/box-reading.json.
export const maxDuration = 60;

export const POST = createReadBoxHandler({
  getClient: () => createModelClient(),
  now: () => new Date(wallTime()),
  log: logExtraction,
});
