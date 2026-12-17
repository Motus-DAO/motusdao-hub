-- Motus Passport: additive-only schema. No existing tables or data are changed.
CREATE TABLE "public"."passport_badges" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'academic',
    "kind" TEXT NOT NULL,
    "criteria" JSONB,
    "imageUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "passport_badges_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."passport_awards" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "badgeId" TEXT NOT NULL,
    "sourceKey" TEXT,
    "metadata" JSONB,
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "passport_awards_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."passport_preferences" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "publicBadges" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "passport_preferences_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."passport_rewards" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "kind" TEXT NOT NULL,
    "criteria" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "passport_rewards_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."passport_reward_grants" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rewardId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "unlockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "passport_reward_grants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "passport_badges_key_key" ON "public"."passport_badges"("key");
CREATE INDEX "passport_badges_category_isActive_idx" ON "public"."passport_badges"("category", "isActive");
CREATE INDEX "passport_awards_userId_awardedAt_idx" ON "public"."passport_awards"("userId", "awardedAt");
CREATE INDEX "passport_awards_badgeId_idx" ON "public"."passport_awards"("badgeId");
CREATE UNIQUE INDEX "passport_awards_userId_badgeId_key" ON "public"."passport_awards"("userId", "badgeId");
CREATE UNIQUE INDEX "passport_preferences_userId_key" ON "public"."passport_preferences"("userId");
CREATE UNIQUE INDEX "passport_rewards_key_key" ON "public"."passport_rewards"("key");
CREATE INDEX "passport_reward_grants_userId_status_idx" ON "public"."passport_reward_grants"("userId", "status");
CREATE UNIQUE INDEX "passport_reward_grants_userId_rewardId_key" ON "public"."passport_reward_grants"("userId", "rewardId");

ALTER TABLE "public"."passport_awards" ADD CONSTRAINT "passport_awards_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."passport_awards" ADD CONSTRAINT "passport_awards_badgeId_fkey" FOREIGN KEY ("badgeId") REFERENCES "public"."passport_badges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "public"."passport_preferences" ADD CONSTRAINT "passport_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."passport_reward_grants" ADD CONSTRAINT "passport_reward_grants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."passport_reward_grants" ADD CONSTRAINT "passport_reward_grants_rewardId_fkey" FOREIGN KEY ("rewardId") REFERENCES "public"."passport_rewards"("id") ON DELETE CASCADE ON UPDATE CASCADE;
