import { tagHandlers } from '../../../../lib/tag-service/server';

export const runtime = 'nodejs';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return tagHandlers.poll(request, (await context.params).id);
}
