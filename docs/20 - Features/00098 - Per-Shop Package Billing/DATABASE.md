# DATABASE.md — 00098 Per-Shop Package Billing (ฉบับร่าง ออกแบบอย่างเดียว)

> สถานะ: Draft v0.2 · วันที่ 2026-12-04 · อ้าง PRD/BRD v0.3 (approved) + มติ user 2026-12-04 (M-14/M-15/M-16, ดู §9)
> ขอบเขตรอบนี้: ออกแบบเท่านั้น ยังไม่แตะ `schema.prisma`, ยังไม่สร้างไฟล์ migration, ไม่ได้รัน prisma และไม่ได้ต่อ DB ใด ๆ
> ตัวเลขจาก prod ที่อ้างในเอกสารนี้มาจาก PRD/BRD ทั้งหมด ไม่ได้ query ยืนยัน

---

## 1. Existing schema reviewed

อ่านจาก `prisma/schema.prisma` และ service/lib/cron ที่ระบุ ข้อเท็จจริงที่ยึดเป็นฐาน:

| เรื่อง | ที่พบในโค้ด | ผลต่อการออกแบบ |
|---|---|---|
| กระเป๋าเป็นรายร้าน | `SellerWallet.shopId @unique` (1:1 Shop), `balance Int`, DB CHECK `SellerWallet_balance_nonneg` | หักเงินต้องระบุ `shopId` ของกระเป๋า |
| "กระเป๋าของสมาชิก" = กระเป๋าของร้าน PERSONAL ของ user คนนั้น | ทุกจุดหักเงินแพ็กเกจใน `business-package.service.ts` ทำ `getPersonalShop(ownerId)` แล้ว `deductCredit(personal.id, ...)`. มี partial unique `Shop_userId_personal_key` ทำให้ 1 user มี PERSONAL shop ได้ 1 ร้าน | payer แบบ MEMBER_WALLET แปลงเป็น wallet ตอนหักเงินด้วย `getPersonalShop(payerUserId)` ไม่ต้องเก็บ `walletId` ซ้ำใน ShopPackage |
| ยืนยันแล้ว: `deductCredit` | conditional `updateMany WHERE balance >= amount` แล้วเขียน `WalletTransaction` 1 แถว, รับ `tx` ได้, `refId` เป็น string อิสระ, `reason` เป็น string | เรียกซ้ำ N ครั้งใน `$transaction` เดียวได้ ถ้าไม่พอสักครั้งก็ rollback ทั้งหมด (D-16) ไม่ต้องมีฟังก์ชันกระเป๋าใหม่ |
| `WalletTransaction` | `reason` มี `BUSINESS_PACKAGE_SUBSCRIPTION` อยู่แล้ว, `refId` ไม่มี index, ไม่มี FK ไป payment | ใช้ reason เดิม (รายงานแอดมินที่กรอง reason ไม่พัง) และตั้ง `refId = PackagePayment.id` ไม่ต้องเปลี่ยน DDL ของตาราง ledger ที่ร้อนที่สุด |
| ล็อกอยู่ที่ Shop | `Shop.packageLockedAt/packageLockReason`, index `Shop_kind_lockReason_lockedAt_idx`. `autoSoftDeleteLapsedShops` ใช้ `packageLockReason IN (RENEWAL_FAILED, OWNER_CANCELLED_PACKAGE)` กับ `packageLockedAt <= now-30d`. ไม่พบ CHECK บน `packageLockReason` ใน migration ที่เปิดดู | คง Shop เป็น SSOT ของ "ล็อกอยู่ไหม" ต่อไป ตัว gate เดิมและ grace 30 วัน/ลบ/purge ใช้ต่อได้โดยไม่แก้. เพิ่มแค่ค่า reason ใหม่ (string ไม่ต้อง DDL) |
| แพ็กเกจเดิมเป็นระดับเจ้าของ | `BusinessPackageSubscription.ownerId @unique`, `nextRenewalAt`, `source` (`WALLET` / `APPLE_IAP`), `appleOriginalTransactionId @unique` และ `appleProductId`, `appleEnvironment` | เก็บตารางนี้ไว้ ไม่ drop ในรอบนี้ (ดู §8) |
| ต่ออายุเดิม | claim ด้วย `updateMany WHERE nextRenewalAt = <ค่าที่อ่านมา>` แล้วค่อยหัก. รอบ = 30 วันคงที่ (`BUSINESS_PACKAGE_RENEWAL_PERIOD_DAYS`) | คง pattern CAS นี้. ระยะใหม่เป็น "เดือนปฏิทิน" (ดู R-6) |
| สิทธิ์เจ้าของ/สมาชิก | `ShopMember(shopId,userId) @@unique`, `role` OWNER/ADMIN, index `(shopId, role)` | ตรวจ "เป็นเจ้าของ" และ "เป็นสมาชิก" ผ่านตารางนี้. FK ระดับ DB ไป ShopMember ทำไม่ได้ดีเพราะ Prisma ไม่รองรับ (ดู §4) |
| แจ้งเตือน | `Notification(userId, kind, title, body, refId, read)` ไม่มี dedupe key, ไม่มี shopId. `PushToken(userId)`. `ShopNotificationPref` มีแค่ `chatEnabled` | ไม่มีทางปิดแจ้งเตือนแพ็กเกจอยู่แล้ว (ตรง BR-PSB-08). ต้องมี ledger แยกเพื่อกันส่งซ้ำ |
| ที่อ่าน `businessPackageSubscription` | 12 ไฟล์ใน src (ดู §7) | ทุกไฟล์ต้องย้ายไปอ่าน `ShopPackage` พร้อมกัน (HR11: sync SRS) |

ไม่มี enum ของ Postgres ในกลุ่มนี้ ใช้ `String` ตาม convention เดิม (`tier`, `source`, `status`). CHECK บนตารางใหม่เขียนเป็น SQL ท้าย migration. ตารางสร้างใหม่จึงไม่ต้อง `NOT VALID`

---

## 2. Changes required (สรุป)

1. **ตารางใหม่ 4 ตาราง** (additive ล้วน) แบ่งส่งเป็น 2 ก้อนตาม M-14:
   - **Tranche A:** `ShopPackageReminder` (ledger กันแจ้งเตือนซ้ำ) ตารางเดียว
   - **Tranche B:** `ShopPackage` (แพ็กเกจรายร้าน 1:1 Shop), `ShopPackagePeriod` (บรรทัดการซื้อรายร้านรายรอบ), `PackagePayment` (หัวใบจ่าย 1 ครั้ง = หัก 1 กระเป๋า) + backfill
2. **ไม่แก้คอลัมน์ของตารางเดิม** มีแค่ back-relation ใน `Shop` / `User` / `WalletTransaction` / `Notification` (ไม่มี DDL) และข้อมูลใหม่ 2 อย่าง (ทั้งสองอยู่ใน Tranche B):
   - `Shop.packageLockReason` รับค่าใหม่ `AWAITING_PAYMENT` (ไม่อยู่ในรายการที่ลบอัตโนมัติ ตรงมติ M-15)
   - ข้อมูลเดิมที่ `QUOTA_EXCEEDED_BUSINESS_COUNT` ถูกแปลงเป็น `AWAITING_PAYMENT` ใน migration backfill
3. **migration 3 ไฟล์**: Tranche A = 1 ไฟล์ (ตาราง reminder), Tranche B = DDL แล้ว backfill แยกกัน เพื่อ rollback/ตรวจแยกกันได้ (§6)
4. `BusinessPackageSubscription` **คงไว้ ห้าม drop** ติดป้าย deprecated และหยุดเขียนหลัง cutover (Tranche B)

---

## 3. Prisma model (ร่างสำหรับ `schema.prisma`)

```prisma
/// ShopPackage — แพ็กเกจรายร้านธุรกิจ (feature 00098) แทน BusinessPackageSubscription ระดับเจ้าของ
///
/// 🛑 SSOT ของ "ร้านเขียนข้อมูลได้ไหม" ยังเป็น Shop.packageLockedAt (gate เดิมทุกจุดอ่านที่นั่น)
/// `status` ที่นี่เป็นสำเนาที่เขียนใน tx เดียวกับ Shop เสมอ ห้ามเขียนข้ามกัน (stored-flag-vs-owner-truth)
///   ACTIVE            = มีสิทธิ์ใช้ (expiresAt อาจเลยมาแล้วไม่เกิน 1 รอบ cron)
///   LOCKED            = หมดอายุ/ต่อไม่สำเร็จ (Shop ล็อกด้วย RENEWAL_FAILED / OWNER_CANCELLED_PACKAGE → นับ 30 วันแล้วลบ)
///   AWAITING_PAYMENT  = ร้านที่ยังไม่เคยซื้อ / ร้านเกินโควตาตอนย้าย (Shop ล็อกด้วย AWAITING_PAYMENT ไม่ถูกลบอัตโนมัติ M-15)
/// ร้านที่ไม่มีแถวนี้เลย (เช่น เจ้าของยกเลิกก่อนมีฟีเจอร์) ผู้อ่านต้องถือเป็น AWAITING_PAYMENT
model ShopPackage {
  id     String @id @default(uuid())
  shopId String @unique

  status String @default("AWAITING_PAYMENT")

  /// tier: "GROWTH" | "PRO" | "BUSINESS" — NULL ได้เฉพาะ AWAITING_PAYMENT (CHECK)
  tier         String?
  /// ระยะที่ซื้อ 1|3|6|12 เดือน (CHECK) · ราคา/โปรไม่อยู่ที่นี่ อยู่ที่ ShopPackagePeriod (BR-PSB-07)
  periodMonths Int?
  /// วันหมดอายุ = ขอบรอบถัดไป (cron ต่ออายุ + ตัวนับแจ้งเตือนอ่านจากนี่)
  expiresAt          DateTime?
  currentPeriodStart DateTime?
  lastRenewalAt      DateTime?
  /// cohort marker เหมือน BusinessPackageSubscription.activatedAt — ห้ามแตะตอนต่ออายุ/เปลี่ยน tier
  activatedAt        DateTime?
  autoRenew          Boolean   @default(true)

  /// "WALLET" | "APPLE_IAP" — ความหมายเดียวกับ BusinessPackageSubscription.source (00064)
  /// 🛑 APPLE_IAP: ห้าม deductCredit ทุกกรณี — ใช้ isWalletBilled() เหมือนเดิม
  source                     String  @default("WALLET")
  appleOriginalTransactionId String? @unique
  appleProductId             String?
  appleEnvironment           String?

  // ---- ผู้จ่าย (ใช้งานจริง = ฝั่ง consent แล้ว) ----
  /// "SHOP_WALLET" | "MEMBER_WALLET" | NULL (= ไม่มีผู้จ่าย → ต่อไม่ได้ → ล็อก FR-005)
  /// SHOP_WALLET   → หักกระเป๋าของร้านนี้เอง
  /// MEMBER_WALLET → หักกระเป๋า PERSONAL shop ของ payerUserId (getPersonalShop)
  payerType        String?
  /// SetNull ตอน User ถูกลบ: MEMBER_WALLET + payerUserId NULL = "ไม่มีผู้จ่าย" ผู้อ่านต้องถือตามนั้น
  payerUserId      String?
  /// เวลาที่ผู้จ่ายนี้ยินยอม (เลือกตัวเอง = เวลาที่ตั้ง · ย้ายจาก 00008 = เวลา migrate, D-14)
  payerConsentedAt DateTime?

  // ---- ข้อเสนอผู้จ่ายใหม่ที่รอยินยอม (FR-003/004) · ผู้จ่ายเดิมคงเดิมจนกว่าจะยินยอม ----
  pendingPayerUserId        String?
  pendingPayerRequestedById String?
  pendingPayerRequestedAt   DateTime?

  /// trace การย้าย (M-9): id ของ BusinessPackageSubscription ต้นทาง · ไม่ใช่ FK (ตารางต้นทางจะถูกหยุดใช้)
  migratedFromSubscriptionId String?

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  shop             Shop    @relation(fields: [shopId], references: [id], onDelete: Cascade)
  payer            User?   @relation("ShopPackagePayer", fields: [payerUserId], references: [id], onDelete: SetNull)
  pendingPayer     User?   @relation("ShopPackagePendingPayer", fields: [pendingPayerUserId], references: [id], onDelete: SetNull)
  pendingRequestedBy User? @relation("ShopPackagePendingRequestedBy", fields: [pendingPayerRequestedById], references: [id], onDelete: SetNull)

  @@index([status, expiresAt]) // cron ต่ออายุ (ACTIVE & expiresAt<=now) + ตัวสแกนแจ้งเตือน 7 วัน
  @@index([source, status, expiresAt]) // apple-iap-reconcile / กันหยิบใบ APPLE_IAP
  @@index([payerUserId]) // "ร้านที่ฉันเป็นผู้จ่าย" (FR-001/009) + hook ตอนสมาชิกออก/ถอนยินยอม
  @@index([pendingPayerUserId]) // กล่องคำขอยินยอมของฉัน
}

/// ShopPackagePeriod — บรรทัดการซื้อ 1 ร้าน 1 รอบ (ledger ของแพ็กเกจ) · append-only
/// ตอบ FR-005 "รายการหักเงินระบุชื่อร้าน tier ช่วงวันที่" และ BR-PSB-07 (ราคา ณ วันซื้อ)
model ShopPackagePeriod {
  id        String  @id @default(uuid())
  shopId    String
  paymentId String
  /// "PURCHASE" | "RENEWAL" | "UPGRADE" | "REACTIVATE"
  kind      String
  tier      String
  periodMonths Int
  /// ราคา ณ วันซื้อ — โปรส่วนลดรอบยาวในอนาคต = เขียน listPriceBaht/discountBaht ต่างกัน ไม่ต้องแก้โครง
  listPriceBaht Int
  discountBaht  Int @default(0)
  amountBaht    Int // = listPriceBaht - discountBaht = ยอดที่หักจริง (CHECK)
  coversFrom DateTime // ต้นช่วงที่ซื้อ: ต่ออายุ = expiresAt เดิม · จ่ายตอนล็อก/อัปเกรด = เวลาจ่าย
  coversTo   DateTime // = expiresAt ใหม่
  /// 1:1 กับบรรทัดใน WalletTransaction (ledger กระเป๋า) — UNIQUE กัน 1 txn ผูกหลายบรรทัด
  walletTransactionId String @unique
  createdAt DateTime @default(now())

  shop              Shop              @relation(fields: [shopId], references: [id], onDelete: Restrict)
  payment           PackagePayment    @relation(fields: [paymentId], references: [id], onDelete: Restrict)
  walletTransaction WalletTransaction @relation(fields: [walletTransactionId], references: [id], onDelete: Restrict)

  /// 🛑 backstop "หนึ่งร้านถูกหักไม่เกินหนึ่งครั้งต่อรอบ" — cron รันซ้ำ/สองคนจ่ายพร้อมกันชนที่นี่
  @@unique([shopId, coversFrom])
  @@index([paymentId])
  @@index([shopId, createdAt])
}

/// PackagePayment — การจ่าย 1 ครั้ง = หักกระเป๋า 1 ใบ ครอบ N ร้าน (FR-009) · ทั้งหมดหรือไม่เลย (D-16)
/// จ่ายร้านเดียว/ต่ออายุอัตโนมัติ/สลิปผ่านแล้วจ่ายให้ ก็ผ่านตารางนี้ทั้งหมด (N=1) เพื่อให้ ledger หน้าเดียว
/// แถวนี้เกิดใน $transaction เดียวกับการหักเงิน → "มีแถว = จ่ายสำเร็จ" ไม่มีสถานะ PENDING/FAILED
model PackagePayment {
  id String @id @default(uuid())
  /// กุญแจกันกดซ้ำ — คนกด: `u:{userId}:{clientUuid}` · ระบบ: `renew:{shopId}:{expiresAtISO}`, `topup:{topUpRequestId}:{shopId}`
  /// UNIQUE คอลัมน์เดียว (ไม่ใช่ (userId,key)) เพราะงานระบบไม่มี userId และ NULL ใน unique ไม่ชน
  idempotencyKey String @unique
  /// sha256 ของรายการที่ normalize แล้ว (shopId,tier,months,expectedExpiresAt,walletShopId เรียงตาม shopId)
  /// key ซ้ำแต่ hash ต่าง = 409 ไม่ใช่คืนผลเก่า
  requestHash String
  /// "USER" | "AUTO_RENEW" | "TOPUP_AUTOPAY"
  kind        String
  initiatedByUserId String?
  /// กระเป๋าที่ถูกหัก = SellerWallet ของร้านนี้ (PERSONAL shop ของสมาชิก หรือ shop ของร้านใดร้านหนึ่งในชุด · D-17)
  walletShopId String
  /// เจ้าของกระเป๋าส่วนตัว ถ้าหักจาก MEMBER_WALLET (audit) · NULL ถ้าหักกระเป๋าร้าน
  payerUserId  String?
  totalBaht    Int
  createdAt    DateTime @default(now())

  initiatedBy User?  @relation("PackagePaymentInitiator", fields: [initiatedByUserId], references: [id], onDelete: SetNull)
  payer       User?  @relation("PackagePaymentPayer", fields: [payerUserId], references: [id], onDelete: SetNull)
  walletShop  Shop   @relation("PackagePaymentWalletShop", fields: [walletShopId], references: [id], onDelete: Restrict)
  lines       ShopPackagePeriod[]

  @@index([walletShopId, createdAt])
  @@index([initiatedByUserId, createdAt])
}

/// ShopPackageReminder — ledger "ส่งแล้ว" ของแจ้งเตือนแพ็กเกจ · 1 แถว = 1 คน 1 ร้าน 1 ชนิด 1 รอบ (FR-008/BR-PSB-08)
/// 🛑 Tranche A (M-14): ตารางนี้ถูกใช้ก่อน ShopPackage — ตอนนั้น cycleEndsAt = BusinessPackageSubscription.nextRenewalAt
/// (ค่าเดียวกับที่ backfill จะคัดลอกเป็น ShopPackage.expiresAt ภายหลัง ⇒ ledger ต่อเนื่อง ไม่ส่งซ้ำข้ามการย้าย)
/// ตารางนี้ไม่อ้างอิง ShopPackage ด้วย FK เลย จึงสร้างก่อนได้
model ShopPackageReminder {
  id     String @id @default(uuid())
  shopId String
  userId String
  /// "D7" | "D3" | "D1" | "EXPIRED" | "DELETE_D7" | "DELETE_D1" (ก่อนลบ FR-006)
  kind   String
  /// คีย์ของ "รอบ": Tranche A = BusinessPackageSubscription.nextRenewalAt · Tranche B = ShopPackage.expiresAt ณ ตอนส่ง
  /// ต่อ/ซื้อสำเร็จ → ค่าเปลี่ยน → รอบใหม่ → ส่งใหม่ได้ ส่วนรอบเก่าไม่ถูกส่งต่อเอง
  cycleEndsAt DateTime
  /// กระดิ่ง (Notification) สร้างใน tx เดียวกับแถวนี้ — NULL เฉพาะกรณีผู้รับไม่มี user ที่ส่งได้ (ไม่ควรเกิด)
  notificationId String?
  /// push เป็น best-effort หลัง commit: เซ็ตเมื่อพยายามส่ง · ไม่ retry อัตโนมัติรอบ cron ถัดไป (at-most-once)
  pushAttemptedAt DateTime?
  createdAt DateTime @default(now())

  shop         Shop          @relation(fields: [shopId], references: [id], onDelete: Cascade)
  user         User          @relation("UserShopPackageReminders", fields: [userId], references: [id], onDelete: Cascade)
  notification Notification? @relation(fields: [notificationId], references: [id], onDelete: SetNull)

  @@unique([shopId, userId, kind, cycleEndsAt])
  @@index([cycleEndsAt]) // ล้างแถวเก่า / ตรวจย้อนหลัง
}
```

Back-relation ที่ต้องเติม (ไม่มี DDL):

| Model | เพิ่ม | Tranche |
|---|---|---|
| `Shop` | `shopPackageReminders ShopPackageReminder[]` | A |
| `User` | relation `UserShopPackageReminders` | A |
| `Notification` | `shopPackageReminders ShopPackageReminder[]` | A |
| `Shop` | `shopPackage ShopPackage?`, `shopPackagePeriods ShopPackagePeriod[]`, `packagePaymentsAsWallet PackagePayment[] @relation("PackagePaymentWalletShop")` | B |
| `User` | relation ของ `ShopPackagePayer`, `ShopPackagePendingPayer`, `ShopPackagePendingRequestedBy`, `PackagePaymentInitiator`, `PackagePaymentPayer` | B |
| `WalletTransaction` | `shopPackagePeriod ShopPackagePeriod?` | B |

`BusinessPackageSubscription`: ใส่คอมเมนต์ deprecated ว่าอ่านย้อนหลังเท่านั้นหลัง cutover (Tranche B). ห้ามลบ field/model

### 3.1 Diagram ความสัมพันธ์

```mermaid
erDiagram
  Shop ||--o| ShopPackage : "1:1 (BUSINESS เท่านั้น)"
  Shop ||--o{ ShopPackagePeriod : "ledger รายร้าน"
  Shop ||--o| SellerWallet : "1:1 กระเป๋า"
  SellerWallet ||--o{ WalletTransaction : ""
  PackagePayment ||--|{ ShopPackagePeriod : "N ร้าน/ใบจ่าย"
  ShopPackagePeriod ||--|| WalletTransaction : "1:1 บรรทัดหักเงิน"
  PackagePayment }o--|| Shop : "walletShopId (กระเป๋าที่หัก)"
  ShopPackage }o--o| User : "payerUserId / pendingPayerUserId"
  Shop ||--o{ ShopPackageReminder : ""
  User ||--o{ ShopPackageReminder : ""
  ShopPackageReminder }o--o| Notification : "กระดิ่ง"
```

### 3.2 State ของ ShopPackage

```mermaid
stateDiagram-v2
  [*] --> AWAITING_PAYMENT: สร้างร้านธุรกิจใหม่ / ย้ายร้านเกินโควตา
  AWAITING_PAYMENT --> ACTIVE: ซื้อสำเร็จ (unlock Shop)
  ACTIVE --> ACTIVE: ต่ออายุสำเร็จ / อัปเกรด / ซื้อล่วงหน้า (expiresAt เลื่อน)
  ACTIVE --> LOCKED: ครบ expiresAt + ต่อไม่ได้ (ไม่พอ / ไม่มีผู้จ่าย / autoRenew=false)
  LOCKED --> ACTIVE: ชำระและเปิดใช้ / สลิปผ่านแล้วระบบจ่าย (เริ่มนับวันที่จ่าย)
  LOCKED --> [*]: ล็อก > 30 วัน → Shop.deletedAt (M-15)
```

---

## 4. Constraints (SQL ต่อท้าย migration ของแต่ละตาราง · ตารางใหม่ ไม่ต้อง NOT VALID)

Prisma DSL ประกาศ CHECK ไม่ได้ จึงเป็น unmanaged SQL เหมือน `Shop_vertical_check`. ห้าม `db pull` / `migrate dev` กับฐานที่ใช้ร่วมกัน (HR14)

```sql
ALTER TABLE "ShopPackage"
  ADD CONSTRAINT "ShopPackage_status_check" CHECK ("status" IN ('ACTIVE','LOCKED','AWAITING_PAYMENT')),
  ADD CONSTRAINT "ShopPackage_tier_check" CHECK ("tier" IS NULL OR "tier" IN ('GROWTH','PRO','BUSINESS')),
  ADD CONSTRAINT "ShopPackage_period_check" CHECK ("periodMonths" IS NULL OR "periodMonths" IN (1,3,6,12)),
  ADD CONSTRAINT "ShopPackage_source_check" CHECK ("source" IN ('WALLET','APPLE_IAP')),
  -- AWAITING_PAYMENT = ยังไม่มีรอบ · สถานะอื่นต้องมี tier/ระยะ/วันหมดอายุครบ
  ADD CONSTRAINT "ShopPackage_entitlement_check" CHECK (
    ("status" = 'AWAITING_PAYMENT' AND "expiresAt" IS NULL)
    OR ("status" <> 'AWAITING_PAYMENT' AND "tier" IS NOT NULL AND "periodMonths" IS NOT NULL AND "expiresAt" IS NOT NULL)),
  ADD CONSTRAINT "ShopPackage_payer_check" CHECK (
    "payerType" IS NULL OR "payerType" IN ('SHOP_WALLET','MEMBER_WALLET')),
  ADD CONSTRAINT "ShopPackage_payer_shape_check" CHECK ("payerType" IS DISTINCT FROM 'SHOP_WALLET' OR "payerUserId" IS NULL),
  -- ใบ Apple ไม่มีผู้จ่ายจากกระเป๋า และต้องมีรหัสธุรกรรม Apple
  ADD CONSTRAINT "ShopPackage_apple_check" CHECK (
    ("source" = 'WALLET' AND "appleOriginalTransactionId" IS NULL)
    OR ("source" = 'APPLE_IAP' AND "appleOriginalTransactionId" IS NOT NULL AND "payerType" IS NULL)),
  -- ข้อเสนอผู้จ่ายใหม่: ครบสามช่องหรือว่างทั้งสาม
  ADD CONSTRAINT "ShopPackage_pending_check" CHECK (
    ("pendingPayerUserId" IS NULL AND "pendingPayerRequestedById" IS NULL AND "pendingPayerRequestedAt" IS NULL)
    OR ("pendingPayerUserId" IS NOT NULL AND "pendingPayerRequestedAt" IS NOT NULL));
```

หมายเหตุ `pendingPayerRequestedById` เป็น SetNull ได้เมื่อผู้ขอถูกลบ จึงไม่บังคับ NOT NULL ใน CHECK

```sql
ALTER TABLE "ShopPackagePeriod"
  ADD CONSTRAINT "ShopPackagePeriod_kind_check" CHECK ("kind" IN ('PURCHASE','RENEWAL','UPGRADE','REACTIVATE')),
  ADD CONSTRAINT "ShopPackagePeriod_period_check" CHECK ("periodMonths" IN (1,3,6,12)),
  ADD CONSTRAINT "ShopPackagePeriod_tier_check" CHECK ("tier" IN ('GROWTH','PRO','BUSINESS')),
  ADD CONSTRAINT "ShopPackagePeriod_amount_check" CHECK ("listPriceBaht" > 0 AND "discountBaht" >= 0 AND "amountBaht" = "listPriceBaht" - "discountBaht" AND "amountBaht" > 0),
  ADD CONSTRAINT "ShopPackagePeriod_range_check" CHECK ("coversTo" > "coversFrom");

ALTER TABLE "PackagePayment"
  ADD CONSTRAINT "PackagePayment_kind_check" CHECK ("kind" IN ('USER','AUTO_RENEW','TOPUP_AUTOPAY')),
  ADD CONSTRAINT "PackagePayment_total_check" CHECK ("totalBaht" > 0);

-- Tranche A
ALTER TABLE "ShopPackageReminder"
  ADD CONSTRAINT "ShopPackageReminder_kind_check" CHECK ("kind" IN ('D7','D3','D1','EXPIRED','DELETE_D7','DELETE_D1'));
```

ข้อที่ **DB บังคับไม่ได้** ต้องบังคับที่ service และมีเทสแดงคุม (convention: rule-must-be-enforced-not-described):

| กฎ | ที่บังคับ | เหตุที่ DB ทำไม่ได้ |
|---|---|---|
| `sum(lines.amountBaht) = PackagePayment.totalBaht` | service ใน tx เดียว + query ตรวจใน §6.4 | ไม่ใช้ trigger ในโครงการ |
| ผู้จ่าย MEMBER_WALLET ต้องเป็นสมาชิกปัจจุบันและยินยอม | ตรวจซ้ำตอนหักเงินทุกครั้ง (ไม่เชื่อค่าเก่า/หน้าจอ) | FK ผสม `(shopId, payerUserId)` → `ShopMember` Prisma ประกาศไม่ได้ และ `ON DELETE SET NULL (col)` เป็น SQL ที่ Prisma ไม่รู้จัก ทำ drift |
| ผู้จ่ายเป็น "เจ้าของหรือผู้จ่ายของทุกร้านในชุด" (BR-PSB-09) | `ShopMember.role=OWNER` หรือ `payerUserId` ตรวจซ้ำทุกร้านตอนยืนยัน | cross-table |
| แพ็กเกจมีเฉพาะร้าน `kind='BUSINESS'` | service | CHECK ข้ามตารางไม่ได้ |
| `Shop.packageLockedAt` สอดคล้อง `ShopPackage.status` | เขียนใน tx เดียว + query ตรวจ §6.4 | สำเนา 2 ที่ |
| ผู้ดูแลไม่เกินโควตา tier ของ**ร้านนั้น** | `reconcile...` เวอร์ชันรายร้าน | ข้ามตาราง |

---

## 5. Indexes (สรุปพร้อมเหตุผล)

| ตาราง | Index | ใช้กับ |
|---|---|---|
| ShopPackage | `shopId` unique | อ่านแพ็กเกจของร้าน (layout/ป้ายทุกหน้า = 1 lookup ตาม unique) |
| ShopPackage | `(status, expiresAt)` | cron: `ACTIVE AND expiresAt <= now`; ตัวสแกนแจ้งเตือน `expiresAt <= now+7d` |
| ShopPackage | `(source, status, expiresAt)` | กันหยิบใบ Apple + `apple-iap-reconcile` |
| ShopPackage | `payerUserId`, `pendingPayerUserId` | หน้ารวมร้านของฉัน (เจ้าของ OR ผู้จ่าย) · กล่องรอยินยอม · hook ตอนสมาชิกออก |
| ShopPackage | `appleOriginalTransactionId` unique | จับคู่ webhook (ย้ายมาจากตารางเดิม) |
| ShopPackagePeriod | `(shopId, coversFrom)` unique | กันหักซ้ำต่อรอบ + ประวัติเรียงเวลา |
| ShopPackagePeriod | `walletTransactionId` unique | 1:1 กับบรรทัดกระเป๋า |
| ShopPackagePeriod | `paymentId`, `(shopId, createdAt)` | ดึงบรรทัดตามใบจ่าย / ประวัติของร้าน |
| PackagePayment | `idempotencyKey` unique | กันกดซ้ำ |
| PackagePayment | `(walletShopId, createdAt)`, `(initiatedByUserId, createdAt)` | ประวัติของกระเป๋า/ของผู้กด |
| ShopPackageReminder | `(shopId, userId, kind, cycleEndsAt)` unique | กันส่งซ้ำ + ใช้เป็น index ของ `ON CONFLICT` |
| ShopPackageReminder | `cycleEndsAt` | ล้างแถวเก่า |

ไม่เพิ่ม index บน `WalletTransaction.refId`. การหา "บรรทัดทั้งหมดของใบจ่าย" ไปทาง `ShopPackagePeriod.paymentId`

---

## 6. Migration plan

ส่งเป็น 2 ก้อนตามมติ M-14 (§9): Tranche A ต้องขึ้น prod ก่อน 2026-12-23 และอยู่บนแพ็กเกจระดับเจ้าของเดิม

### 6.0 ข้อกำหนดก่อนลงมือ (ไม่ใช่งานของเอกสารนี้ แต่ต้องทำตามเมื่อถึงเวลา)

- สร้างไฟล์ด้วย `prisma migrate dev --create-only` โดย**ปักหมุด URL localhost ในคำสั่งตรง ๆ** (HR14, ห้ามชี้ฐานร่วม/prod) แล้วเติม CHECK ด้วยมือ
- ตรวจชื่อ timestamp ไม่ชนกับ migration จาก branch อื่นก่อน (เลขล่าสุดใน repo นี้คือ `20261018120000_...`)
- ก่อน push main ต้องบอก user 3 ข้อตาม HR15 ทุกครั้ง (ทั้ง Tranche A และ B): prod ไม่ต้องสั่ง · local ต้อง apply เอง · migrate ล้ม = deploy ไม่ขึ้น
- sync `docs/SRS.md` (data model/enum/reason) ก่อน merge (HR11)

### 6.1 Tranche A — `20261204100000_shop_package_reminder` (DDL ล้วน, ตารางเดียว)

- `CREATE TABLE "ShopPackageReminder"` + unique `(shopId, userId, kind, cycleEndsAt)` + index `cycleEndsAt` + FK (Shop cascade, User cascade, Notification set null) + CHECK `ShopPackageReminder_kind_check`
- ไม่แตะแถวใดของตารางเดิม ไม่มี backfill ตารางว่าง ไม่มี lock ยาว ปลอดภัยต่อ prod
- ตารางนี้ไม่มี FK ไป `ShopPackage` / `BusinessPackageSubscription` จึงอิสระจาก Tranche B ทั้งหมด
- การใช้งานใน Tranche A: cron อ่าน `BusinessPackageSubscription` (ระดับเจ้าของเดิม) หาร้านธุรกิจของเจ้าของที่ `status='ACTIVE'` และ `nextRenewalAt` เหลือ 7/3/1 วัน แล้วเขียน ledger ด้วย `cycleEndsAt = BusinessPackageSubscription.nextRenewalAt`. ตอนหมดอายุ (ล็อก `LOCKED_RENEWAL_FAILED`) ส่ง `EXPIRED` และก่อนลบส่ง `DELETE_D7` / `DELETE_D1` โดยอ้าง `cycleEndsAt` เดิม (ค่า `nextRenewalAt` ที่ cron restore ตอนล็อก ดู `renewOrLockBusinessPackage`) ผู้รับ = เจ้าของทุกคนของร้าน (`ShopMember.role=OWNER`) + เจ้าของหลัก (`Shop.userId`); ยังไม่มี "ผู้จ่าย" ใน Tranche A
- ข้อควรระวัง: แจ้งเตือนต่อ**ร้าน** แต่ `cycleEndsAt` อยู่ที่ระดับเจ้าของ ร้านทุกร้านของเจ้าของเดียวกันจึงใช้ `cycleEndsAt` ค่าเดียวกัน ไม่เป็นปัญหาต่อ unique เพราะมี `shopId` อยู่ในคีย์
- ต่อเนื่องไป Tranche B: backfill คัดลอก `nextRenewalAt` เป็น `ShopPackage.expiresAt` เป๊ะ (ร้าน ACTIVE) ⇒ ledger แถวที่ส่งไปแล้วยังตรงกับรอบเดียวกัน ไม่ส่งซ้ำข้ามการย้าย. ข้อยกเว้น: ร้านที่ล็อกอยู่ใช้ `LEAST(nextRenewalAt, packageLockedAt)` (§6.3) ค่า `cycleEndsAt` ของ `EXPIRED`/`DELETE_*` ที่ส่งไปแล้วอาจไม่ตรง จึงอาจส่งซ้ำได้ 1 ครั้งต่อร้านที่ล็อกอยู่ตอนย้าย (ดู R-10)
- Rollback Tranche A: revert โค้ด cron แจ้งเตือน (ตารางเปล่าไม่มีผลต่อระบบอื่น) · `DROP TABLE "ShopPackageReminder"` เฉพาะเมื่อ Controller สั่งชัดเท่านั้น

### 6.2 Tranche B migration 1 — `20261204100100_shop_package_tables` (DDL ล้วน)

`CREATE TABLE` 3 ตาราง (`ShopPackage`, `ShopPackagePeriod`, `PackagePayment`) + unique/index + FK + CHECK ใน §4. ไม่แตะแถวใดของตารางเดิม ปลอดภัยต่อ prod ที่มีลูกค้า (ตารางว่าง ไม่มี lock ยาว). ตัวเลขเวลาใน migration ที่ออกจริงต้องหลัง Tranche A

### 6.3 Tranche B migration 2 — `20261204100200_shop_package_backfill` (ข้อมูล, idempotent)

กฎ: อ่านจาก `BusinessPackageSubscription` (ไม่แก้) · ร้านเป้าหมาย = `kind='BUSINESS' AND deletedAt IS NULL AND purgedAt IS NULL AND userId = sub.ownerId` (นิยามเดียวกับโค้ดเดิมที่ใช้ `Shop.userId` เป็นเจ้าของหลัก) · `ON CONFLICT ("shopId") DO NOTHING` รันซ้ำได้

```sql
-- (ก) ใบ WALLET → ทุกร้านธุรกิจของเจ้าของ (M-9 / FR-007)
INSERT INTO "ShopPackage" (
  "id","shopId","status","tier","periodMonths","expiresAt","currentPeriodStart","lastRenewalAt","activatedAt",
  "autoRenew","source","payerType","payerUserId","payerConsentedAt","migratedFromSubscriptionId","createdAt","updatedAt")
SELECT gen_random_uuid()::text, sh."id",
  CASE WHEN sh."packageLockReason" = 'QUOTA_EXCEEDED_BUSINESS_COUNT' THEN 'AWAITING_PAYMENT'
       WHEN sh."packageLockReason" IN ('RENEWAL_FAILED','OWNER_CANCELLED_PACKAGE') THEN 'LOCKED'
       ELSE 'ACTIVE' END,
  CASE WHEN sh."packageLockReason" = 'QUOTA_EXCEEDED_BUSINESS_COUNT' THEN NULL ELSE sub."tier" END,
  CASE WHEN sh."packageLockReason" = 'QUOTA_EXCEEDED_BUSINESS_COUNT' THEN NULL ELSE 1 END,
  CASE WHEN sh."packageLockReason" = 'QUOTA_EXCEEDED_BUSINESS_COUNT' THEN NULL
       WHEN sh."packageLockReason" IN ('RENEWAL_FAILED','OWNER_CANCELLED_PACKAGE')
            THEN LEAST(sub."nextRenewalAt", sh."packageLockedAt")   -- ร้านที่ล็อกอยู่ ไม่ให้สิทธิ์ใหม่
       ELSE sub."nextRenewalAt" END,                                -- = วันหมดอายุเดิมเป๊ะ ห้ามเร็วขึ้น
  sub."currentPeriodStart", sub."lastRenewalAt", sub."activatedAt",
  true, 'WALLET', 'MEMBER_WALLET', sub."ownerId", now(),            -- ผู้จ่าย = เจ้าของหลัก ไม่ต้องขอยินยอม (D-14)
  sub."id", now(), now()
FROM "BusinessPackageSubscription" sub
JOIN "Shop" sh ON sh."userId" = sub."ownerId" AND sh."kind" = 'BUSINESS'
              AND sh."deletedAt" IS NULL AND sh."purgedAt" IS NULL
WHERE sub."source" = 'WALLET'
ON CONFLICT ("shopId") DO NOTHING;

-- (ข) ใบ Apple → ร้านเดียว (D-9): ร้านที่ไม่ใช่เกินโควตาก่อน แล้วเก่าสุด
INSERT INTO "ShopPackage" (... คอลัมน์เดียวกับ (ก) + "appleOriginalTransactionId","appleProductId","appleEnvironment")
SELECT gen_random_uuid()::text, sh."id",
  /* status/tier/expiresAt ใช้ CASE เดียวกับ (ก) */ ...,
  'APPLE_IAP', NULL, NULL, NULL,                                    -- Apple เก็บเงินเอง ไม่มีผู้จ่ายจากกระเป๋า
  sub."appleOriginalTransactionId", sub."appleProductId", sub."appleEnvironment", sub."id", now(), now()
FROM "BusinessPackageSubscription" sub
JOIN LATERAL (
  SELECT s.* FROM "Shop" s
  WHERE s."userId" = sub."ownerId" AND s."kind" = 'BUSINESS' AND s."deletedAt" IS NULL AND s."purgedAt" IS NULL
  ORDER BY (s."packageLockReason" IS NOT DISTINCT FROM 'QUOTA_EXCEEDED_BUSINESS_COUNT') ASC, s."createdAt" ASC
  LIMIT 1) sh ON true
WHERE sub."source" = 'APPLE_IAP'
ON CONFLICT DO NOTHING;

-- (ค) ค่า reason เดิมที่ตายแล้ว → ค่าใหม่ (คง packageLockedAt เดิม)
UPDATE "Shop" SET "packageLockReason" = 'AWAITING_PAYMENT'
WHERE "kind" = 'BUSINESS' AND "packageLockReason" = 'QUOTA_EXCEEDED_BUSINESS_COUNT';
```

(ข) ย่อ CASE ไว้เพื่ออ่านง่าย ตอนเขียนจริงให้ใช้ CTE ร่วมกับ (ก) เพื่อไม่ให้ตรรกะ status สองสำเนาคลาดเคลื่อน

ที่ตั้งใจ:
- ร้าน `ACTIVE` ไม่ถูกแตะที่ Shop เลย (ไม่เปลี่ยนล็อก)
- ร้านที่ล็อกอยู่คง `packageLockedAt` เดิม ดังนั้นการนับ 30 วันก่อนลบต่อเนื่อง (ใช้ `autoSoftDeleteLapsedShops` ได้ตรง ๆ ตามเดิม)
- ร้านที่ `QUOTA_EXCEEDED_ADMIN_COUNT` (ล็อกเพราะผู้ดูแลเกิน) ได้ `ACTIVE` และคงล็อกเดิมตามแกนผู้ดูแล ซึ่งเป็นเรื่องคนละแกนกับการจ่ายเงิน
- ไม่มีการสร้าง `ShopPackagePeriod` ย้อนหลัง เพราะไม่มีข้อมูลยอดรอบเก่าที่เชื่อถือได้ (เทียบ `lastRenewalAt` ไม่ได้บอกยอด)
- ร้านของเจ้าของที่ไม่มี subscription row (ยกเลิกไปแล้ว) **ไม่ได้แถว** ผู้อ่านถือเป็น `AWAITING_PAYMENT` (R-3) แต่ถ้ายังล็อกด้วย `OWNER_CANCELLED_PACKAGE` อยู่ ก็ยังเข้าเส้นลบตาม M-15

### 6.4 ลำดับ deploy และ verification

1. Tranche A: merge migration + โค้ดแจ้งเตือนบนแพ็กเกจเดิม ก่อน 2026-12-23
2. Tranche B: merge migration 2 ไฟล์ + โค้ดใหม่ใน PR เดียว (push main = `migrate deploy` + build พร้อมกัน, HR15)
3. ช่วงคาบเกี่ยว: instance เก่าอาจยังอ่าน/เขียน `BusinessPackageSubscription` อยู่ไม่กี่นาที ตารางเดิมจึงต้องไม่ถูกแตะ. ความเสี่ยงคือ Apple webhook หรือ cron เขียนตารางเดิมหลัง snapshot (R-4) แก้ด้วยสคริปต์ reconcile หลัง deploy (ข้อ ง)
4. หลัง cutover: โค้ดใหม่ไม่เขียน `BusinessPackageSubscription` อีก

Verification (รันได้ทั้งก่อนและหลัง · read-only):

```sql
-- ก) ไม่มีร้านไหนหมดเร็วกว่าเดิม (ต้อง 0 แถว) — เฉพาะร้านที่ไม่ได้ล็อก/รอชำระ
SELECT sp."shopId", sub."nextRenewalAt" AS old_exp, sp."expiresAt" AS new_exp
FROM "ShopPackage" sp JOIN "BusinessPackageSubscription" sub ON sub."id" = sp."migratedFromSubscriptionId"
WHERE sp."status" = 'ACTIVE' AND sp."expiresAt" < sub."nextRenewalAt";

-- ข) ร้านธุรกิจที่ไม่ถูกลบของเจ้าของที่มีใบ WALLET ต้องมีแถวครบ (ต้อง 0 แถว)
SELECT sh."id" FROM "Shop" sh JOIN "BusinessPackageSubscription" sub ON sub."ownerId" = sh."userId" AND sub."source" = 'WALLET'
LEFT JOIN "ShopPackage" sp ON sp."shopId" = sh."id"
WHERE sh."kind" = 'BUSINESS' AND sh."deletedAt" IS NULL AND sh."purgedAt" IS NULL AND sp."id" IS NULL;

-- ค) status ของ ShopPackage ต้องตรงกับ Shop lock (ต้อง 0 แถว) — ใช้เป็น health check รายวันหลัง cutover ด้วย
SELECT sp."shopId", sp."status", sh."packageLockedAt", sh."packageLockReason"
FROM "ShopPackage" sp JOIN "Shop" sh ON sh."id" = sp."shopId"
WHERE (sp."status" = 'ACTIVE' AND sh."packageLockReason" IN ('RENEWAL_FAILED','OWNER_CANCELLED_PACKAGE','AWAITING_PAYMENT'))
   OR (sp."status" = 'LOCKED' AND sh."packageLockedAt" IS NULL)
   OR (sp."status" = 'AWAITING_PAYMENT' AND sh."packageLockReason" IS DISTINCT FROM 'AWAITING_PAYMENT');

-- ง) ใบจ่ายที่ยอดรวมไม่ตรงบรรทัด (ต้อง 0 แถว)
SELECT p."id" FROM "PackagePayment" p JOIN "ShopPackagePeriod" l ON l."paymentId" = p."id"
GROUP BY p."id", p."totalBaht" HAVING SUM(l."amountBaht") <> p."totalBaht";
```

สคริปต์ reconcile หลัง cutover (ทำครั้งเดียว): `UPDATE "ShopPackage" sp SET "expiresAt" = GREATEST(sp."expiresAt", sub."nextRenewalAt") ... WHERE sp."migratedFromSubscriptionId" = sub."id" AND sp."status"='ACTIVE'` เพื่อรับของที่ตารางเดิมขยับในช่วงคาบเกี่ยว (ขยับขึ้นอย่างเดียว ไม่ลดวันหมดอายุ)

---

## 7. Query impact

### 7.1 Flow สำคัญ

**จ่ายหลายร้าน (FR-009)** (Tranche B) — tx เดียวทั้งหมด:

```mermaid
sequenceDiagram
  participant C as Client
  participant S as package-payment.service
  participant DB as Postgres
  C->>S: pay(idempotencyKey, lines[{shopId,tier,months,expectedExpiresAt}], walletShopId)
  S->>S: ตรวจซ้ำทุกร้าน: เป็นเจ้าของ/ผู้จ่าย, ยินยอม, ผู้ดูแลไม่เกินโควตา tier ใหม่
  S->>DB: BEGIN
  S->>DB: INSERT PackagePayment ON CONFLICT (idempotencyKey) DO NOTHING
  alt ชน key เดิม
    S->>DB: อ่านใบเดิม เทียบ requestHash (ต่าง = 409) → คืนผลเดิม ไม่หักซ้ำ
  else ใบใหม่
    S->>DB: ล็อกแถว ShopPackage เรียง shopId ASC (กัน deadlock)
    loop ทุกร้านเรียง shopId
      S->>DB: CAS: UPDATE ShopPackage WHERE shopId AND expiresAt = expectedExpiresAt (count=0 → ROLLBACK ทั้งใบ STALE)
      S->>DB: deductCredit(walletShopId, amount, refId=paymentId, reason=BUSINESS_PACKAGE_SUBSCRIPTION)
      S->>DB: INSERT ShopPackagePeriod (walletTransactionId)
      S->>DB: ร้านที่ล็อก: UPDATE Shop คืน packageLockedAt=NULL, ShopPackage.status=ACTIVE
    end
  end
  S->>DB: COMMIT (INSUFFICIENT_CREDIT ที่บรรทัดไหน = ROLLBACK ทั้งใบ ไม่มีร้านไหนถูกหัก · D-16)
```

- ใช้ `createMany({skipDuplicates:true})` หรือ `ON CONFLICT DO NOTHING` ไม่ใช่ insert-then-catch เพื่อไม่ให้ Postgres log ERROR ทุกครั้งที่กดซ้ำ (convention insert-then-catch-logs-every-error)
- ก่อนหักให้ตรวจ `SUM(amount) <= balance` เพื่อตอบ "ขาดอีก X บาท" แบบไม่ต้องรอ exception
- CAS ด้วย `expiresAt` ที่หน้าจอเห็น + unique `(shopId, coversFrom)` = สองคนจ่ายร้านเดียวกันพร้อมกันได้แค่คนเดียว อีกคน rollback ทั้งใบ ไม่หักเงิน

**Cron ต่ออายุ (FR-005)** (Tranche B): query `ShopPackage WHERE source='WALLET' AND status='ACTIVE' AND autoRenew AND expiresAt<=now` (index `(source,status,expiresAt)`) แล้วทำ `PackagePayment` ทีละร้าน (key `renew:{shopId}:{expiresAtISO}`) ร้านที่ autoRenew=false หรือไม่มีผู้จ่าย/ไม่ยินยอม/ไม่พอ → ล็อกเฉพาะร้านนั้น (error ของร้านหนึ่งไม่ล้มร้านอื่น เหมือน per-owner isolation เดิม)

**แจ้งเตือน (FR-008)** (Tranche A บนแพ็กเกจเดิม, Tranche B บน `ShopPackage`): สแกนแพ็กเกจที่ `expiresAt` (หรือ `nextRenewalAt` ใน Tranche A) <= now+7d → หาผู้รับ (`ShopMember.role=OWNER` ∪ ผู้จ่าย ใน Tranche B) → ต่อคน ต่อ kind ที่ถึงเกณฑ์: tx `INSERT ShopPackageReminder ON CONFLICT DO NOTHING RETURNING` → ถ้าได้แถว สร้าง `Notification` (kind `package_expiry`, `refId = shopId`) ใน tx เดียว (**กระดิ่ง exactly-once**) → หลัง commit ค่อยส่ง push แล้วเซ็ต `pushAttemptedAt` (**push at-most-once** ถ้าล้มหลัง commit ก็ไม่ส่งซ้ำ)

**อ่านสถานะแพ็กเกจรายร้าน (ป้ายทุกหน้า)** (Tranche B): layout โหลด `Shop` อยู่แล้ว เพิ่ม relation `shopPackage` 1 ตัวใน select เดียวกัน (lookup ด้วย unique key) ถ้าห่อ `unstable_cache` ต้องเปลี่ยน cache key เพราะรูปค่าเปลี่ยน (memory: unstable_cache key on shape change)

### 7.2 จุดโค้ดที่ต้องเปลี่ยน (พบจาก grep `businessPackageSubscription`)

`business-package.service.ts` (เขียนใหม่เป็นรายร้าน), `business-shop.service.ts` (สร้างร้าน: ตัดตรวจโควตาจำนวนธุรกิจ, สร้าง ShopPackage AWAITING_PAYMENT + ล็อก reason ใหม่ใน tx เดียว), `shop-member.service.ts` และ `invite-link.service.ts` (โควตาผู้ดูแลอ่านจาก tier ของ**ร้าน**; ตอนสมาชิกออก/ถูกถอด ล้าง `payerUserId` และ pending), `business-overview.service.ts`, `apple-iap.service.ts` และ `apple-iap-reconcile` (จับคู่ด้วย `ShopPackage.appleOriginalTransactionId`), `line-report-send.service.ts`, หน้า `seller/business/[shopId]/invites`, `seller/admins`, `admin/subscriptions`, cron `business-package-lifecycle`, ชุดเทสที่ seed `businessPackageSubscription` (6 ไฟล์ใน `services/__tests__`). `reconcileBusinessLocksAfterQuotaChange` ต้องเหลือเฉพาะแกนผู้ดูแลรายร้าน และห้ามปลดล็อกร้าน `AWAITING_PAYMENT`. การเปลี่ยนตั้งผู้จ่าย/ถอนยินยอม/ย้ายความเป็นเจ้าของ (`transferShopOwnership`)/`deleteAccount` ต้องไปแตะ payer ด้วย

Tranche A แตะเฉพาะ: cron `business-package-lifecycle` (เพิ่มเฟสแจ้งเตือน), service แจ้งเตือนใหม่ที่เขียน `ShopPackageReminder` + `Notification`, และ push (`lib/expo-push`)

### 7.3 ตัวอย่าง query (ไม่ select * บนข้อมูลอ่อนไหว)

```ts
prisma.shopPackage.findMany({
  where: { status: 'ACTIVE', source: 'WALLET', autoRenew: true, expiresAt: { lte: new Date() } },
  select: { id: true, shopId: true, tier: true, periodMonths: true, expiresAt: true, payerType: true, payerUserId: true },
})
```

---

## 8. Rollback notes

| ขั้น | วิธี | ข้อควรระวัง |
|---|---|---|
| Tranche A | revert โค้ดแจ้งเตือน · ตาราง `ShopPackageReminder` ค้างไว้ได้ไม่มีผล | `DROP TABLE` เฉพาะเมื่อ Controller สั่งชัดเจน แจ้งเตือนที่ส่งไปแล้วถอนคืนไม่ได้ |
| Tranche B ก่อน cutover (ยังไม่มีใครซื้อ/ต่ออายุผ่านระบบใหม่) | revert โค้ด · `BusinessPackageSubscription` ยังครบ ใช้ต่อได้ทันที | `UPDATE "Shop" SET "packageLockReason"='QUOTA_EXCEEDED_BUSINESS_COUNT' WHERE "packageLockReason"='AWAITING_PAYMENT' AND "id" IN (SELECT "shopId" FROM "ShopPackage" WHERE "migratedFromSubscriptionId" IS NOT NULL AND "status"='AWAITING_PAYMENT')`. ร้านสร้างใหม่หลัง cutover ที่เป็น AWAITING_PAYMENT ไม่อยู่ในเงื่อนไขนี้ ต้องจัดการมือ |
| Tranche B หลัง cutover (มี `PackagePayment` แล้ว) | **rollback โค้ดอย่างเดียวไม่พอ** ตารางเดิมไม่รู้เรื่องการซื้อหลายเดือน ผู้ซื้อ 12 เดือนจะถูกล็อกตอนครบ `nextRenewalAt` เดิม ต้องมีสคริปต์ reverse-sync: `nextRenewalAt = MAX(expiresAt)` ต่อเจ้าของ และยอมรับว่าความละเอียดรายร้านหาย ให้ Controller ตัดสินก่อนเสมอ |
| DDL ของ Tranche B | `DROP TABLE` ทั้ง 3 ตาราง **ต้องมีคำสั่ง Controller ชัดเจนเท่านั้น** (ห้าม drop เอง) และต้อง dump ข้อมูลเก็บก่อน เพราะ `PackagePayment` / `ShopPackagePeriod` เป็นหลักฐานทางการเงิน |
| drop `BusinessPackageSubscription` | **ไม่ทำในรอบนี้** แยก migration ภายหลังเมื่อมีคำสั่งชัดเจน และหลังพ้นรอบบิลเต็มอย่างน้อย 1 รอบ |

---

## 9. Risks / Open questions

> **มติที่ user ตัดสินแล้ว 2026-12-04 (ไม่ต้องถามซ้ำ):**
> - **M-14 แบ่งส่ง 2 ก้อน.** **Tranche A** = แจ้งเตือน 7/3/1 วัน + หมดอายุแล้ว + ก่อนลบ บนแพ็กเกจระดับเจ้าของ**เดิม** ขึ้น prod ก่อน **2026-12-23** ใช้ตาราง `ShopPackageReminder` ตารางเดียว โดยกำหนด `cycleEndsAt = BusinessPackageSubscription.nextRenewalAt`. **Tranche B** = `ShopPackage` / `ShopPackagePeriod` / `PackagePayment` + backfill ตามมาทีหลัง (§6)
> - **M-15 ล็อกเกิน 30 วัน (เหตุใดก็ตามหลังเคยจ่ายแล้ว) → soft-delete;** `AWAITING_PAYMENT` **ไม่ถูกลบอัตโนมัติเด็ดขาด** (ตอบ Open question 7: ร้านที่ไม่เคยซื้อค้างได้ตลอด). ผลต่อ schema: ค่า reason ที่เข้าเส้นลบ = `RENEWAL_FAILED`, `OWNER_CANCELLED_PACKAGE` ตามเดิม และต้องไม่เพิ่ม `AWAITING_PAYMENT` เข้า `GRACE_ELIGIBLE_LOCK_REASONS`. ต้องยืนยันตอนลงโค้ดว่าทุกทางที่ทำให้ร้าน "เคยจ่ายแล้วถูกล็อก" ได้ reason อยู่ในรายการนั้น (เช่น ผู้ดูแลเกินโควตา `QUOTA_EXCEEDED_ADMIN_COUNT` ไม่เข้าเส้นลบ ตามเดิม) และ query ลบอัตโนมัติควรกรองเพิ่มด้วย `NOT EXISTS`/ไม่ใช่ `AWAITING_PAYMENT` เป็นชั้นสอง
> - **M-16 ไม่กันเงินในกระเป๋า (no wallet reservation)** ⇒ **R-7 ปิดแล้ว** ไม่ต้องเปลี่ยนโครง `SellerWallet` พึ่งแจ้งเตือนล่วงหน้าอย่างเดียว

**Risks**

- **R-1 สำเนา status ผิดฝั่ง.** `ShopPackage.status` กับ `Shop.packageLockedAt` เป็นข้อมูลสองที่ ถ้าเขียนแยก tx จะเพี้ยนแล้วร้านถูกล็อก/ปลดผิด. ลดด้วย tx เดียว, helper เดียว (`setShopPackageState`) และ health query §6.4 ค
- **R-2 "ผู้จ่ายต้องเป็นสมาชิก" บังคับที่ app เท่านั้น.** ทุกเส้นที่ทำให้คนหลุดจากร้าน (ถอด, ออกเอง, โอนเจ้าของ, ลบบัญชี) ต้องล้าง payer, ไม่งั้นรอบถัดไปหักกระเป๋าคนที่ไม่ได้อยู่ร้านแล้ว. ตอนหักเงินต้องตรวจสมาชิก+ยินยอมซ้ำเสมอ (ชั้นสอง)
- **R-3 ร้านของเจ้าของที่ไม่มี subscription row.** (ยกเลิกไปแล้ว, ล็อก `OWNER_CANCELLED_PACKAGE` อยู่ใน 30 วัน) ไม่ได้ ShopPackage จากการย้าย. ถ้าผู้อ่านบางจุดสมมติว่า "ร้านธุรกิจมีแถวเสมอ" จะพัง. ต้องมีเทสร้านไม่มีแถว
- **R-4 ช่วงคาบเกี่ยวตอน deploy Tranche B.** snapshot ตอน migrate กับ instance เก่าที่ยังเขียนตารางเดิม (Apple webhook ต่ออายุ, cron) อาจคลาด. ลดด้วย reconcile ครั้งเดียวที่ขยับขึ้นอย่างเดียว (§6.4) และรัน deploy นอกชั่วโมง cron
- **R-5 ราคาต่อร้านทำให้ยอดต่ออายุรอบแรกพุ่ง** (6 ร้าน Business = 7,794). เสี่ยงล็อกพร้อมกันหลายร้านที่ผู้จ่ายเป็นกระเป๋าเดียวกัน. ไม่ใช่ปัญหา DB แต่ผูกกับ D-15. ต้องตรวจให้แจ้ง 7 วันก่อนส่งจริง
- **R-6 ระยะเป็นเดือนปฏิทินแทน 30 วันเดิม.** ต้องนิยามการบวกเดือนปลายเดือน (31 ม.ค. + 1 เดือน) และลอย drift (ไม่มี anchor). ขอเสนอ: `addMonths` แบบ clamp วันสิ้นเดือน ยอมรับ drift. ถ้าต้องไม่ drift ต้องเพิ่มคอลัมน์ `anchorAt`
- ~~**R-7 กระเป๋าร้านถูกหักค่า SMS/AI ก่อนถึงรอบ**~~ **ปิดแล้วด้วย M-16** (ไม่ทำ reservation)
- **R-8 ledger เงิน onDelete Restrict.** เทส/สคริปต์ที่ลบ Shop จริงจะลบไม่ได้ (เหมือน Order) ต้อง scope เทสด้วย id ตาม HR13
- **R-9 push/กระดิ่งในแอป iOS.** `Notification` ตารางเดียวกับที่แอปอ่าน ถ้า `body` ใส่ราคาแล้วแอป iOS แสดง อาจชน App Store 3.1.1 (D-18). เสนอให้ `Notification.body` ไม่มีราคา/ปุ่มจ่าย ส่วนราคาไปอยู่ป้ายเว็บ. ต้องตรวจว่าแอปรองรับ kind `package_expiry` โดยไม่พัง (type เดิมเป็น union). **ต้องตัดสินก่อน Tranche A** เพราะ Tranche A ส่ง Notification จริงก่อน 2026-12-23
- **R-10 (ใหม่) ledger ข้ามจาก Tranche A ไป B.** Tranche A ผูก `cycleEndsAt` กับ `nextRenewalAt` ระดับเจ้าของ. ร้านที่ล็อกอยู่ตอนย้ายใช้ `expiresAt = LEAST(nextRenewalAt, packageLockedAt)` ค่าไม่ตรง `cycleEndsAt` เดิม แจ้งเตือน `EXPIRED`/`DELETE_*` อาจถูกส่งซ้ำ 1 ครั้งต่อร้าน. ลดได้โดย Tranche B เก็บ `cycleEndsAt` เดิมสำหรับร้านที่ล็อกอยู่ หรือให้ตัวแจ้งเตือนเทียบ ledger ด้วย `shopId+userId+kind` ภายใน 35 วันล่าสุด
- **R-11 (ใหม่) Tranche A แจ้งเตือนต่อ "ร้าน" บนแพ็กเกจระดับเจ้าของ.** ร้านที่ถูกลบ/ล็อกเพราะโควตา (`QUOTA_EXCEEDED_*`) ต้องไม่ถูกนับเป็นผู้รับแจ้ง "ใกล้หมด" มิฉะนั้นข้อความทำให้สับสน ต้องกรอง `packageLockedAt IS NULL` สำหรับ D7/D3/D1

**Open questions (ที่ยังเหลือ)**

1. ร้านที่ล็อกอยู่ตอนย้าย ให้ `expiresAt = LEAST(nextRenewalAt, packageLockedAt)` ตามร่างนี้ใช่ไหม หรือใช้ `nextRenewalAt` ตรง ๆ (ตัวหลังทำให้ร้านที่ล็อกมี expiresAt ในอนาคต ซึ่งขัดกัน)
2. เจ้าของที่ถือใบ Apple และมีร้านอื่นนอกจากร้านที่ผูก: ร้านอื่นไม่ได้แถว (ตามข้อความ "Apple row → single shop") ร้านเหล่านั้นถ้าล็อกอยู่จะนับต่อจนลบตาม M-15 จะให้เป็นอย่างนี้หรือให้ได้แถว WALLET ที่จ่ายเปิดได้
3. ผู้เรียก "ชำระและเปิดใช้" ที่เป็นเจ้าของแต่ไม่ใช่ผู้จ่าย ใช้กระเป๋าตัวเองได้เสมอตาม D-17 ใช่ไหม และการหักครั้งนั้นเปลี่ยนผู้จ่ายประจำของร้านหรือไม่ (ร่างนี้: ไม่เปลี่ยน)
4. ถ้า cron ล่ม/ถูกเลื่อนจนข้ามหลาย threshold (เหลือ 2 วันแล้วยังไม่เคยส่ง D7/D3): ร่างนี้ส่ง threshold ที่ใกล้สุดอันเดียว ไม่ย้อนส่งอันที่ผ่านไปแล้ว. ต้องการแบบนั้นไหม
5. ผู้รับใหม่ที่เพิ่งเป็นเจ้าของร้านหลังส่ง D7 ไปแล้ว จะได้เฉพาะ threshold ถัดไป ยอมรับได้ไหม
6. `DELETE_D7`/`DELETE_D1` ใช้ `cycleEndsAt = expiresAt` เดิมซึ่งไม่เปลี่ยนระหว่างล็อก ถ้าจ่ายแล้วหมดอีกครั้งจะเป็นรอบใหม่ตามธรรมชาติ ตรงตามที่ต้องการใช่ไหม
7. ~~ร้าน `AWAITING_PAYMENT` ค้างตลอดไปได้ไหม~~ **ตอบแล้วโดย M-15** (ไม่ลบอัตโนมัติ)
8. admin report/หน้า `admin/subscriptions` ใช้ `WalletTransaction.refId` join กับ id ของ subscription อยู่หรือไม่ (refId เปลี่ยนเป็น `PackagePayment.id` หลัง cutover Tranche B ยังไม่ได้เปิดโค้ดรายงานเพื่อยืนยัน)
9. เติมเงินผ่านสลิป (M-8): ลำดับการจ่ายเมื่อกระเป๋าเดียวเป็นผู้จ่ายของหลายร้านที่ล็อก ขอเสนอเรียงตาม `expiresAt` เก่าสุดก่อน และจ่ายเท่าที่พอเป็นรายร้านเพราะแต่ละร้านเป็น `PackagePayment` แยก (D-16 ใช้กับการจ่ายที่ผู้ใช้เลือกหลายร้านในครั้งเดียวเท่านั้น) ถูกต้องไหม
10. (ใหม่) Tranche A ส่งแจ้งเตือนเมื่อเจ้าของ "ปิดต่ออัตโนมัติ" ไม่ได้ เพราะแพ็กเกจเดิมไม่มี `autoRenew` ข้อความ Tranche A จึงบอกแค่ "ถ้ายอดไม่พอจะถูกล็อก" ใช่ไหม
