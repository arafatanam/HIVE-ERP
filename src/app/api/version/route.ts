// The version the server is running; open pages compare it with their own (UpdatePrompt).
export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({ v: process.env.NEXT_PUBLIC_BUILD_ID ?? null }, { headers: { 'Cache-Control': 'no-store' } });
}
