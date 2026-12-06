import { answer } from "@/lib/steam/server";

// One game's achievements (only games in the library): /api/steam/achievements/<appid>.
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ appid: string }> }) {
  const { appid } = await params;
  return answer(request, "achievements", appid);
}
