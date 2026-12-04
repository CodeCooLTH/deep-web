---
title: "SRS — 00098 แพ็กเกจรายร้าน · ช่วง A (แจ้งเตือนใกล้หมดอายุ)"
owner: shinobu22
status: approved
module: M00098-PerShopPackageBilling
version: "0.1"
created: 2026-12-04
related: ["[[PRD]]", "[[BRD]]", "[[DATABASE]]", "../../scope/2026-12-04-00098-per-shop-package-billing-scope-baseline"]
---

> **สถานะ:** Approved 2026-12-04 · ครอบเฉพาะ **ช่วง A** (M-14, scope S-1..S-3) · ช่วง B เขียนเพิ่มในไฟล์นี้ภายหลัง
> **กำหนดขึ้น prod:** ก่อน 2026-12-23 (D-7 ของร้าน BT ที่หมดอายุ 2026-12-30)

# SRS ช่วง A — แจ้งเตือนแพ็กเกจใกล้หมดอายุ / หมดอายุ / ก่อนลบ

## 1. ขอบเขต

ทำงานบน **แพ็กเกจเจ้าของแบบเดิม** (`BusinessPackageSubscription` 1 แถวต่อเจ้าของ) ไม่เปลี่ยนวิธีหักเงิน ไม่เปลี่ยนการล็อก/ลบ เพิ่มเฉพาะ:

1. ตาราง `ShopPackageReminder` (ledger กันส่งซ้ำ) — DATABASE.md §6.1
2. phase ที่ 4 ใน cron `business-package-lifecycle` ส่งแจ้งเตือน
3. กระดิ่งรองรับ `kind = "package_expiry"` (icon + ลิงก์)
4. ป้ายเตือนบนหน้า `/business` เดิมเริ่มที่ 7 วัน

ไม่อยู่ในช่วง A: ป้ายทุกหน้า (S-13), จ่ายหลายร้าน (S-14), แพ็กเกจรายร้าน (S-4..S-12) → ช่วง B

## 2. ชนิดแจ้งเตือนและเงื่อนไข (FR-008, FR-006 ข้อสุดท้าย)

นับ "เหลือกี่วัน" เป็น **ผลต่างวันที่ปฏิทินเวลาไทย** (`Asia/Bangkok`) ระหว่างวันที่รัน cron กับวันที่ของ `nextRenewalAt` — ไม่ใช้ `Math.ceil` ของชั่วโมง เพราะ cron รัน 03:00 น. แต่ BT หมดอายุ 09:55 น. ถ้าใช้ชั่วโมงจะได้ 8 วันในวัน D-7 แล้วพลาดเกณฑ์

| kind | ใบที่เข้าเกณฑ์ | เงื่อนไข (ตอน cron รัน) | `cycleEndsAt` |
|------|--------------|------------------------|---------------|
| `D7` | `status=ACTIVE` และ `source=WALLET` | 3 < เหลือ ≤ 7 วัน | `nextRenewalAt` |
| `D3` | เหมือนบน | 1 < เหลือ ≤ 3 วัน | `nextRenewalAt` |
| `D1` | เหมือนบน | 0 ≤ เหลือ ≤ 1 วัน | `nextRenewalAt` |
| `EXPIRED` | `status=LOCKED_RENEWAL_FAILED` (ทุก source) | ร้านยังล็อกและยังไม่ถูกลบ | `nextRenewalAt` (ไม่เปลี่ยนระหว่างล็อก) |
| `DELETE_D7` | ร้านธุรกิจที่ล็อกด้วยเหตุ grace-eligible (`RENEWAL_FAILED`/`OWNER_CANCELLED_PACKAGE`) ยังไม่ถูกลบ | วันลบจริง = รอบ cron 20:00Z แรกที่ ≥ `packageLockedAt` + 30 วัน (`deletionDate`) เหลือ 2..7 วัน | `packageLockedAt` |
| `DELETE_D1` | เหมือนบน | วันลบเหลือ ≤ 1 วัน | `packageLockedAt` |

- ใบ `APPLE_IAP` ไม่ได้ D7/D3/D1 — Apple ต่ออายุเอง เตือนเรื่องกระเป๋าจะผิดความจริง
- ช่วงเกณฑ์ไม่ซ้อนกัน cron รอบหนึ่งได้ชนิด pre-expiry มากสุด 1 ชนิดต่อร้าน · cron พลาดหลายวัน = ส่งเฉพาะเกณฑ์ปัจจุบัน ไม่ย้อนส่งเกณฑ์ที่ผ่านไปแล้ว
- ต่ออายุสำเร็จ → `nextRenewalAt` เลื่อน → `cycleEndsAt` ใหม่ เกณฑ์เดิมของรอบเก่าไม่เข้าเงื่อนไขอีก
- phase นี้รัน **หลัง** phase renewal ในคำขอเดียวกัน เพื่อให้ใบที่เพิ่งล็อกได้ `EXPIRED` ทันทีในรอบเดียวกัน และใบที่เพิ่งต่อสำเร็จไม่ได้ D1 ผิด ๆ

## 3. ผู้รับ (M-12, A-1)

ต่อร้านธุรกิจ 1 ร้าน (`Shop.userId = ownerId`, `kind=BUSINESS`, `deletedAt IS NULL`):

ผู้รับ = `ShopMember` ของร้านนั้นที่ `role = OWNER` ∪ `ownerId` ของแพ็กเกจ (= ผู้จ่ายในช่วง A)

- ไม่ใช้ `shopAudience` / `shopSystemAlertAudience` เดิม เพราะอิง capability H1/H3 ไม่ใช่ "เจ้าของ + ผู้จ่าย"
- ไม่หักคนที่ปิดแจ้งเตือนแชทใน `ShopNotificationPref` (BR-PSB-08 ปิดไม่ได้)
- ร้านธุรกิจ 3 ร้านของเจ้าของเดียว = แจ้ง 3 รายการ (รายร้าน ตาม BRD) ชื่อร้านอยู่ในหัวข้อ

## 4. ข้อความ (D-18)

**ข้อความกระดิ่งและ push ไม่มีตัวเลขเงินและไม่มีคำสั่งให้จ่าย** — ตาราง `Notification` เดียวกันแสดงในแอปผู้ขาย (iOS/Android) ด้วย จึงต้องผ่านกฎ App Store 3.1.1 · ยอดที่ต้องใช้/ยอดที่ขาด + ปุ่มเติมเงินอยู่บนหน้า `/business` ซึ่งในแอปถูก redirect ออกอยู่แล้ว (`shouldHidePayments`)

> ส่วนนี้ขัดกับ BRD FR-008 ข้อ "ข้อความบอกยอดรอบถัดไป ... พอ/ขาด X บาท" — ย้ายตัวเลขไปที่ป้ายบนหน้าเว็บแทน (ต้องอนุมัติ)

| kind | title | body |
|------|-------|------|
| `D7` / `D3` | `{ชื่อร้าน}` | `แพ็กเกจหมดอายุในอีก {N} วัน ({วันที่}) แตะเพื่อดูรายละเอียด` |
| `D1` | `{ชื่อร้าน}` | `แพ็กเกจหมดอายุพรุ่งนี้ ({วันที่}) แตะเพื่อดูรายละเอียด` (เหลือ 0 วัน = `วันนี้`) |
| `EXPIRED` | `{ชื่อร้าน}` | `ระบบหมดอายุแล้ว ร้านใช้งานไม่ได้จนกว่าจะต่ออายุ` |
| `DELETE_D7` / `DELETE_D1` | `{ชื่อร้าน}` | `ร้านจะถูกลบในอีก {N} วัน ({วันที่}) ถ้ายังไม่ต่ออายุ` / `ร้านจะถูกลบพรุ่งนี้ ...` |

- วันที่ผ่าน `formatDate` (`src/lib/format-date.ts`) เท่านั้น
- push: `data = { type: "package-expiry", url: "/business" }`
- `Notification`: `kind = "package_expiry"` (D7/D3/D1) หรือ `"package_expired"` (EXPIRED/DELETE_*) — แยก 2 kind เพื่อให้กระดิ่งเลือกสี warning/danger ได้โดยไม่ต้อง parse ข้อความ · `refId = shopId` · `shopId = ร้าน` (อยู่ในกระดิ่งฝั่งร้านเท่านั้น ไม่โผล่กระดิ่งผู้ซื้อ · คนที่ไม่ได้เป็นเจ้าของแล้วไม่เห็นแถวเดิม)

## 5. ส่งครั้งเดียว (BR-PSB-08)

ต่อ (ร้าน, ผู้รับ, kind, cycleEndsAt):

1. transaction: `INSERT "ShopPackageReminder" ... ON CONFLICT DO NOTHING RETURNING id` → ไม่ได้แถว = เคยส่งแล้ว ข้าม
2. ได้แถว → สร้าง `Notification` ใน transaction เดียวกัน แล้วผูก `notificationId` → **กระดิ่งขึ้นครั้งเดียวแน่นอน**
3. หลัง commit ส่ง push (`pushToUsers`) แล้วเขียน `pushAttemptedAt` → push ล้มไม่ส่งซ้ำ (**ไม่เกินครั้งเดียว**)

ไม่ใช้ insert-then-catch P2002 (convention `insert-then-catch-logs-every-error`)

## 6. หน้า `/business` (ป้ายเดิม)

- `BUSINESS_PACKAGE_ADVANCE_WARNING_DAYS` 3 → 7 และนับวันแบบปฏิทินไทยเหมือน §2
- เงื่อนไขแสดงป้ายคงเดิม (ACTIVE + ยอดในกระเป๋าไม่พอ) · ป้ายมียอดที่ขาด + ลิงก์ "เติมเงิน" อยู่แล้ว
- ใช้ค่าคงที่ตัวเดียวกันใน `subscriptions/page.tsx`

## 7. กระดิ่ง (`NotificationDropdownPeople.tsx`)

- `package_expiry` → icon `tabler-alert-triangle` สี `text-warning` · `package_expired` → icon เดิมสี `text-danger` · body `line-clamp-2` เฉพาะ 2 kind นี้ · แตะแล้วไป `/business`
- ข้อความคงชุดเดิมของ kind อื่น

## 8. ข้อมูล (สรุปจาก DATABASE.md)

ตาราง `ShopPackageReminder` (`id`, `shopId`→Shop Cascade, `userId`→User Cascade, `kind`, `cycleEndsAt`, `notificationId`→Notification SetNull, `pushAttemptedAt`, `createdAt`) · `@@unique([shopId, userId, kind, cycleEndsAt])` · CHECK `kind IN ('D7','D3','D1','EXPIRED','DELETE_D7','DELETE_D1')` · migration additive 1 ไฟล์ · sync `docs/SRS.md` (data model + Notification.kind ใหม่) ในคอมมิตเดียวกัน

## 9. Response ของ cron

เพิ่ม `reminders: { candidates, sent, skippedAlreadySent, pushFailed, errors }` · error ของร้านหนึ่งไม่ล้มร้านอื่น (try/catch รายร้าน เหมือน phase renewal)

## 10. Acceptance (เทสที่ต้องแดงถ้าลบบรรทัดที่บังคับ)

| # | เทส |
|---|-----|
| A-1 | ใบหมดอายุ 30 ธ.ค. 09:55 · cron 23 ธ.ค. 03:00 → `D7` · 24-26 ธ.ค. → ไม่ส่งอะไร · 27 ธ.ค. → `D3` · 29 ธ.ค. → `D1` |
| A-2 | รัน cron ซ้ำวันเดียวกัน 2 ครั้ง → `Notification` 1 แถวต่อคน · push 1 ครั้ง |
| A-3 | ผู้รับ = OWNER ทุกคน + เจ้าของแพ็กเกจ · ADMIN ไม่ได้ · คนที่ปิดแจ้งเตือนแชทยังได้ |
| A-4 | ใบ `APPLE_IAP` ไม่ได้ D7/D3/D1 · ได้ `EXPIRED` ถ้าล็อก |
| A-5 | ต่ออายุสำเร็จในรอบ cron เดียวกัน → ไม่ได้ `D1` ของรอบเก่า |
| A-6 | ล็อกวันที่ 1 → `EXPIRED` วันที่ 1 · `DELETE_D7` วันที่ 24 · `DELETE_D1` วันที่ 30 · ร้านที่ลบแล้วไม่ได้ |
| A-7 | ร้านล็อกด้วย `QUOTA_*` ไม่ได้ `DELETE_*` |
| A-8 | push ล้ม → กระดิ่งยังอยู่ · รอบถัดไปไม่ส่ง push ซ้ำ |
| A-9 | ข้อความทุกชนิดไม่มีตัวเลขเงิน (regex `\d[\d,]*\s*(บาท|฿)` = 0) |
| A-10 | ร้านหนึ่ง throw → ร้านที่เหลือในรอบยังได้แจ้งเตือน |

เทสรันบนฐาน localhost เท่านั้น (HR13/HR14) · scope ข้อมูลด้วย id ที่เทสสร้าง

## 11. ไฟล์ที่แตะ

`prisma/schema.prisma` + migration ใหม่ · `src/services/package-reminder.service.ts` (ใหม่) · `src/app/api/cron/business-package-lifecycle/route.ts` · `src/lib/business-package.ts` · `src/app/(paces)/seller/(dashboard)/business/page.tsx` · `src/app/(paces)/seller/(dashboard)/subscriptions/page.tsx` · `src/layouts/components/TopBar/components/NotificationDropdownPeople.tsx` · `docs/SRS.md`

## 12. Deploy (HR15)

push main = `prisma migrate deploy` บน prod เอง · local ต้อง apply migration เอง · migrate ล้ม = deploy ไม่ขึ้น
