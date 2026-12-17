-- Guest Checkout: allow a paid Academy order before any User exists.
-- Existing authenticated purchases keep their userId unchanged.

ALTER TABLE "orders" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "payments" ALTER COLUMN "userId" DROP NOT NULL;

ALTER TABLE "orders" ADD COLUMN "guestEmail" TEXT;
ALTER TABLE "orders" ADD COLUMN "guestClaimTokenHash" TEXT;
ALTER TABLE "orders" ADD COLUMN "guestClaimEmailSentAt" TIMESTAMP(3);
ALTER TABLE "orders" ADD COLUMN "guestClaimedAt" TIMESTAMP(3);

CREATE INDEX "orders_guestEmail_idx" ON "orders"("guestEmail");
CREATE UNIQUE INDEX "orders_guestClaimTokenHash_key" ON "orders"("guestClaimTokenHash");

-- Rollback (only after confirming no guest orders depend on these columns):
-- ALTER TABLE "orders" DROP COLUMN "guestClaimedAt", DROP COLUMN "guestClaimEmailSentAt",
--   DROP COLUMN "guestClaimTokenHash", DROP COLUMN "guestEmail";
-- ALTER TABLE "orders" ALTER COLUMN "userId" SET NOT NULL;
-- ALTER TABLE "payments" ALTER COLUMN "userId" SET NOT NULL;
