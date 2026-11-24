import { bindTag } from '../../../lib/tag-service/server';

export async function POST(request: Request) {
  const origin = request.headers.get('Origin');
  if (!origin) return new Response(null, { status: 403 });
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  if (fetchSite && fetchSite !== 'same-origin') return new Response(null, { status: 403 });
  if (Number(request.headers.get('Content-Length')) > 2048) return new Response(null, { status: 413 });
  try {
    if (!fetchSite && new URL(origin).host !== request.headers.get('Host')) return new Response(null, { status: 403 });
    const input: unknown = await request.json();
    if (!input || typeof input !== 'object' || !('code' in input) || !('box' in input)) {
      return new Response(null, { status: 400 });
    }
    const bound = await bindTag(input.code, input.box);
    return new Response(null, { status: bound ? 204 : 400, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
