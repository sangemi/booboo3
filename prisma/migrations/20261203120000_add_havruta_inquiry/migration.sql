CREATE TABLE "HavrutaInquiry" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "adminEmailSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HavrutaInquiry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "HavrutaInquiry_createdAt_idx" ON "HavrutaInquiry"("createdAt");
CREATE INDEX "HavrutaInquiry_email_createdAt_idx" ON "HavrutaInquiry"("email", "createdAt");
