import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/db";

const inquirySchema = z.object({
  message: z.string().trim().min(2).max(2000),
  phone: z.string().trim().min(8).max(30).regex(/^[0-9+().\-\s]+$/),
  email: z.string().trim().email().max(254),
  consent: z.literal(true),
  website: z.string().max(200),
});

export async function POST(request: Request) {
  const parsed = inquirySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "입력한 정보를 확인하고 개인정보 수집·이용에 동의해 주세요." }, { status: 400 });

  const { message, phone, website } = parsed.data;
  const email = parsed.data.email.toLowerCase();
  if (website) return NextResponse.json({ ok: true, notificationSent: true });

  try {
    const inquiry = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`havruta-inquiry:${email}`}, 0))`;
      const recent = await tx.havrutaInquiry.findFirst({
        where: { email, createdAt: { gte: new Date(Date.now() - 60_000) } },
        select: { id: true },
      });
      if (recent) return null;
      return tx.havrutaInquiry.create({ data: { email, phone, message } });
    });
    if (!inquiry) return NextResponse.json({ error: "같은 이메일로 문의를 접수했습니다. 잠시 후 다시 신청해 주세요." }, { status: 429 });

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    if (!apiKey || !from) {
      console.error("Havruta inquiry saved without email configuration", inquiry.id);
      return NextResponse.json({ ok: true, notificationSent: false });
    }

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: ["sangemi@daum.net"],
          reply_to: email,
          subject: "[부부라이프] 부부하브루타 강의 문의",
          text: `새 부부하브루타 강의 문의가 접수되었습니다.\n\n전화번호: ${phone}\n이메일: ${email}\n\n문의 내용:\n${message}\n\n접수 시각: ${inquiry.createdAt.toISOString()}`,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        console.error("Havruta inquiry email failed", inquiry.id, response.status);
        return NextResponse.json({ ok: true, notificationSent: false });
      }
      await prisma.havrutaInquiry.update({ where: { id: inquiry.id }, data: { adminEmailSentAt: new Date() } });
      return NextResponse.json({ ok: true, notificationSent: true });
    } catch (error) {
      console.error("Havruta inquiry email failed", inquiry.id, error);
      return NextResponse.json({ ok: true, notificationSent: false });
    }
  } catch (error) {
    console.error("Failed to save Havruta inquiry", error);
    return NextResponse.json({ error: "문의 저장에 실패했습니다. 잠시 후 다시 시도해 주세요." }, { status: 503 });
  }
}
