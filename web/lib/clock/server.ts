import 'server-only';

import { readAccount } from '../accounts/server';
import { readSupabaseAccessToken, requestSupabase, supabaseConfiguration } from '../supabase/session';
import { wallTime } from './index';
import { createClockHandlers } from './handlers';

export async function clockHandlers() {
  const accessToken = await readSupabaseAccessToken();

  async function write(path: string, body: object) {
    const response = await requestSupabase(path, body, accessToken);
    if (!response.ok) throw new Error('Demo clock write failed');
  }

  return createClockHandlers({
    wallTime,
    getAccount: readAccount,
    realtime(pharmacyId) {
      if (!accessToken) return null;
      const { endpoint, publicKey } = supabaseConfiguration();
      const url = new URL('/realtime/v1/websocket', endpoint);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('apikey', publicKey);
      url.searchParams.set('vsn', '1.0.0');
      return { url: url.href, pharmacyId, accessToken };
    },
    setOffset: (offsetMs) => write('/rest/v1/rpc/set_demo_clock_offset', { offset_ms: offsetMs }),
    reset: () => write('/rest/v1/rpc/reset_demo', {}),
  });
}
