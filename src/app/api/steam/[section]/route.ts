import { answer } from "@/lib/steam/server";

// The Steam profile, read on the server (the API key never reaches the page):
// /api/steam/profile, /library, /recent, /friends, /achievements.
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return answer(request, section);
}
