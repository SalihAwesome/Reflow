import { tagHandlers } from '../../../../../lib/tag-service/server';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return tagHandlers.pickup(request, (await context.params).id);
}
