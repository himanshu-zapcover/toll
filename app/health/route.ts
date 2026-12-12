import { connection } from 'next/server';

export async function GET() {
  await connection(); // answer at request time, not from a build-time prerender
  return Response.json({ ok: true });
}
