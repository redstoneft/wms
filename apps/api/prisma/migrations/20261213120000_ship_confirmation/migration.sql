-- Second stage of picking: who confirmed that the order left the warehouse and when, and the "which of these already
-- left?" review the office can ask a user for (the handheld shows that user nothing else until every order is answered).
ALTER TABLE "orders"
  ADD COLUMN "shipped_at" TIMESTAMPTZ(6),
  ADD COLUMN "shipped_by" UUID,
  ADD COLUMN "ship_review_user_id" UUID,
  ADD COLUMN "ship_review_requested_at" TIMESTAMPTZ(6),
  ADD COLUMN "ship_review_answer" VARCHAR(10),
  ADD COLUMN "ship_review_answered_at" TIMESTAMPTZ(6);

ALTER TABLE "orders" ADD CONSTRAINT "ck_orders_ship_review_answer" CHECK ("ship_review_answer" IS NULL OR "ship_review_answer" IN ('SHIPPED', 'NOT_YET'));
