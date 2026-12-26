// Legacy quota checks must never authorize the retired prompt assistants.
export function GET() {
  return Response.json({ canUse: false, error: "Prompt assistance unavailable" },
    { status: 503, headers: { "Cache-Control": "no-store" } });
}
export const POST = GET;
