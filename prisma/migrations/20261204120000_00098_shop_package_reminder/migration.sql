-- 00098 Tranche A — ledger กันส่งแจ้งเตือนแพ็กเกจซ้ำ (additive, ตารางใหม่ ไม่แตะตารางเดิม)
CREATE TABLE "ShopPackageReminder" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "cycleEndsAt" TIMESTAMP(3) NOT NULL,
    "notificationId" TEXT,
    "pushAttemptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopPackageReminder_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ShopPackageReminder_cycleEndsAt_idx" ON "ShopPackageReminder"("cycleEndsAt");

CREATE UNIQUE INDEX "ShopPackageReminder_shopId_userId_kind_cycleEndsAt_key" ON "ShopPackageReminder"("shopId", "userId", "kind", "cycleEndsAt");

ALTER TABLE "ShopPackageReminder" ADD CONSTRAINT "ShopPackageReminder_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ShopPackageReminder" ADD CONSTRAINT "ShopPackageReminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ShopPackageReminder" ADD CONSTRAINT "ShopPackageReminder_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Prisma ประกาศ CHECK ไม่ได้ — ห้าม db pull / migrate dev (drift)
ALTER TABLE "ShopPackageReminder"
  ADD CONSTRAINT "ShopPackageReminder_kind_check" CHECK ("kind" IN ('D7','D3','D1','EXPIRED','DELETE_D7','DELETE_D1'));
