import { clockHandlers } from '../../../lib/clock/server';

export async function GET(request: Request) {
  return (await clockHandlers()).GET(request);
}

export async function POST(request: Request) {
  return (await clockHandlers()).POST(request);
}
