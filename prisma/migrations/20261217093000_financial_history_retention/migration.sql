-- Financial history retention.
-- Hard-deleting a User must never delete Orders, Payments, PaymentLogs or
-- OrderItems. The admin API blocks those deletes; these constraints are the
-- database-level backstop. No rows are deleted or rewritten here.
--
-- Applied order: deploy the API guard first, then apply this migration, so
-- admins receive a clear 409 instead of a foreign-key error.
--
-- Rollback (only if the accepted risk is to allow cascading deletion again):
-- ALTER TABLE "public"."payment_logs" DROP CONSTRAINT "payment_logs_fromUserId_fkey";
-- ALTER TABLE "public"."payment_logs" DROP CONSTRAINT "payment_logs_toUserId_fkey";
-- ALTER TABLE "public"."orders" DROP CONSTRAINT "orders_userId_fkey";
-- ALTER TABLE "public"."order_items" DROP CONSTRAINT "order_items_orderId_fkey";
-- ALTER TABLE "public"."payments" DROP CONSTRAINT "payments_orderId_fkey";
-- ALTER TABLE "public"."payments" DROP CONSTRAINT "payments_userId_fkey";
-- ALTER TABLE "public"."payment_logs" ADD CONSTRAINT "payment_logs_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- ALTER TABLE "public"."payment_logs" ADD CONSTRAINT "payment_logs_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- ALTER TABLE "public"."orders" ADD CONSTRAINT "orders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- ALTER TABLE "public"."order_items" ADD CONSTRAINT "order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "public"."orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- ALTER TABLE "public"."payments" ADD CONSTRAINT "payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "public"."orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- ALTER TABLE "public"."payments" ADD CONSTRAINT "payments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- DropForeignKey
ALTER TABLE "public"."payment_logs" DROP CONSTRAINT "payment_logs_fromUserId_fkey";

-- DropForeignKey
ALTER TABLE "public"."payment_logs" DROP CONSTRAINT "payment_logs_toUserId_fkey";

-- DropForeignKey
ALTER TABLE "public"."orders" DROP CONSTRAINT "orders_userId_fkey";

-- DropForeignKey
ALTER TABLE "public"."order_items" DROP CONSTRAINT "order_items_orderId_fkey";

-- DropForeignKey
ALTER TABLE "public"."payments" DROP CONSTRAINT "payments_orderId_fkey";

-- DropForeignKey
ALTER TABLE "public"."payments" DROP CONSTRAINT "payments_userId_fkey";

-- AddForeignKey
ALTER TABLE "public"."payment_logs" ADD CONSTRAINT "payment_logs_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."payment_logs" ADD CONSTRAINT "payment_logs_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."orders" ADD CONSTRAINT "orders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."order_items" ADD CONSTRAINT "order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "public"."orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."payments" ADD CONSTRAINT "payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "public"."orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."payments" ADD CONSTRAINT "payments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
