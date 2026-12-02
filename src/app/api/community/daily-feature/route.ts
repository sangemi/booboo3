import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getHomeDailyFeature } from "@/lib/home-daily-feature";

export async function GET() {
  const session = await auth();
  return NextResponse.json(await getHomeDailyFeature(session?.user?.id), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
