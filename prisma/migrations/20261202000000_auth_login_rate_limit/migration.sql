CREATE TABLE "login_rate_limits" (
    "key" VARCHAR(64) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "window_started_at" TIMESTAMPTZ(6) NOT NULL,
    "locked_until" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "login_rate_limits_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "login_rate_limits_expires_at_idx" ON "login_rate_limits"("expires_at");
