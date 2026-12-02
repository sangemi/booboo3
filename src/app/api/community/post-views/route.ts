import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { MAX_ACTIVE_SECONDS, postEngagement } from "@/lib/post-engagement";
import { canReadPostViews, isExcludedAnalyticsIp, postViewKey } from "@/lib/post-view-policy";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!canReadPostViews(session?.user?.email)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403, headers });
  }
  const ids = (request.nextUrl.searchParams.get("ids") ?? "").split(",").map(Number);
  if (ids.length > 100 || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) {
    return NextResponse.json({ error: "INVALID_IDS" }, { status: 400, headers });
  }
  const posts = await prisma.$queryRaw<{
    publicId: number; body: string; total: number; measured: number; average: number;
  }[]>`
    SELECT p."publicId", p.body,
      GREATEST(COALESCE(p."legacyViewCount", 0), 0) + COUNT(v.id)::int AS total,
      COUNT(v."activeSeconds") FILTER (WHERE v."createdAt" >= p."createdAt" AND v."createdAt" < p."createdAt" + interval '7 days')::int AS measured,
      COALESCE(AVG(v."activeSeconds") FILTER (WHERE v."createdAt" >= p."createdAt" AND v."createdAt" < p."createdAt" + interval '7 days'), 0)::float AS average
    FROM "Post" p LEFT JOIN "PostView" v ON v."postId" = p.id
    WHERE p."publicId" IN (${Prisma.join(ids)})
    GROUP BY p.id
  `;
  return NextResponse.json({
    counts: Object.fromEntries(posts.map((post) => [post.publicId, post.total])),
    engagement: Object.fromEntries(posts.map((post) => [
      post.publicId, postEngagement(post.measured, post.average, post.body),
    ])),
  }, { headers });
}

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403, headers });
  }
  const payload = await request.json().catch(() => null);
  if (!Number.isSafeInteger(payload?.publicId) || payload.publicId < 1) {
    return NextResponse.json({ error: "INVALID_ID" }, { status: 400, headers });
  }
  const seconds = payload.activeSeconds;
  if (seconds !== undefined && (!Number.isInteger(seconds) || seconds < 0 || seconds > MAX_ACTIVE_SECONDS)) {
    return NextResponse.json({ error: "INVALID_DURATION" }, { status: 400, headers });
  }
  const session = await auth();
  if (canReadPostViews(session?.user?.email) || isExcludedAnalyticsIp(request.headers)) {
    return NextResponse.json({ recorded: false }, { headers });
  }
  const post = await prisma.post.findUnique({ where: { publicId: payload.publicId }, select: { id: true } });
  if (!post) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers });
  const existing = request.cookies.get("booboo_anon_id")?.value;
  const anonKey = existing || crypto.randomUUID();
  const visitor = session?.user?.id ? `user:${session.user.id}` : `anon:${anonKey}`;
  const id = postViewKey(post.id, visitor);
  if (seconds > 0) {
    await prisma.postView.updateMany({
      where: { id, activeSeconds: { gte: 0, lt: seconds } },
      data: { activeSeconds: seconds },
    });
    return NextResponse.json({ recorded: true }, { headers });
  }
  await prisma.postView.createMany({
    data: [{ id, postId: post.id, activeSeconds: seconds }],
    skipDuplicates: true,
  });
  const response = NextResponse.json({ recorded: true }, { headers });
  if (!existing && !session?.user?.id) response.cookies.set("booboo_anon_id", anonKey, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
    path: "/", maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
