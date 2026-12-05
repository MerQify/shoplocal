-- Additive. Hand-authored because migrate dev requests a reset on the existing drifted dev history.
CREATE TYPE "MerchantApplicationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "MerchantApplication" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "applicant" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "website" TEXT,
    "status" "MerchantApplicationStatus" NOT NULL DEFAULT 'PENDING',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MerchantApplication_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MerchantApplicationDecision" (
    "applicationId" TEXT NOT NULL,
    "status" "MerchantApplicationStatus" NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "reviewerName" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MerchantApplicationDecision_pkey" PRIMARY KEY ("applicationId"),
    CONSTRAINT "MerchantApplicationDecision_terminal_check" CHECK ("status" <> 'PENDING')
);

CREATE TABLE "MerchantApplicationRateWindow" (
    "key" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "MerchantApplicationRateWindow_pkey" PRIMARY KEY ("key")
);

CREATE UNIQUE INDEX "MerchantApplication_dedupeKey_key" ON "MerchantApplication"("dedupeKey");
CREATE INDEX "MerchantApplication_status_submittedAt_idx" ON "MerchantApplication"("status", "submittedAt");
CREATE INDEX "MerchantApplicationRateWindow_expiresAt_idx" ON "MerchantApplicationRateWindow"("expiresAt");
ALTER TABLE "MerchantApplicationDecision" ADD CONSTRAINT "MerchantApplicationDecision_applicationId_fkey"
    FOREIGN KEY ("applicationId") REFERENCES "MerchantApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
