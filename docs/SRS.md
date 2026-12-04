# Deep — Software Requirements Specification (SRS)

**เวอร์ชัน:** 1.0
**วันที่:** 11 มิถุนายน 2569
**ผู้จัดทำ:** Deep Team

> **เอกสารนี้คือ technical detail ของ PRD** — spec ระดับ software: FR ละเอียด, state machine, routing, NFR, tech stack, data model, API, enums, auth matrix, validation.
> Product-level (vision/stories/roadmap/metrics/business model): ดู `docs/PRD.md`

---

## §1 Functional Requirements (รายละเอียด)

> สรุป feature-level อยู่ใน PRD §3 — section นี้เป็น spec ฉบับเต็มรวมสูตร/acceptance criteria/สถานะ

### FR-1: Authentication & Session

| ID | ข้อกำหนด | Priority |
|----|---------|----------|
| FR-1.1 | รองรับ Facebook OAuth Login — **buyer + seller** (`FacebookProvider` ใน `lib/auth.ts`); avatar ดึงจาก `graph.facebook.com/{id}/picture?type=large` (~200px); `next.config.ts` ขาว `graph.facebook.com`; `jwt` callback อัปเดต avatar ทุก login ถ้ารูปเปลี่ยน; username เริ่มต้น = `fb{facebookId}` | Must |
| FR-1.2 | รองรับ Phone OTP Login (SMS) — OTP store ปัจจุบัน in-memory (Redis = Phase 2) | Must |
| FR-1.3 | 1 user ผูก auth provider ได้หลายเจ้า (AuthAccount) — **ผูกเพิ่มภายหลังได้ที่ `/account`** ผ่าน link-intent cookie (HMAC, TTL 5 นาที) ไม่ใช่เฉพาะตอน signup อีกต่อไป (แก้ข้อความเดิมที่ล้าสมัยตั้งแต่ feature 00026) | Must |
| FR-1.3a | OAuth id ที่มีเจ้าของเป็น **บัญชีที่ยังลงทะเบียนไม่จบ** (ไม่มีเบอร์/รหัสผ่าน/ร้านที่ตั้ง slug/ออเดอร์/สมาชิกร้าน/OAuth เจ้าอื่น) หรือ **บัญชีที่ถูกปิดแล้ว** → เสนอให้ผู้ใช้ย้ายการเชื่อมมาบัญชีปัจจุบัน **ต้องถามยืนยันก่อนเสมอ ห้ามทำอัตโนมัติ** · บัญชีที่มีตัวตนจริง → ปฏิเสธ + บอกวิธีที่เจ้าตัวทำเองได้ · เกณฑ์ = `src/lib/link-conflict.ts::classifyLinkConflict()` (fail-closed) | Must |
| FR-1.3b | สมัครผ่าน OAuth ต้องไม่ล้มเมื่อชนคอลัมน์ `@unique` ของ `User` — `username` ชน → ตั้งชื่อใหม่ · `email` ชน → ไม่เก็บอีเมล · unique อื่น → throw. **ค่าทั้งสองมาจาก id ของผู้ให้บริการซึ่งคงที่ตลอดกาล และบัญชีที่ถูกปิดยังถือไว้จนกว่าจะถึงรอบล้างข้อมูล** ⇒ ชนได้แม้ไม่มีใครล็อกอินอยู่ | Must |
| FR-1.4 | Session แยกตาม subdomain (buyer / seller / admin) — host-scoped cookie ต่อ hostname | Must |
| FR-1.5 | Login แยกแต่ละ subdomain, logout ฝั่งหนึ่งไม่กระทบอีกฝั่ง | Must |
| FR-1.6 | **ตัดถาวร:** Email+Password, multi-provider linking หลัง signup | — |
| FR-1.7 | **Seller login:** username+password (provider `seller-credentials`, bcrypt) + Phone OTP ยืนยันเบอร์ตอนสมัคร + ตั้ง/ลืมรหัสผ่าน via OTP + Facebook | Must |
| FR-1.8 | **Session JWT:** มี `user.needsOnboarding` (= `!shopSlug \|\| !phone`) + `user.shopSlug`; proxy บังคับ redirect seller ที่ `needsOnboarding` → `/onboarding` ทุก route (ยกเว้น `/auth`, `/api`) | Must |
| FR-1.9 | **Onboarding page (บังคับ):** `seller.deepthailand.app/onboarding` — 5 step: phone (FB user ที่ไม่มีเบอร์) → ข้อมูลร้าน (displayName/category/username) → OTP ยืนยันเบอร์ → slug → สินค้าแรก (ข้ามได้). เมื่อ slug ผ่านแล้ว `needsOnboarding` เปลี่ยนเป็น false — ป้องกันเข้าซ้ำ | Must |
| FR-1.10 | **Phone immutable:** `User.phone` ตั้งครั้งเดียวผ่าน `POST /api/account/set-phone` เปลี่ยนไม่ได้ (enforce ที่ API — ถ้ามี `phone` แล้ว = 409); สร้าง L1 `PHONE_OTP` verification อัตโนมัติ; ไม่มี phone-edit ใน settings | Must |
| FR-1.11 | **FB หน้า callback:** `/auth/callback/facebook` — Paces spinner รอ session authenticated (~1.5s) แล้ว redirect `/dashboard`; ปุ่ม FB ใน sign-in/sign-up ใช้ `callbackUrl=/auth/callback/facebook` | Must |

**หมายเหตุ Facebook App:**
- prod เท่านั้น — FB OAuth ใช้ไม่ได้บน `deepth.local` (http; FB ต้องการ https)
- App ยังอยู่ Developer mode → login ได้เฉพาะ account ที่มี FB App role
- App Review scope `email` = อนาคต (เปิด public — carry)
- FB App secret regenerate pending (ops carry)

### FR-2: Verification (3 ระดับ)

| ID | ข้อกำหนด | Priority |
|----|---------|----------|
| FR-2.1 | **Level 1: ยืนยันเบอร์โทร Phone OTP** (auto-approve) — ไม่ใช้ email OTP | Must |
| FR-2.2 | Level 2: เอกสารบุคคล (บัตรประชาชน + selfie) — admin review | Must |
| FR-2.3 | Level 3: เอกสารจดทะเบียนธุรกิจ — admin review | Must |
| FR-2.4 | Verification type enum กำหนดชัด: `PHONE_OTP`, `ID_DOC`, `BUSINESS_REG` | Must |
| FR-2.5 | Verification ที่ผ่าน → ได้ Verification Badge อัตโนมัติ | Must |
| FR-2.6 | **Admin อนุมัติ/ปฏิเสธ verification ของตัวเองไม่ได้** (self-review block) — guard ที่ `services/verification.service.ts:reviewVerification` (single source) | Must |
| FR-2.7 | **ระดับยืนยันของร้าน BUSINESS = เอกสารที่ผูก `shopId` ของร้านนั้น + `PHONE_OTP` L1 ของ *เจ้าของร้าน* (`Shop.userId`)** — เพราะ L1 เป็นข้อเท็จจริงของ "คน" จึงเขียน `shopId = null` เสมอ (ดูตาราง VerificationRecord). SSOT ของ where อยู่ที่ `src/lib/verification-scope.ts` ที่เดียว — **ห้ามเขียน where เองที่ call site** (ทั้ง `verification.service`, `trust-score.service::calcVerificationScore`, `badge.service::checkFullVerification`, หน้า `/b/[slug]` ต้องเรียกตัวนี้). 🛑 ต้องยึด **เจ้าของร้าน** ไม่ใช่ผู้ใช้ที่กำลังเปิดหน้าอยู่ — พนักงานที่ถูกเชิญ (`ShopMember`) ยืนยันเบอร์ตัวเองไม่ได้แปลว่าร้านยืนยันแล้ว. 🛑 ระดับ 2/3 **ไม่** สืบทอดจาก personal ของเจ้าของ (เป็นเอกสารของร้านโดยแท้). หาเจ้าของไม่เจอ → ถอยไป `{ shopId }` ล้วน **ห้ามถอยไป personal path** (จะกลายเป็นเอาการยืนยันของคนที่เปิดหน้าอยู่มาแสดงแทนของร้าน). เหตุผล: ก่อน 2026-08-11 ทุกจุดกรอง `shopId` ล้วน ⇒ ร้าน BUSINESS **ทุกร้าน** ขึ้น "Level 0 · ยังไม่ได้ยืนยัน" ตลอดกาล, เสียคะแนน verification 10 คะแนน และเหรียญ Fully Verification เป็นไปไม่ได้เลย (ยืนยันกับ prod: BUSINESS 3/3 ร้านโดนทั้งหมด) | Must |
| FR-2.8 | 🛑 **ทิศตรงข้ามก็ผิด: ห้ามกรองด้วย `userId` เปล่า ๆ โดยไม่มีเงื่อนไข `shopId`** — เจ้าของหนึ่งคนถือได้หลายร้าน (prod มีคนถือ 4 ร้าน) เอกสาร L2/L3 ที่อัปให้ร้านหนึ่งจะไหลไปนับเป็นระดับของอีกร้านทันที = **อ้างความน่าเชื่อถือที่ยังไม่จริงบนหน้าที่ผู้ซื้อใช้ตัดสินใจโอนเงิน** ซึ่งอันตรายกว่าทิศที่นับน้อยไปมาก. เคยผิดพร้อมกัน 3 จุด (`/o/[token]` ทั้งสาขา guest และล็อกอินแล้ว · `/u/[username]` · `order.service::getOrderSummaryForSignIn` ที่ป้อน `OrderLinkShell`) — **ไม่เคยระเบิดเพราะฐานยังไม่มีแถว L2/L3 เลยสักแถว ไม่ใช่เพราะโค้ดถูก**. บังคับด้วยเทส `[blocker]` `src/lib/__tests__/verification-where-callers.test.ts` ที่สแกนทั้ง `src/` แล้วบังคับให้ทุกผู้เรียก `prisma.verificationRecord.find*` ผ่าน SSOT — ข้อยกเว้นต้องขึ้นทะเบียนใน `ALLOWED` พร้อมเหตุผล (ปัจจุบัน 6 รายการ ล้วนเป็น "คำถามคนละชนิด" เช่นคิวแอดมิน, ด่านสิทธิ์ไฟล์ KYC, ด่านกันสร้างซ้ำฝั่งเขียนใน `lib/auth.ts`) | Must |

### FR-3: Trust Score

สูตรจริง = **raw additive points** (ไม่ใช่ % weighting) cap ต่อ component, รวม 0–100:

| Component | สูตร | Cap |
|-----------|------|-----|
| Verification | 0 / 10 / 25 / 35 ตามระดับสูงสุดที่ผ่าน | 35 |
| Orders | `min(25, √(completedCount) × 2.5)` | 25 |
| Rating | `(avgRating − 1) × 5` — **0 ถ้า review < 3** | 20 |
| Age | `min(10, accountAgeDays / 365 × 10)` | 10 |
| Badges | `min(10, badgeCount)` | 10 |

| ID | ข้อกำหนด | Priority |
|----|---------|----------|
| FR-3.1 | คำนวณตามสูตร raw additive ด้านบน (sum 5 component, รวม 0–100) | Must |
| FR-3.2 | ระดับ: A+ (90-100), A (80-89), B+ (70-79), B (60-69), C (40-59), D (0-39) | Must |
| FR-3.3 | **Rating floor:** ถ้า review < 3 → rating component = 0 + ต้องมี UX copy อธิบาย seller ชัดเจน (กัน beta confusion) | Must |
| FR-3.4 | Recalculate เมื่อ: order CONFIRMED, review ใหม่, verification approved, badge ใหม่ | Must |
| FR-3.5 | Snapshot ใน TrustScoreHistory ทุกครั้งที่คำนวณ | Must |
| FR-3.6 | MVP: Trust Score มีแต่ขึ้น ยังไม่หักคะแนน — บังคับที่ระดับเขียน DB ด้วย `Math.max(เดิม, computed)` ใน `trust-score.service.ts` **(กำลังจะถูกถอดออกโดย 00040 ดู FR-3.7)** | Must |
| FR-3.7 | 🛑 **[วางแผนแล้ว ยังไม่ implement — feature 00040 Trust Score v2, มติเคาะ 2026-08-10]** คำนวณสดทุกครั้ง ไม่มีพื้นกันคะแนนตก · Orders component = `max(rolling 90 วัน, lifetime × 0.4)` โดยหน้าต่าง 90 วันต้องนับจาก `OrderEvent.occurredAt` **ห้ามใช้ `Order.createdAt`** (ผู้ขายพิมพ์เองได้ตั้งแต่ 00033) **และห้ามใช้ `Order.updatedAt`** (ขยับทุกครั้งที่แก้ไขออเดอร์) · penalty จากอัตรายกเลิกฝั่งร้านเท่านั้น ผ่าน `computeCompletionRate()` ของ 00039 ตัวเดียวกัน ห้ามเขียนสูตรซ้ำ · clamp 0–100 · เหรียญยังติดตัวถาวร (FR-4.4 ไม่เปลี่ยน) · ต้องมีหน้า "ทำไมคะแนนเปลี่ยน" คู่กันเสมอ. รายละเอียด/มติ D-1..D-9 → `docs/20 - Features/00040 - Trust Score v2/` | Must |

### FR-4: Badge

แบ่ง **3 ประเภท** ชัดเจน:

1. **Verification badge** — auto เมื่อผ่าน verification แต่ละระดับ
2. **Achievement badge** — auto-evaluate **ผ่าน data-driven engine** (criteria JSON authoritative). มีทั้งฝั่ง **Seller และ Buyer**
3. **Paid badge (Verified Badge)** — ซื้อ subscription (Phase 2, ~฿299/เดือน), ติดหลังชื่อร้าน/profile แบบ Meta/Twitter. **แยกขาด — ไม่นับเข้า trust score, ไม่ใช่ผลของ KYC**

**Achievements system (MVP):**
- ทุก achievement มี `audience` = SELLER / BUYER / ANY
- **ติดตัวถาวร (sticky)** — ครบเงื่อนไขเมื่อไหร่ได้รับทันทีและ **ไม่ถูก revoke** แม้เงื่อนไขเปลี่ยนภายหลัง (เช่น avg rating ตกทีหลัง badge ยังอยู่) — เดิมให้เหตุผลว่า "สอดคล้องหลัก Trust มีแต่ขึ้น" 🛑 **เหตุผลนั้นใช้ไม่ได้อีกต่อไปหลัง 00040** (คะแนนรวมลดได้แล้ว ดู FR-3.7) **แต่กติกาข้อนี้ไม่เปลี่ยน** — จำนวนเหรียญและคะแนนที่แต่ละเหรียญให้ยังคงไม่มีวันลด สิ่งที่ลดได้คือคะแนนรวมจากองค์ประกอบอื่นเท่านั้น
- รองรับ **event/time-bound achievement** เช่น `2026_BADGE` (สมัครภายในปี 2026 — ประเมินตอน signup, ค่าคงที่), `FIRST_ORDER_REVIEWED` (seller ได้เมื่อมี order CONFIRMED แรก)
- แต่ละ badge มี field `icon` (เพิ่ม asset ภายหลังได้ — nullable, มี fallback)
- **Badge Process** — ผู้ใช้เห็น progress ต่อ badge ที่ยังไม่ได้ ("อีก N order / N วัน จะได้ badge นี้")

| ID | ข้อกำหนด | Priority |
|----|---------|----------|
| FR-4.1 | Verification badge: auto เมื่อผ่าน verification | Must |
| FR-4.2 | Achievement badge: auto-evaluate, มีฝั่ง Seller + Buyer (audience field) | Must |
| FR-4.3 | **Badge engine data-driven** — admin แก้ criteria JSON แล้วมีผล runtime จริง (ปัจจุบัน hardcode ตาม nameEN = tech-debt ต้อง rework, ดู PRD §7) | Must |
| FR-4.4 | **Badge ติดตัวถาวร** — ได้แล้วไม่ revoke (sticky award table) | Must |
| FR-4.5 | รองรับ event/time-bound achievement (signup-year, first-order ฯลฯ) นอกเหนือ 10 achievement seller เดิม | Must |
| FR-4.6 | แต่ละ badge มี `icon` (deferred asset, มี fallback icon) | Must |
| FR-4.7 | **หน้า Badge Process** (`/badges` ฝั่ง buyer + seller, self-only) — list badge ทั้งหมด + สถานะ (ได้แล้ว / progress เหลืออีกเท่าไหร่). **progress แสดงเฉพาะหน้า self นี้** | Must |
| FR-4.8 | Public profile แสดงเฉพาะ badge **ที่ได้แล้ว** หมวด seller-context (verification + seller achievement + paid, แยกหมวด paid ≠ trust). **ไม่แสดง progress; ไม่แสดง buyer-audience achievement** | Must |
| FR-4.9 | Paid Verified Badge — Phase 2 | Phase 2 |

**Achievement Badges — core seller (10):**

> 🛑 **SSOT ของรายการ badge จริง = `prisma/badge-seed-data.ts`** (data-driven engine ดึงจาก DB, dispatch ตาม `criteria.type`). ตารางนี้เป็น core seller 10 ใบเดิม. Badge เพิ่มเติมที่ seed แล้วแต่ไม่อยู่ในตารางนี้:
> - **Stepping-stone seller (P1, 7 ใบ):** Getting Started/Rising Seller/Well Rated/Getting Noticed/Spotless 100/3 Months Strong/Same-Day Hero (threshold ต่ำกว่า 10 ใบเดิม)
> - **Event/time-bound:** 2026_BADGE (สมัครปี 2026)
> - **Auction (feat 00002, ทั้ง Seller + Buyer):** สเปกเต็มที่ [00002 BRD §11.2](<20 - Features/00002 - Seller Auction/BRD.md>) — MVP 6 ใบ + Phase 2 5 ใบ (seeded 2026-07-02: Auction Pro 50/Bid Magnet/Active Bidder/Winner's Circle/Auction Completer)

| #   | Badge              | ชื่อไทย         | เงื่อนไข                                                                                    |
| --- | ------------------ | --------------- | ------------------------------------------------------------------------------------------- |
| 1   | First Sale         | เปิดหน้าร้าน    | order CONFIRMED แรก                                                                         |
| 2   | Trusted Seller 50  | ร้านค้ายอดนิยม  | CONFIRMED ครบ 50                                                                            |
| 3   | Century Club       | ร้อยออเดอร์     | CONFIRMED ครบ 100                                                                           |
| 4   | Perfect Rating     | ร้านคะแนนเต็ม   | avg 5.0 (≥10 reviews)                                                                       |
| 5   | Highly Rated       | ร้านคะแนนสูง    | avg ≥4.8 (≥20 reviews)                                                                      |
| 6   | Zero Complaint     | ไร้ข้อร้องเรียน | CONFIRMED 50 + **ไม่มี seller-initiated cancel** (buyer-initiated cancel ไม่นับ)            |
| 7   | Veteran            | ร้านค้าเก่าแก่  | สมาชิกครบ 1 ปี + active (order ใน 30 วัน)                                                   |
| 8   | Speed Demon        | จัดส่งสายฟ้า    | avg เวลา PENDING → SHIPPED ≤ 24 ชม. (≥20 orders, ใช้ shipmentTracking.createdAt เป็น proxy) |
| 9   | Fully Verified     | ยืนยันครบ       | ผ่าน verification L1+L2+L3                                                                  |
| 10  | Community Favorite | ขวัญใจชุมชน     | reviewer ≥50 คน (**unique reviewerUserId เท่านั้น — anonymous review ไม่นับ**)              |

### FR-5: Product (Capability Model)

| ID | ข้อกำหนด | Priority |
|----|---------|----------|
| FR-5.1 | Seller สร้าง/แก้/ลบสินค้า (ชื่อ, shortDescription ≤200, description ≤5000, ราคา, รูป ≤10, tags, attributes, isActive) | Must |
| FR-5.2 | **4 ชนิด:** PHYSICAL / DIGITAL / SERVICE / **SUBSCRIPTION** | Must |
| FR-5.3 | **Capability axes:** `fulfillmentMode` (SHIPPED / NO_SHIPPING), `billingMode` (ONE_TIME / RECURRING), `billingPeriod` + `billingPeriodDays` | Must |
| FR-5.4 | Type เป็น preset ของ capability, override ขั้น advanced ได้ (ดู spec `docs/superpowers/specs/2026-05-10-product-types-capability-design.md`) | Must |
| FR-5.5 | เลือกสินค้าจาก catalog ตอนสร้าง order หรือพิมพ์เอง (one-off, productId optional) | Must |
| FR-5.6 | Backward-compat: product เดิม (PHYSICAL) ทำงานต่อได้ | Must |

### FR-6: Simple OMS

| ID | ข้อกำหนด | Priority |
|----|---------|----------|
| FR-6.1 | Seller สร้าง order → public link `/o/{token}` | Must |
| FR-6.2 | Buyer เปิดลิงก์ → เห็นข้อมูล order + trust score ร้าน | Must |
| FR-6.3 | **Confirm = phone-unlock** — buyer กรอกเบอร์ให้ตรง → unlock → กดยืนยัน. **ไม่มี OTP confirm** | Must |
| FR-6.4 | Order status = state machine (ดู §2) | Must |
| FR-6.5 | **Ship guard = `fulfillmentMode === SHIPPED`** (ไม่ใช่ type===PHYSICAL). `shippingAddress` จำเป็นเมื่อ SHIPPED และ **ต้อง persist** ผ่าน CreateOrderSchema | Must |
| FR-6.5a | **ร้านที่ไม่ส่งของไม่มีทางได้ออเดอร์ SHIPPED** — `shopShipsGoods(Shop.vertical)` (`src/lib/shipping-address-status.ts`; false เมื่อ `SERVICE_QUEUE`/`LODGING`) กั้นการคำนวณ `fulfillmentMode` **ทั้งก้อน** ทั้งใน `createOrder` และ `updateOrder` — กั้นทั้งเกณฑ์ "รายการพิมพ์เอง + type=PHYSICAL" และเกณฑ์ "มีสินค้าที่ `Product.fulfillmentMode=SHIPPED`". ธงบนสินค้าไม่ใช่หลักฐานว่าร้านส่งของ (ค้างได้จากร้านที่เปลี่ยน vertical ทีหลัง). ผลพ่วง: ร้านกลุ่มนี้ไม่โดนบังคับ `shippingAddress` และ Quick-Create ต้องไม่เขียน `SHIPPED` ลงสินค้าที่สร้างให้อัตโนมัติ. ฟอร์มฝั่งจอ (`OrderCreateForm`) ใช้เกณฑ์เดียวกันเป๊ะ — ช่องที่อยู่ยังแสดงอยู่ กรอกเก็บไว้ได้ แค่ไม่บังคับ | Must |
| FR-6.6 | NO_SHIPPING (digital/service/subscription) → PENDING แล้วยืนยันได้เลย | Must |
| FR-6.7 | Snapshot ชื่อ/ราคาลง OrderItem (ไม่ผูกตรง product) | Must |
| FR-6.8 | **SMS Order Link (paid):** ลิงก์ที่ส่งผ่าน SMS ฝังโค้ด phone-bound 12 ตัว (อายุ 72 ชม.) — **เปิดลิงก์ไม่ต้องกรอกเบอร์/OTP** (ลิงก์ส่งเข้าเบอร์นั้น = พิสูจน์เบอร์แล้ว): ปุ่มหลักของจอ guest กลายเป็นปุ่มเข้าสู่ระบบด้วยลิงก์ (provider `sms-link`) ซึ่ง (1) เผาโค้ด **one-time** แบบ atomic (2) หา/สร้าง `User` ด้วยเบอร์นั้น (+L1 PHONE_OTP) (3) สร้าง/ผูก `Customer` + claim ออเดอร์ทันที (`guaranteeOrderLink`). 🛑 **เผาตอนกดยืนยัน ไม่ใช่ตอนเปิด (GET)** — ตัว preview ของแอปแชทยิง GET เองได้ (`peekSmsCode` ใช้ตอนเปิด). ลิงก์ที่ใช้แล้ว/หมดอายุ → หน้าเข้าสู่ระบบปกติ (`smsExpired=1`). **2026-10-04: ไม่มีปุ่มแล้ว** — เปิดลิงก์ได้จอสลิป "หลักฐานของร้าน" (`SmsAutoEnter`: โลโก้ · ชื่อร้าน · ยืนยันเบอร์แล้ว/ระดับ · ออเดอร์สำเร็จ · คะแนนรีวิว) ระหว่างที่ระบบเรียก `sms-link` ให้เองแล้วพาไปหน้าเต็ม · ใช้กับทุกกรณีที่ยังไม่ใช่เจ้าของออเดอร์ (ยังไม่ล็อกอิน · ล็อกอินบัญชีอื่น = สลับบัญชี · ใบจอง) · โค้ดถูกเผาเมื่อหน้ารันในเบราว์เซอร์จริง (preview อ่านแค่ HTML ไม่เผา) · เน็ตหลุด = ลองใหม่/เข้าสู่ระบบด้วยเบอร์ · ค้างเกิน 6 วิ = ลิงก์ทางหนี (CSS ล้วน). ลิงก์ที่ seller แชร์เอง (manual) ยังต้องเข้าสู่ระบบ | Must |
| FR-6.9 | หักเครดิตจาก wallet ฿1/SMS ตอนกดส่ง (ดู PRD §6 Business Model) | Must |
| FR-6.10 | SUBSCRIPTION: แต่ละ cycle = order ย่อย เดิน PENDING→CONFIRMED ของตัวเอง (recurring dashboard + billing — P4) | Must |
| FR-6.11 | **วิธีชำระเงิน (paymentMethod) ต้อง persist ใน Order** — seller เลือก/บันทึกตอนสร้าง order; แสดงทั้ง order detail (seller) และหน้า buyer link. วิธีที่ต้องแนบสลิป (เช่น โอนเงิน/พร้อมเพย์) vs ไม่ต้อง (เช่น COD/เงินสด) ควบคุมโดย `requiresSlip` flag ตาม `paymentMethod` | Must |
| FR-6.12 | **Payment slip upload โดย buyer** — buyer ที่ผ่าน phone-unlock แนบสลิปการชำระเงินได้ที่ `/o/{token}` (optional; แสดงปุ่มเฉพาะ PENDING + `paymentMethod` ที่ `requiresSlip=true`); seller ตรวจสลิปได้ใน order detail ฝั่ง seller. 1 order = 1 slip (ถ้าแนบซ้ำ = replace) | Must |
| FR-6.13 | **Buyer cancel เฉพาะ PENDING** — buyer ที่ผ่าน phone-unlock สามารถยกเลิก order ได้เฉพาะสถานะ `PENDING`; เมื่อ status = `SHIPPED` ปุ่มยกเลิกหาย เหลือแต่ปุ่มยืนยันรับของ; `CONFIRMED`/`CANCELLED` = terminal. guard ทั้ง UI + API. `cancelInitiator='buyer'` ไม่กระทบ Zero Complaint | Must |
| FR-6.14 | **เลือกวันที่คำสั่งซื้อย้อนหลัง (feature 00033)** — seller ระบุ `Order.createdAt` เองได้ตอนสร้าง/แก้ไข order (ย้อนหลัง 90 วัน / ล่วงหน้า 7 วัน) ค่านี้กำหนดเลขออเดอร์ (`orderNo`), ลำดับรายการ, และยอดขายทุกหน้าที่นับตามวันที่. เวลาจริงที่กดสร้าง/แก้ไขไม่ถูกบิดเบือนตาม — บันทึกแยกใน `OrderEvent.occurredAt` เสมอ (ดู §6.2, §8.1b) รายละเอียดเต็ม: `docs/20 - Features/00033 - Backdated Order Date/` | Must |

| FR-6.15 | **เปิดหน้าออเดอร์ให้ผู้ที่ยังไม่ล็อกอินเห็นแบบจำกัด (feature 00041, มติ D-1)** — เดิม `/o/{token}` redirect ไป sign-in ทันที ผลจริงบน prod คือ **0/73 ใบมีผู้ซื้อเข้ามาเลย**. ตอนนี้ guest เห็น: สถานะ, รายการสินค้า, ยอดรวม, เลขพัสดุ+timeline, หลักฐานร้าน (ระดับยืนยัน/ยอดออเดอร์สำเร็จ/คะแนน/ช่องทางที่เชื่อม/รีวิวจริง) และ **ข้อมูลผู้รับที่ปิดบังแล้ว** (จังหวัดเต็ม + 3 ตัวท้ายของท่อนอื่น, เบอร์ `•••-•••-891`) 🛑 **ทุก action ที่ผูกตัวตนยังบังคับ login เหมือนเดิมทุกประการ** — ที่เปลี่ยนคือ "ก่อน login เห็นอะไรได้บ้าง" เท่านั้น. ชุดข้อมูลที่ส่งข้ามไป client เป็น **allow-list** ที่ `guest-order-data.ts` (ฟิลด์ใหม่ต้องมาเพิ่มที่นั่นโดยตั้งใจ ไม่ใช่ไหลตามไปเอง) | Must |
| FR-6.16 | **feature 00041** — การปิดบังต้องมีคำอธิบายบนหน้าจอเสมอ: จุดไข่ปลาที่ไม่มี legend อ่านได้ว่า "เว็บนี้ปิดบังอะไรอยู่" ไม่ใช่ "กำลังปกป้องฉัน" ซึ่งกลับหัวกับเจตนา — ผู้ใช้กลุ่มนี้คือคนที่กลัวมิจฉาชีพอยู่แล้ว | Must |

### FR-7: Review

| ID | ข้อกำหนด | Priority |
|----|---------|----------|
| FR-7.1 | Buyer review + rating (1-5) ได้**เฉพาะเมื่อ order = CONFIRMED** (2026-10-04: ตัด SHIPPED ออก — เดิมให้ดาวร้านได้ทั้งที่ยังไม่ยืนยันว่าได้ของ) บังคับที่ `review.service.ts::createReview` (ครอบทั้งเว็บและแอป) · ยืนยันรับสำเร็จแล้วแผ่นให้คะแนน (`ReviewSheet`) ขึ้นทันทีแบบ Grab ข้ามได้ การ์ดรีวิวบนหน้ายังอยู่ · คำกำกับดาว **แย่มาก · แย่ · พอใช้ · ดี · ดีมาก** (สมดุลรอบจุดกลาง — `STAR_LABELS`) · รีวิวเก่าที่เขียนตอน SHIPPED คงอยู่ตามเดิม | Must |
| FR-7.2 | 1 order = 1 review (unique constraint บน orderId; error message ผู้ใช้เป็นไทย) | Must |
| FR-7.3 | Buyer ไม่สมัคร → เก็บ `reviewerContact`. **anonymous review นับเข้า rating แต่ไม่นับ unique-reviewer ของ Community Favorite** | Must |
| FR-7.4 | แสดง reviews บน public profile | Must |
| FR-7.5 | **feature 00041** — ผู้ซื้อแก้ไข/ลบรีวิวของตัวเองได้ภายใน **24 ชม.** SSOT ของหน้าต่าง = `src/lib/review-window.ts` (ห้าม hardcode เลข 24 ที่อื่น) 🛑 นับจาก `createdAt` ของใบแรกเสมอ **ไม่ใช่ `updatedAt`** — นับจากเวลาที่แก้ล่าสุดจะยืดหน้าต่างได้ไม่รู้จบ = เท่ากับไม่มีหน้าต่าง. หมดเวลาแล้วปุ่มหายไปเฉย ๆ ไม่ขึ้นข้อความว่า "หมดเวลาแล้ว" (รีวิวยังแสดงปกติ ไม่มีอะไรผิดพลาดที่ต้องแจ้ง) | Must |
| FR-7.6 | **feature 00041** — ลบรีวิวเป็น **soft delete** และ **ลบแล้วเขียนใหม่สำหรับออเดอร์เดิมไม่ได้อีก** (ดูเหตุผลที่ §6.2 Review) ต้องบอกผู้ใช้ในกล่องยืนยันก่อนกด ไม่ใช่ให้ไปเจอทางตันหลังกด | Must |
| FR-7.7 | **feature 00041** — แนบรูปในรีวิวได้ ≤4 ใบ ผ่าน direct upload (`@/lib/upload-client`) ห้ามส่งผ่าน body ของ API route | Must |
| FR-7.8 | **feature 00041** — ร้านตอบกลับรีวิวได้ 1 คำตอบต่อ 1 รีวิว ตอบซ้ำ = เขียนทับ **ไม่มีเงื่อนไขเวลา** (ต่างจากผู้ซื้อ) สิทธิ์ = เจ้าของร้าน หรือ `ShopMember(role='ADMIN')` ตรวจที่ service ทุกครั้ง ไม่ใช่แค่ซ่อนปุ่ม (BR-BOE-07) 🛑 คำตอบแสดงต่อสาธารณะบนหน้าออเดอร์ของผู้ซื้อ — หน้าจอที่ให้เขียนต้องบอกเรื่องนี้ *ก่อน* กดบันทึก | Must |
| FR-7.9 | **feature 00041** — คำตอบของร้านใช้โทน info ไม่ใช่เขียว: เป็นคำพูดของร้าน ไม่ใช่ข้อเท็จจริงที่ระบบยืนยันได้ (Verified-Means-Green) และไม่มี badge "ตอบแล้ว" สีเขียวรายแถว — คำตอบที่แสดงอยู่คือหลักฐานในตัวมันเอง | Should |

### FR-8: Buyer History Linking

| ID | ข้อกำหนด | Priority |
|----|---------|----------|
| FR-8.1 | Buyer ไม่สมัคร → เก็บ buyerContact (phone/email) ทั้งใน order และ reviewerContact | Must |
| FR-8.2 | สมัครภายหลัง → auto-link: phone match (phone-OTP signup) / email match (FB signup) | Must |
| FR-8.3 | History ย้อนหลังแสดงครบทันทีหลัง link | Must |
| FR-8.4 | **Known limitation:** FB user ที่ไม่มี email → ไม่ auto-link (ดู PRD §7) | — |

### FR-9: Public Profile (Seller-centric)

> **Redesign (2026-05-23):** หน้า `/u/{username}` ถูก rebuild เป็น single-column Instagram-style card (max-width 640px) ตาม mockup ที่ user อนุมัติ. Spec เต็ม: `docs/superpowers/specs/2026-05-23-shop-public-profile-design.md`. Section ที่ตัดออกจากหน้า public (ตาม mockup): About card, Verification list, Reviews list — ย้ายให้ดูได้เฉพาะหน้า self

| ID      | ข้อกำหนด                                                                                                                                                                                              | Priority | สถานะ |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----- |
| FR-9.1  | ทุกคนมี `/u/{username}`                                                                                                                                                                               | Must     | **DONE** |
| FR-9.2  | แสดง: trust score, badges (seller-context เท่านั้น — SELLER/ANY audience), จำนวน order สำเร็จ, avg rating (≥3 reviews), completion rate                                                               | Must     | **DONE** |
| FR-9.3  | ถ้าเป็นร้าน → แสดงข้อมูลร้าน (ชื่อร้าน, bio/Shop.description, location/Shop.address, วันเข้าร่วม)                                                                                                  | Must     | **DONE** |
| FR-9.4  | เข้าดูได้โดยไม่ต้อง login (session=null ไม่ redirect)                                                                                                                                               | Must     | **DONE** |
| FR-9.5  | บัญชี buyer-only (isShop=false) → แสดง trust + verification badge + empty-state ชวนเปิดร้าน. **ไม่แสดง review-as-buyer; ไม่แสดง buyer-audience achievement** (buyer badge ดูได้เฉพาะหน้า self `/badges`) | Must     | **DONE** |
| FR-9.6  | **Trust Banner** — แสดง Deep tier name + cover ตาม trust level. **5-tier ตาม SSOT `docs/10 - Business Rules/Tier Lists.md`** (6 letter grade → 5 tier): A+ = **Deep Star** (ม่วง), A = **Deep Diamond** (ฟ้า), B+ = **Deep Gold** (ทอง), B = **Deep Silver** (เทา), C+D = **Deep Classic** (ส้ม, entry). ผูก `getTrustLevel(user.trustScore)` + helper `src/lib/trust-tier.ts`. ห้าม hardcode mapping ใหม่ — ยึด Tier Lists.md | Must     | **DONE** |
| FR-9.7  | **Product Grid** — แสดง active products ≤9 (isActive=true, เรียง createdAt desc) ใน grid 3-col square; tile = รูปแรกจาก images[] + hover ชื่อ+ราคา; ร้านไม่มี active product → empty state ไม่ crash; buyer-only → ซ่อน section | Must     | **DONE** |
| FR-9.8  | **avgRating bug fix** — คำนวณจาก review **ทั้งหมด** ผ่าน `prisma.review.aggregate` (ไม่ใช้ `take=10` แบบเดิม); แสดงเฉพาะเมื่อ reviewCount ≥ 3 | Must     | **DONE** |
| FR-9.9  | **Verified chip** — แสดงเมื่อ maxVerifyLevel ≥ 1 (สีตาม level: L1=info, L2=success, L3=primary); ไม่มี verification → ซ่อน chip (ไม่แสดง "ยังไม่ยืนยัน") | Must     | **DONE** |
| FR-9.10 | **Cross-platform stats + On-time/Response time** — แสดงเป็น **placeholder ตัวอย่าง (hardcode)** พร้อมป้าย "ตัวอย่าง" ชัดเจน — **Phase 2:** เชื่อม real cross-platform API + deliveryDeadline tracking จริง | Phase 2 | PLACEHOLDER |
| FR-9.11 | **Follow + Chat FAB** — ปุ่ม disabled + tooltip "เร็ว ๆ นี้" — **Phase 2:** ต้องมี backend follow system + chat | Phase 2 | DISABLED |
| FR-9.12 | **ตัวจัดหน้าร้าน (feature 00035)** — ผู้ขาย (OWNER/ADMIN ของร้าน) จัดลำดับแท็บของหน้าโปรไฟล์ตัวเองได้ผ่าน `/public-profile/builder` (`ShopPageLayout.tabOrder`) — จัดได้แค่ **"ลำดับ"** เท่านั้น ปิด/ลบแท็บออกไม่ได้ (BR-PGB-01, D-9) แท็บที่ไม่มีข้อมูลจริงยังไม่ถูก render เหมือนเดิม (`computeVisibleTabKeys`/`applyTabOrder` — `src/lib/profile-tab-keys.ts`) | Must | **DONE** |
| FR-9.13 | **บล็อกเหนือแถบแท็บ (feature 00035)** — เพิ่มได้ 2 ชนิด: **เหรียญตราเด่น** (`UserBadge` ที่ `Badge.type='ACHIEVEMENT'` เท่านั้น สูงสุด 4 ใบ มีได้ 1 บล็อกต่อร้าน) และ **โพสต์ Facebook รายโพสต์** (มีได้หลายแถว โพสต์เดียวกันเพิ่มซ้ำในร้านเดียวกันไม่ได้) — เก็บใน `ShopPageBlock`; ต้นทางที่ถูกลบ (เหรียญถูกถอด/โพสต์หาย) หลุดออกจากผลลัพธ์เงียบ ๆ ไม่ทำหน้าร้านพัง | Must | **DONE** |
| FR-9.14 | **สวิตช์เผยแพร่หน้าร้าน (feature 00035)** — `ShopPageLayout.isPublished` ปิดแล้วผู้เยี่ยมชมทั่วไปเห็นหน้า "ปิดการแสดงผลชั่วคราว" (`ProfileUnavailable`, คืน 200 ไม่ใช่ 404) แต่เจ้าของ/ทีมงานร้านยังเห็นหน้าจริงเสมอ (`canAccessShop`); ร้านเดิมทุกร้านที่ไม่เคยตั้งค่านี้ = เผยแพร่โดย default (zero-regression) | Must | **DONE** |

> **feature 00035 (ตัวจัดหน้าร้าน):** รายละเอียดเต็ม `docs/20 - Features/00035 - Shop Page Builder/` (PRD/BRD/SRS/SDS/DATABASE/API/TestCase) — SRS/API/Data Model ที่นี่เป็น summary sync เท่านั้น

### FR-10: Admin Panel

| ID | ข้อกำหนด | Priority |
|----|---------|----------|
| FR-10.1 | Dashboard 8 metrics ครบ (ดู PRD §5) | Must |
| FR-10.2 | User management: list, filter, trust score | Must |
| FR-10.3 | Verification review: ดูเอกสาร, approve/reject + self-review block (FR-2.6) | Must |
| FR-10.4 | Order monitoring: filter ตามสถานะ | Must |
| FR-10.5 | Badge management: เพิ่ม/แก้ + criteria มีผล runtime (FR-4.3) | Must |
| FR-10.6 | Admin auth แยก subdomain. การได้สิทธิ์ admin = ตั้ง `isAdmin=true` ผ่าน DB seed (ไม่มี self-service) | Must |

---

## §2 Order Status State Machine

### 2.1 State Diagram

```
มีจัดส่ง (fulfillmentMode = SHIPPED):
  PENDING ──seller ใส่ tracking──▶ SHIPPED ──buyer กดรับของ──▶ CONFIRMED ✅ (นับ trust/badge)
  (00080 ออกแบบแล้ว: ส่งเอง "ใส่ tracking" ไม่เปลี่ยน status แล้ว — ต้องกด "จัดส่งแล้ว" จึงเป็น SHIPPED, ร้านกด "ส่งสำเร็จ" ปิดงานได้ · ดู §2.1a)

ไม่จัดส่ง (NO_SHIPPING: digital / service / subscription):
  PENDING ──buyer กดยืนยัน──▶ CONFIRMED ✅ (นับ trust/badge)

ยกเลิก (เฉพาะก่อน CONFIRMED):
  PENDING / SHIPPED ──seller ยกเลิก──▶ CANCELLED
  PENDING ──buyer ยกเลิก──▶ CANCELLED   ← buyer ยกเลิกได้เฉพาะ PENDING เท่านั้น

ร่างจากแชท (feature 00061 — ยังไม่ใช่ออเดอร์):
  DRAFTED ──ข้อมูลครบแล้ว/ผู้ขายกรอกต่อ──▶ PENDING
  DRAFTED ──ผู้ขายกด "ทิ้งร่าง" / ค้างเกิน 7 วัน──▶ CANCELLED
  🛑 DRAFTED ──▶ CONFIRMED **ถูกปฏิเสธ** · ไม่มีสถานะไหน transition **เข้า** DRAFTED ได้
```

| สถานะ | คำอธิบาย | ใครเปลี่ยน |
|-------|---------|-----------|
| PENDING | สร้าง order แล้ว รอ buyer ยืนยัน (phone-lock เป็น sub-state ของ PENDING ไม่ใช่ status เต็ม) | Seller (สร้าง) |
| SHIPPED | seller ใส่ tracking แล้ว (เฉพาะ fulfillmentMode=SHIPPED) | Seller |
| CONFIRMED | buyer ยืนยันรับของ/ยืนยัน order — **terminal สำเร็จ ชื่อเดียวทั้งสอง path** | Buyer |
| CANCELLED | ยกเลิกก่อน CONFIRMED — เก็บ `cancelInitiator` (seller \| buyer) | Seller / Buyer |

**กติกา:**
- terminal เดียว = `CONFIRMED` (ไม่มี COMPLETED / DELIVERED / BUYER_CONFIRMED แยก — เพื่อความง่ายและไม่ให้ seller กด 2 จังหวะ)
- trust score / achievement badge / Zero Complaint นับที่ `CONFIRMED`
- **Zero Complaint:** นับเฉพาะ **seller-initiated cancel** — buyer-initiated cancel ไม่ลงโทษ seller
- **Buyer-cancel rule:** buyer ยกเลิกได้เฉพาะ status = `PENDING` เท่านั้น; เมื่อ SHIPPED แล้ว buyer ยกเลิกไม่ได้ (เหลือแค่ "ยืนยันรับของ"); CONFIRMED/CANCELLED = terminal
- ยกเลิกหลัง CONFIRMED ไม่ได้ (terminal). MVP **ไม่มี dispute system** (Phase 2)
- SUBSCRIPTION: แต่ละรอบบิล (cycle) สร้าง order ย่อยที่เดิน PENDING→CONFIRMED ของตัวเอง
- 🛑 **แก้ข้อความที่ไม่ตรงโค้ด (พบระหว่าง 00073 · 2026-10-11):** โค้ด `cancelOrder` **ไม่มี** กติกาแยกฝั่งผู้ซื้อ — `VALID_TRANSITIONS.SHIPPED` มี `CANCELLED` ⇒ ผู้ซื้อยกเลิกใบ SHIPPED ได้ในโค้ดปัจจุบัน (ข้อ "Buyer-cancel rule" ด้านบนจึงเป็นเจตนา ไม่ใช่พฤติกรรมจริง — งานแยก ไม่แตะในรอบนี้)

### 2.1a ส่งเอง 3 ขั้น (feature 00080 · ออกแบบแล้ว 2026-10-18 · ยังไม่ implement)

> เขียนจาก SDS/SRS ของ 00080 ไม่ใช่จากโค้ด — ตรวจกับโค้ดอีกครั้งเมื่อ dev เสร็จ · เอกสารเต็ม `docs/20 - Features/00080 - Manual Shipment Dispatch Steps/`

ใบ **ส่งเอง** (มีแถว `ShipmentTracking` และไม่มี live iShip) เดิน 3 ขั้นที่ร้านเลื่อนเอง **โดยไม่เพิ่มค่า `Order.status`** (TD-001):

```mermaid
stateDiagram-v2
    PENDING --> PENDING: POST /ship (บันทึกเลข = ขั้น รอจัดส่ง)
    PENDING --> SHIPPED: POST /dispatch "จัดส่งแล้ว" (ส่งเอง)
    SHIPPED --> CONFIRMED: POST /delivered "ส่งสำเร็จ" (ส่งเอง, นับเท่าลูกค้ายืนยัน)
    PENDING --> CONFIRMED: ลูกค้ายืนยัน
    SHIPPED --> CONFIRMED: ลูกค้ายืนยัน
    PENDING --> CANCELLED: ยกเลิก
    SHIPPED --> CANCELLED: ยกเลิก
```

- **"รอจัดส่ง" = ขั้นที่คำนวณ** (`ShippingStageKey = AWAITING_DISPATCH`): `status = PENDING` + มีแถว `ShipmentTracking` + ไม่มี live iShip · ไม่ใช่ค่าที่เก็บ
- `POST /ship` (บันทึกเลข) **ไม่เปลี่ยน `status` อีกต่อไป** (เดิม PENDING→SHIPPED) · `PATCH /ship` แก้เลขได้ทั้ง PENDING และ SHIPPED
- "จัดส่งแล้ว": PENDING→SHIPPED + `ShipmentTracking.dispatchedAt` + `OrderEvent MANUAL_DISPATCHED` · "ส่งสำเร็จ": SHIPPED→CONFIRMED + `OrderEvent SELLER_DELIVERED` + `runPostConfirmEffects` (ยอดขาย · Trust Score · เหรียญ ชุดเดียวกับลูกค้ายืนยัน) · ทั้งสองเป็น conditional update ที่ idempotent
- ลูกค้ายืนยันได้ทุกขั้น (เหมือนเดิม) · ยกเลิกได้ก่อนสำเร็จ · ไม่มีขั้นย้อน · ใบเก่า (SHIPPED ส่งเอง `dispatchedAt` NULL) ไม่ถูกย้อนและกด "ส่งสำเร็จ" ได้
- ใบที่มี live iShip **ไม่อยู่ใต้กฎนี้** (iShip ชนะ) · ร้านบริการไม่เกี่ยว
- ตัวตัดสินเดียว `src/lib/manual-shipment.ts` (`isManualShipment` · `canMarkDispatched` · `canMarkDelivered`) + `deriveShippingStage`

### 2.1b ร้านปิดพัสดุที่มีปัญหา — กอง `DELIVERY_FAILED` (feature 00085 · implement แล้ว 2026-10-26)

พัสดุ **ขาไป** (iShip/Flash, `ACTIVE_FORWARD_SHIPMENT`) ที่อยู่กอง PROBLEM ร้านกด "ยืนยันปิดพัสดุ" ได้ — **ไม่เปลี่ยน `Order.status`** (คงเดิม, BR-ISHIP-41) ไม่ใช่ค่าที่เก็บใน status แต่เป็นคอลัมน์ `OrderShipment.problemClose*` (§6.76) แล้วกองถูกคำนวณจากมัน:

```mermaid
stateDiagram-v2
    [*] --> PROBLEM: carrierStatus=issue หรือ problemAt ไม่ว่าง
    PROBLEM --> DELIVERY_FAILED: ปิด · ระบบตัดสิน A (ไม่ถึงผู้รับ / ไม่มีหลักฐาน)
    PROBLEM --> DONE: ปิด · ระบบตัดสิน B (ถึงผู้รับแล้ว คืนไม่สำเร็จ)
    DELIVERY_FAILED --> PROBLEM: เลิกปิด (DELETE)
    DONE --> PROBLEM: เลิกปิด (DELETE)
```

- **ปุ่มปิดแสดงเมื่อ** `canCloseParcelProblem` = ok: ขาไป ∧ `status='CREATED'` ∧ ไม่ dry-run ∧ ยังไม่ปิด ∧ `holdsParcelProblem(...,false)` ∧ ออเดอร์ ∉ {CANCELLED,RETURNED,DRAFTED} ∧ `fulfillmentMode='SHIPPED'` ∧ ไม่ใช่ร้านบริการ
- **ระบบตัดสินช่วงที่หาย** (`decideLossPhase`): `deliveredAt` → `ShipmentEvent` ถึงผู้รับ → `Order.status='CONFIRMED'` ⇒ B (`LOST_ON_RETURN`) · ไม่มีหลักฐานเลย ⇒ A (`DELIVERY_FAILED`) — ร้านเลือกได้แค่ **เหตุผล** (`FIRE/LOST/DAMAGED/OTHER`) ไม่ได้เลือกผล
- **กองที่ได้:** ผล A → `ShippingStageKey = DELIVERY_FAILED` ("ส่งไม่สำเร็จ" เทา — จบแล้วแต่ไม่ใช่ความสำเร็จ จึงไม่ใช่ `DONE`/ไม่ใช่งานค้าง) · ผล B → `DONE` (+ ป้ายรอง "ส่งสำเร็จ · คืนไม่สำเร็จ" ในแผงพัสดุ) · ชิปแถวแชท: A → `OrderStageKey = DELIVERY_FAILED` · B → `DELIVERED` · แสดง 3 วันนับจากเวลาปิด
- **ลำดับใน `deriveShippingStage`:** สาขา "ปิดแล้ว" อยู่ใน `if (hasShipment)` เป็น **สาขาแรก เหนือ RETURNED/PROBLEM/terminal** (ใต้ DRAFTED / `fulfillmentMode` / CANCELLED|RETURNED เดิม) — ขนส่งส่งสถานะมาต่อ (เช่น `return_success`) กองไม่ขยับเอง; ถ้าสถานะใหม่ขัดกับที่ร้านบันทึก แผงขึ้นแถบเตือน + ปุ่ม "เลิกปิด" (§8.19 `hasParcelCloseConflict`)
- `deriveOrderStage` (ชิปแถวแชท) ใช้ตรรกะเดียวกัน · ฉบับ SQL (`order-stage-sql.ts`: `buildProblemHoldSql(carrierStatus, problemAt, problemClosedAt)` ขึ้นต้น `<arg3> IS NULL AND (...)` — ผู้เรียกใน `CASE` ส่ง **`c.problemCloseOutcome`** เข้าช่อง arg3 (ใช้ได้เพราะ CHECK coherent บังคับ null คู่กัน) · `StageSqlColumns.problemCloseOutcome` บังคับ · `CASE hasShipment` เพิ่ม 2 WHEN ก่อน RETURNED: `outcome=DELIVERY_FAILED→'DELIVERY_FAILED'` / `LOST_ON_RETURN→'DONE'` โดยค่า literal ดึงจาก `PARCEL_CLOSE_OUTCOMES` ผ่าน `lit()`) ผูกกับฉบับ TS ด้วยเทส parity `src/lib/__tests__/order-stage-sql.test.ts`
- **เงิน:** ดู §7.13 (กติกายอดขาย) — A/B+COD/B+คืนเงิน = ไม่นับยอดขาย · B+โอน+ไม่คืนเงิน = นับ
- **เลิกปิดได้** (`DELETE`) ตราบที่ออเดอร์ยังไม่ CANCELLED/RETURNED/DRAFTED — ยอดและกองคำนวณสดทันที ไม่มี cache

### 2.2 ร้านบริการ (SERVICE_QUEUE) — flow 4 ขั้น (feature 00073 · 2026-10-11)

`Order.status` ของร้านบริการเดินแค่ `PENDING → CONFIRMED` (ไม่มี SHIPPED — บังคับ `NO_SHIPPING` ตั้งแต่สร้าง) แต่ **"ร้านปิดงาน" เป็นสถานะแยก** ที่ `Order.serviceClosedAt`:

```mermaid
flowchart LR
  A[1 ร้านสร้างงาน<br/>PENDING · appointmentStatus SCHEDULED/null] --> B[2 ลูกค้ายืนยันนัด/ขอเลื่อน<br/>ไม่บังคับ]
  A --> C
  B --> C[3 ร้านปิดงาน<br/>serviceClosedAt + COMPLETED/NO_SHOW + เงิน<br/>เงินภายในนับ]
  C --> D[4 ลูกค้ายืนยัน<br/>status CONFIRMED · รีวิว<br/>โปรไฟล์สาธารณะนับ]
  A -. ลูกค้ายืนยันก่อน .-> E[CONFIRMED · ยังไม่ปิด] --> C
  C -. เปิดงานอีกครั้ง O6 ก่อนลูกค้ายืนยัน .-> A
```

- **ยอดขาย/เงินภายในร้านบริการทุกจอ** = งานที่ `serviceClosedAt IS NOT NULL` และ `status NOT IN (CANCELLED, RETURNED, DRAFTED)` ตัดช่วงด้วย **วันปิดงาน** (`src/lib/order-revenue.ts` `revenueWindowWhere`/`countsAsRevenueFor`/`serviceRevenueOrderWhere` · SQL `revenueOrderSqlFor`) — ร้านอื่นใช้ `revenueOrderWhere` + `createdAt` เดิมเป๊ะ
- ไม่มาตามนัด: ยอด = มัดจำที่รับไว้และไม่ถูก void (เก็บมัดจำ) · คืนมัดจำ = void รายการพร้อมเหตุผล ⇒ ยอด 0 · ไม่มีต้นทุน
- **หน้าร้านสาธารณะ** (งานสำเร็จ · Trust Score · รีวิว) ยังนับที่ `status = CONFIRMED` เท่านั้น
- ด่าน: ลูกค้ายืนยันงาน NO_SHOW ไม่ได้ (`ServiceJobNoShowConfirmError`) · ยกเลิกงานที่ปิดแล้วไม่ได้ · แก้ไข/เลื่อนนัดงานที่ปิดแล้วไม่ได้ (`ServiceJobClosedLockedError`) · ต้องเปิดงานอีกครั้งก่อน
- cron ยืนยันอัตโนมัติ 3 ตัวไม่แตะร้านบริการโดยโครงสร้าง (ต้องมีพัสดุ/PICKUP ของ ONLINE_SALES) — ไม่ได้แก้ cron
- หลังร้านปิดงาน (มติ 2026-10-11 รอบ 2): ส่งคะแนน = ยืนยันรับบริการ (`createReview` → `confirmOrder` เมื่อ `reviewConfirmsServiceJob`) · ลูกค้าดูใบเสร็จเองได้เมื่อปิดงาน + ชำระครบ (`canBuyerViewReceipt`) · "ขายแล้ว/ขายดี" ของร้านบริการนับเฉพาะงานที่ปิดแล้วว่าให้บริการจริง (`serviceDeliveredOrderWhere`) · ฟีดกิจกรรมมีเหตุการณ์ `SERVICE_CLOSED` (ไอคอน ✓ ในวงกลม)
- **ตั้งค่ารายงาน (เฟส B)**: `Shop.reportSettings Json?` (null = ค่าตั้งต้น = เหมือนก่อนมีฟีเจอร์) · ร้านบริการ + เจ้าของเท่านั้น (F1) · `src/lib/report-settings.ts` เป็นตัวตัดสินเดียว (สวิตช์ รับเงิน/ค้างรับ · มัดจำล่วงหน้า · จำนวนงาน · ต้นทุนอะไหล่ · ค่าใช้จ่ายร้าน · กำไรขาดทุน · รูปแบบกราฟ · ช่วงเริ่มต้น) · เปลี่ยนแค่การแสดงผล ไม่เปลี่ยนวิธีนับเงิน · รายงานกลุ่ม LINE ไม่อ่าน (2026-10-14: รายงานกลุ่ม LINE ของร้านบริการนับยอดแบบร้านทั่วไป — ทุกใบที่ไม่ยกเลิก ตามวันเปิดบิล · ยืนยันแล้ว + รอยืนยัน · ไม่รอปิดงาน · ไม่มีบรรทัด "ยังไม่ปิดงาน") · ร้านอื่น `resolveReportSettings` คืนค่าตั้งต้นเสมอ · **FR-014/016 (2026-10-12):** `unclosedDisplay` OFF/CARD(ค่าตั้งต้น)/ALL = งานที่ยังไม่ปิด (ตามวันเปิดบิล · ไม่ใช่ยอดขาย) บนการ์ด/คอม/รายงานยอดขาย/ชีต//sales · สีทุกจอจากตัวกลาง `src/lib/finance-colors.ts` (เขียว นับแล้ว · เหลือง ยังไม่ปิด · ฟ้า ค้างรับ · น้ำเงิน จำนวน · แดง เงินออก · เทา อื่น ๆ)
- **ต้นทุนต่อออเดอร์ (00096 P2 · 2026-11-16)**: `Shop.variableCosts Json?` (null = 0 ทุกช่อง = ตัวเลขเท่าเดิม) · 4 ช่อง `packagingPerOrder` (บาท/ใบ 0–100,000) · `codFeePct` · `paymentFeePct` · `commissionPct` (% 0–100) · สูตรเดียว `orderVariableCost` ใน `src/lib/variable-cost.ts`: แพ็ก + ยอด × (ค่าธรรมเนียมตามวิธีชำระ + คอม%) — COD ใช้ `codFeePct` เฉพาะใบที่ไม่มี `Shipment.codFee` จาก iShip · เงินสด = 0 · อื่น ๆ = `paymentFeePct` · ใบไม่มาตามนัด/ปิดแบบไม่นับยอด = 0 · **หักจากกำไรสุทธิ** (`getPnlReport.variableCost` รวมใน `totalExpense`) ⇒ หน้ากำไรขาดทุน · ภาพรวมธุรกิจ · รายงานกลุ่ม LINE · กราฟการเงินร้านบริการ · รายงานโฆษณา (00091/00096) · **ไม่หัก** ใน "กำไรจากการขาย" ของชีตยอดขาย (นิยามเดิม: ไม่หักค่าใช้จ่ายอื่น) · ทุกประเภทร้าน · เจ้าของเท่านั้น (F1)
- **กราฟการเงิน 3 แบบ (เฟส B)**: `GET /api/seller/finance-chart` (`finance-chart.service` ต่อจาก `getSalesSeries` + Expense + ค่าส่งคืน — ผลรวมเท่า `getPnlReport` มีเทส parity) · ช่วง MONTH/M3/M6/M12/YEAR
- รายละเอียด: `docs/20 - Features/00073 - Service Four-Step Flow/`
- **00078 (2026-10-17) — หน้ายอดขายและกำไรร้านบริการใหม่** (แทนการ์ด/ชีต 3 แท็บ/`/sales` 3 แท็บ/หน้าตั้งค่าหลายสวิตช์ของเฟส B): ตัวกลาง `src/lib/service-report/{words,view-model,chart-options}.ts` + ตัวโหลด `service-report.service` (ต่อจาก `getSalesSeries` — เพิ่ม `unclosedCounts` ในทางร้านบริการเท่านั้น) · ตั้งค่าเหลือ 2 ข้อ (`headline` ยอดขาย/กำไร · `chartStyle` แท่ง/เส้น · ค่าตั้งต้น ยอดขาย + แท่ง) — `resolveReportSettings` ร้านบริการคืนค่าตั้งต้นทุกสวิตช์อื่น (RECEIVED→ยอดขาย · AREA→เส้น · GROUPED→แท่ง) และ PATCH merge ทับ JSON ดิบ (ไม่ลบคีย์เดิม) · `/sales?tab=expense` → `/expenses` · เมนู/หัวจอ `/sales` ร้านบริการ = "ยอดขายและกำไร" (`FINANCE_MENU_LABEL`) · โค้ด `/sales` 3 แท็บเดิม (+ `ServiceFinanceChart`/`finance-chart`) ยังอยู่ในไฟล์แต่ร้านบริการไม่เข้าทางนั้นแล้ว · ไม่มี migration · รายละเอียด `docs/20 - Features/00078 - Service Report Redesign/`
- **00082 (2026-10-23) — ลูกค้ายืนยันรับบริการ = ปิดงาน + ชำระครบ** (ร้านบริการเท่านั้น · มติ user 2026-10-21/23): `confirmOrder` (ทางเข้าเดียวของเว็บ/แอป/ส่งคะแนน) เรียก `settleServiceJobOnBuyerConfirm` ในทรานแซกชันเดียวกับการยืนยัน — ร้านยังไม่ปิด ⇒ `serviceClosedAt` = เวลายืนยัน · มีนัด ⇒ `COMPLETED` · ไม่ตรวจเวลานัด · ยอดค้าง > 0 (รวมใบที่ร้านปิดแบบค้าง) ⇒ `OrderPayment BALANCE · method OTHER · note "ลูกค้ายืนยันรับบริการและชำระแล้ว" · receivedByUserId = ลูกค้า` ⇒ ลูกค้าเปิดใบเสร็จได้ทันที · `SERVICE_CLOSED` meta `closedBy: "BUYER"` (ป้าย event เปลี่ยนเป็น "ปิดงาน") · ไม่จองข้อความ "ร้านให้บริการแล้ว" · 🛑 ข้อยกเว้นกฎ 00050 "ระบบห้ามบันทึกรับเงินเอง" (ร้าน void ได้ตามเดิม) · สถานะ "ลูกค้ายืนยันแล้ว · รอร้านปิดงาน" ไม่เกิดกับใบใหม่ · migration ข้อมูล `20261023100000_00082_service_buyer_confirm_settle` ปิด/บันทึกเงินใบเก่าตามวันที่ลูกค้ายืนยัน · ไม่เปลี่ยน schema/API · รายละเอียด `docs/20 - Features/00082 - Service Buyer Confirm Closes Job/`

### 2.2 Data Visibility — Order Link (`/o/{token}`)

| ผู้เข้าชม | เห็นอะไร |
|----------|---------|
| ทั่วไป (ก่อน unlock) | ข้อมูลสินค้า, ราคา, trust score ร้าน + ช่องกรอกเบอร์ (phone-lock) |
| Buyer (unlock แล้ว / มาจาก SMS phone-bound) | รายละเอียดเต็ม + ปุ่มยืนยัน (PENDING/SHIPPED) + **ปุ่มแนบสลิป (PENDING เท่านั้น, optional)** + **ปุ่มยกเลิก (PENDING เท่านั้น)** |
| Seller (เจ้าของ) | ทุกอย่าง + ข้อมูล buyer + ปุ่มจัดการสถานะ |

---

## §3 Page Map & Routing

### 3.1 Subdomain Strategy

| Subdomain (prod / dev) | ใช้สำหรับ | Session |
|---|---|---|
| `deepthailand.app` / `deepth.local:4000` | Public + Buyer | Buyer session |
| `seller.deepthailand.app` / `seller.deepth.local:4000` | Seller (ต้องเปิดร้าน) | Seller session |
| `admin.deepthailand.app` / `admin.deepth.local:4000` | Admin | Admin session |

Account เดียวกัน login/session แยกตาม subdomain (host-scoped cookie). routing ใน `src/proxy.ts`.

### 3.2 Public (`deepthailand.app`)

| Page | Path |
|------|------|
| Landing | `/` |
| Pricing | `/pricing` |
| Sign-in / Sign-up / Verify OTP | `/auth/sign-in`, `/auth/sign-up`, `/auth/verify-otp` |
| FB OAuth callback loading page | `/auth/callback/facebook` — Paces spinner รอ session → redirect /dashboard |
| Public Profile (ร้าน PERSONAL/ทุกคน) | `/u/{username}` |
| Public Profile (ร้าน BUSINESS) | `/b/{slug}` — component เดียวกับ `/u/{username}` (`ShopProfile.tsx`, feature 00028; entry นี้ sync เข้า SRS พร้อมงาน 00035 เพราะทั้งคู่ใช้ publish gate/draft mode เดียวกัน) |
| Public Order (UUID) | `/o/{token}` |
| Public Order (SMS short-code) | `/o/{12-char-code}` → redirect ผ่าน `/api/o/sms/{code}` → `/o/{uuid}` |
| SMS Link Invalid / Error | `/o/link-invalid` |
| Privacy Policy | `/privacy` — public, ไม่ต้อง login, static Server Component — Meta App Review (Privacy Policy URL) |
| Data Deletion Instructions | `/data-deletion` — public, ไม่ต้อง login, static Server Component — Meta App Review (User Data Deletion URL); request via email, ดำเนินการภายใน 30 วัน |
| Terms of Service | `/terms` — public, ไม่ต้อง login, static Server Component — Meta App Review (Terms of Service URL); ข้อกำหนดการใช้บริการ 10 หัวข้อ |

> **feature 00035 (ตัวจัดหน้าร้าน) — โหมด draft preview:** `/u/{username}?builderDraft=1` และ `/b/{slug}?builderDraft=1` mount `BuilderPreviewBridge` (ฟัง `postMessage` จาก builder iframe) **เฉพาะเมื่อผู้เปิดเป็นเจ้าของ/ทีมงานร้าน** (`canAccessShop`) — query param เองไม่มีผลด้าน authorization ใด ๆ ผู้เยี่ยมชมทั่วไปเดา URL เดียวกันเห็นหน้าปกติเป๊ะ (ไม่มี Bridge ห่อ). `generateMetadata` ใส่ `robots:{index:false,follow:false}` เฉพาะ URL รูปแบบนี้ (ไม่ผูกกับสิทธิ์ — กัน search engine เก็บ URL พรีวิวไว้เฉย ๆ)

> 🛑 **สถานะจริง ณ 2026-09-05:** ชั้นกฎ + สคีมา + service + **API ครบ 16 endpoint** + cron
> `inspection-lifecycle` ขึ้นแล้ว (T1-T10, T15) · เหลือหน้าจอ 4 surface และการรัน Impeccable
> · 🛑 **ยังเปิดขายจริงไม่ได้** — ราคายังไม่มีมติ (`INSPECTION_PRICING_IS_DRAFT=true` และ
> `assertInspectionPricingDecided()` โยน `PRICING_NOT_DECIDED` บน production) และข้อตรวจอัตโนมัติ
> ของขั้นที่ 1 **บันทึกผลได้ครบทั้ง 6 ข้อแล้ว** ตั้งแต่ 2026-09-06 (ปิด OQ-12/OQ-13: อายุบัญชี
> ≥ 30 วัน · อัตราตอบแชท ≥ 80% ที่ผ่านเกณฑ์ตัวอย่างขั้นต่ำของ `resolveChatResponse()` มาก่อน ·
> ประกาศซ้ำ = เทียบ sha256 ของรูปข้ามร้าน ตัดสินรายหลัง)
> · คอลัมน์/ตารางที่เพิ่มหลังจาก T3: `InspectionRound.summary` (migration `20260905120000`) และ
> **ตาราง `RoomImageFingerprint`** (migration `20260906120000`) — `fileId @unique` · `sha256` (null =
> แฮชไม่สำเร็จ ไม่ใช่ยังไม่เคยลอง) · `firstListedAt` = `Room.createdAt` ที่ใช้ตัดสินว่า **ใครประกาศก่อน**
> (ถ้าไม่มีคอลัมน์นี้ เหยื่อที่ถูกก็อปรูปจะตกเป็น "ไม่ผ่าน" พร้อมกับคนก็อป) · เขียนโดย
> `hashPendingRoomImages()` ซึ่ง cron `inspection-lifecycle` เรียกเป็น **งานแรกของรอบ** และครอบ
> **ทุกร้านที่มีที่พัก ไม่ใช่เฉพาะร้านที่ซื้อแผน** (คลังเทียบที่มีแต่ร้านที่จ่ายเงิน = ไม่มีวันเจออะไร)
> **feature 00060 (แผนการตรวจสอบร้านค้า) — backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ:** เมื่อ implement แล้ว `/u/{username}`
> และ `/b/{slug}` จะมีบล็อกผลตรวจ + ไทม์ไลน์เพิ่ม (อ่านผ่าน RSC/service call ตรง **ไม่มี public API
> endpoint** — ดู §7.19) แสดงเฉพาะร้าน `vertical='LODGING'` ที่เคยสมัครแผน (มีแถว `InspectionPlan`)
> เป็นบล็อกคนละคำจาก Trust Tier เสมอ (ห้ามยืมคำ/ผสมคะแนน — ดู `CONTEXT.md` หัวข้อ "ความน่าเชื่อถือ:
> สองแกน") หลักฐานที่ `visibility='PRIVATE'` ต้องไม่หลุดเข้า flight payload ของหน้านี้ไม่ว่ากรณีใด

### 3.3 Buyer (`deepthailand.app/...`) — ต้อง login

| เมนู | Path |
|------|------|
| Dashboard | `/dashboard` |
| My Orders | `/orders` |
| My Reviews | `/reviews` |
| Badges & Progress | `/badges` |
| Verification | `/settings/verification` |
| Profile | `/settings/profile` |

### 3.4 Seller (`seller.deepthailand.app/...`) — login แยก + ต้องมีร้าน

| เมนู | Path |
|------|------|
| **Onboarding (บังคับ, needsOnboarding=true)** | **`/onboarding`** |
| Dashboard | `/dashboard` |
| Sales (analytics) | `/sales` |
| **ผลงานแอดมิน (feature 00059)** | **`/reports/agents`** และ **`/reports/agents/[agentId]`** — `[agentId]` = `User.id` ของคนในร้าน · ผู้ที่ไม่ใช่เจ้าของ (ไม่มี F1 — 00071 P1 แทนธง `staffCanViewFinance` ที่เลิกอ่านแล้ว) เปิดของคนอื่นไม่ได้ (เห็นจอปฏิเสธ ไม่ใช่ 404) และไม่เห็นคอลัมน์ยอดขาย |
| **สรุปโฆษณา (feature 00094)** | **`/reports/ads-summary`** — `?from=&to=&shopChannelId=` (ตัวแปลงช่วงเดียวกับ `/reports/ads`) · ทุก `Shop.vertical` · **F1 เจ้าของร้านเท่านั้น** · 🛑 ไม่มีตัวนับของตัวเอง (HR16): ยอดขาย/คำสั่งซื้อ/แชทเข้าร้าน/ค่าโฆษณา/ROAS/ต้นทุนต่อออเดอร์ = `getAdSalesReport` (00091) · impressions/clicks/แชท (Meta)/reach = Meta Insights (00093 Q1/Q2 + รายวันระดับบัญชี) · โครงแคมเปญ→ชุด→โฆษณา = Meta entities (campaigns/adsets/ads — แคช 15 นาที ไม่เก็บลงฐาน) · ต้นทุนสินค้า = `OrderItem.cost` หักคืนด้วย `costNetOfReturns` ของใบชุดเดียวกับยอดขาย (บรรทัดไม่มีต้นทุน → กำไร = "ข้อมูลไม่เพียงพอ") · คำแนะนำ = กฎ R1–R8 pure (`src/lib/ad-summary/insights.ts`) ไม่ใช้ LLM · สัญญาข้อมูล `src/lib/ad-summary/types.ts` · ไม่มี migration |
| **ยอดขายตามโฆษณา (feature 00091)** | **`/reports/ads`** — `?from=&to=&shopChannelId=` (ไม่ระบุช่วง = 30 วันล่าสุด · เพดานช่วงเดียวกับ `/reports/agents` `MAX_RANGE_DAYS`=92 วัน — เกินแล้วหั่นพร้อมแถบแจ้ง) · ทุก `Shop.vertical` · **F1 เจ้าของร้านเท่านั้น** (`gatePage(session,'F1')` + ทะเบียน `route-capabilities`) · 🛑 **ยอดขาย = ตัวเดียวกับ `/reports/products` (HR16)**: ใบที่นับ = `salesOrderWhere()` · ยอดรายใบ = Σ `qty × price` หลังหักคืนบางส่วน (ไม่รวมส่วนลด/VAT ระดับใบ) ⇒ ยอดจากแอด + ยอดที่ไม่ใช่แอด = ยอดรวมของรายงานยอดขายรายสินค้าในช่วงเดียวกัน (เทส parity `ad-sales-report.db.test.ts`) · แชทจากแอด = ห้องที่มีการคลิก `ConversationAdReferral` (source ADS) ของแอดนั้นในช่วง (ห้องเดียวคลิกซ้ำ = 1) · คำสั่งซื้อ = ใบที่นับเป็นยอดขายและ `Order.adId` = แอดนั้น · ยกเลิก/คืน = `status IN (CANCELLED,RETURNED)` ตามวันสร้าง |
| **ยอดขายรายสินค้า (feature 00063)** | **`/reports/products`** — รายงานไทม์ซีรีส์รายเดือน รับ `?month=YYYY-MM` (ไม่ระบุ = เดือนปัจจุบันเวลาไทย · ผิดรูป/เกินขอบ = ถอยมาเดือนปัจจุบัน + แถบแจ้ง **ไม่ throw ไม่ 404**) · 🛑 **เห็นเฉพาะ `Shop.vertical='ONLINE_SALES'`** และด่านอยู่ที่ `resolveProductReportAccess()` ฝั่งเซิร์ฟเวอร์ ไม่ใช่แค่ซ่อนเมนู — ร้านประเภทอื่นเข้า URL ตรงเห็นการ์ดข้อความ ไม่ redirect เงียบ และ **ไม่มี query ยอดขายเกิดขึ้นเลย** · สิทธิ์ตัดสินที่ `resolveProductReportAccess()` ด้วย F1 (เจ้าของเท่านั้น — 00071 P1 เลิกอ่านธง `Shop.staffCanViewFinance` แล้ว) · 🛑 นิยาม "ขายแล้ว" ของหน้านี้ = `OrderItem` ของ `Order.status != 'CANCELLED'` (ชุดเดียวกับ `getBestSellerProducts()`) **ไม่ใช่** `revenueOrderWhere` ของ `/sales` ⇒ ตัวเลขสองหน้าไม่เท่ากันโดยตั้งใจ และหน้าจอต้องแสดง `SALES_BASIS_NOTE` เสมอ (HR16) · **ไม่มี API endpoint ใหม่ ไม่มี migration ไม่มี index ใหม่** |
| Products | `/products` |
| Categories | `/categories` |
| Customers | `/customers` |
| **Customer profile** | **`/customers/[id]`** — 🛑 `[id]` เป็น **opaque row key** จาก `makeCustomerRowKey` (`c-{customerId}` / `u-{buyerUserId}` / `g-{sha256(contact)}`) **ไม่ใช่ `Customer.id`** · ลูกค้าจำนวนมากยังไม่มีแถว `Customer` (ออเดอร์เก่าก่อน 00014 / guest เบอร์ผิดรูปแบบ) ถ้าบังคับเป็น `Customer.id` คนกลุ่มนั้นจะกดแถวในลิสต์แล้วไม่มีหน้าให้ไป · `guest-unknown` **ไม่ถือเป็น key ที่ใช้ได้** (match ลูกค้าหลายคนพร้อมกัน) → 404 (feature 00057) |
| Orders | `/orders` |
| Create Order | `/orders/new` |
| Reviews | `/reviews` |
| Badges & Progress | `/badges` |
| **เครดิต SMS (wallet)** | **`/wallet`** |
| **ตัวจัดหน้าร้าน (feature 00035, desktop เท่านั้น — CSS gate ที่ breakpoint `xl`/1280px)** | **`/public-profile/builder`** |
| Shop Settings | `/shop` |
| Verification | `/verification` |
| Auth (sign-in/sign-up/verify-otp/reset-pass/new-pass) | `/auth/*` |
| **แผนการตรวจสอบ (feature 00060 — backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ)** | **`/inspection`** — เฉพาะร้าน `vertical='LODGING'`; OWNER จัดการเต็ม ADMIN ดูอย่างเดียว |

| **ติดตามลูกค้า (feature 00066)** | **`/follow-ups`** — เมนู slug `seller:follow-ups` (icon `list-check`, กลุ่มเดียวกับ `/customers`) · 🛑 **เห็นทุก vertical** ห้ามใส่ slug นี้ใน `*_ONLY_SLUGS` · query `?mine=1&shopId=` (ลิงก์จาก push/bubble) · ไม่มีตัวเลขบนเมนู · ดู §7.22 |

**ส่งอัตโนมัติถึงลูกค้า (feature 00078 — เอกสารอนุมัติแล้ว 2026-10-17 · ยังไม่ implement)** — หน้า **`/settings/auto-notify`** (ไฟล์ `(paces)/seller/(dashboard)/settings/auto-notify/page.tsx` · ข้อยกเว้นของหมายเหตุ "ไม่มี `/settings/` prefix" ด้านล่างโดยเจตนา) · เมนู slug `seller:settings-auto-notify` · อ่านหน้า = **H1** (`gatePage`; TECHNICIAN/BILLING ไม่มี H1 → `NoPermissionCard`) · แก้ค่า = **X8** · 🛑 **กลุ่มเมนู sidebar ปรับเป็น 7 กลุ่ม** ตาม SDS TD-012: `seller-daily` · `seller-chat` (คงเดิม) · `seller-finance` · `seller-trust` · `seller-chat-settings` · `seller-setting` (คงเดิม) · `seller-team` — เลิก slug กลุ่ม `seller-analytics/manage/shops` และถอดกลุ่มว่างท้าย `resolveVisibleSellerMenu` (ชื่อรายการเมนูเดิม 3 หน้า "…อัตโนมัติ" และแถบล่างมือถือ `resolveMobileNav` ไม่เปลี่ยน — OOS-17) · ไม่มีหน้าใหม่อื่น (แถบแจ้งในห้องแชท/ฟอร์มสร้างออเดอร์เป็นคอมโพเนนต์ ไม่ใช่ route; `/orders/new` เต็มจอไม่ผูกห้อง — D-6) · ดู `docs/20 - Features/00078 - Chat Customer Signals & Auto Notify/{SRS,SDS}.md`

**จัดการแท็ก (feature 00083 — เอกสารอนุมัติแล้ว 2026-10-21 · ยังไม่ implement)** — หน้า **`/settings/tags`** (`(paces)/seller/(dashboard)/settings/tags/page.tsx` — ข้อยกเว้นของหมายเหตุ "ไม่มี `/settings/` prefix" เหมือน `/settings/auto-notify`) · เมนู "จัดการแท็ก" slug `seller:settings-tags` ในกลุ่ม CHAT ต่อจาก "ส่งอัตโนมัติถึงลูกค้า" · 🛑 **เห็นทุก vertical** ห้ามใส่ slug นี้ใน `*_ONLY_SLUGS` · เปิดหน้า/เรียก API = **H3** (OWNER, MANAGER; CHAT เข้า URL ตรง = `NoPermissionCard`/403) · ดู `docs/20 - Features/00083 - Auto Tag By Keyword/{SRS,SDS}.md`

**ส่งยอดขายให้ Meta — Conversions API (feature 00089 — ขึ้น `main` แล้ว: #228 `b1538b754` 2026-11-14 + #230/#231/#234 · ตรวจด้วย git log 2026-11-16)** — 3 หน้าใต้ `(paces)/seller/(dashboard)/settings/capis/` (ข้อยกเว้นของหมายเหตุ "ไม่มี `/settings/` prefix" เหมือน `/settings/tags`): **`/settings/capis`** (รายการเพจ Messenger + สวิตช์) · **`/settings/capis/[channelId]`** (รายละเอียดเพจ: dataset · เหตุการณ์ 12 ตัว · จังหวะ Purchase · กฎแท็ก→Lead) · **`/settings/capis/[channelId]/log`** (บันทึกการส่ง · ตัวกรอง `?status=&event=` · "โหลดเพิ่ม" แบบ cursor) · เมนู slug `seller:settings-conversions-api` กลุ่ม SETTING ต่อจาก "ช่องทางการขาย" · ทางเข้าเสริม: chip บนแถว Messenger ใน `/settings/channels` + แถวทางลัดหน้า "ร้านค้า" บนมือถือ (`role-nav.ts` `QUICK_LINK_URLS` + `ShopQuickLinks.tsx`) · เปิดหน้า = **X9** (เจ้าของเท่านั้น; อื่น = `NoPermissionCard`) · 🛑 ฟีเจอร์ปิด/ร้านนอกรายชื่อทดลอง (`isMetaCapiEnabled`) = `notFound()` **ก่อน** ด่านสิทธิ์ (ร้านต้องไม่รู้ว่ามีฟีเจอร์) และเมนู/ทางลัด/chip ซ่อน (`applyMetaCapiMenu` fail-closed) · ดู `docs/20 - Features/00089 - Meta Conversion API/{SRS,SDS,API,DATABASE,TestCase}.md`

**บอทติดตามยอดขาย (feature 00095 — implement แล้ว · sync 2026-11-16 จากโค้ด)** — 3 หน้าใต้ `(paces)/seller/(dashboard)/settings/sales-follow-bot/`: **`/settings/sales-follow-bot`** (2 แท็บ `?tab=bots` รายการบอท / `?tab=log` ประวัติการส่ง) · **`/settings/sales-follow-bot/new`** · **`/settings/sales-follow-bot/[id]`** · เมนู slug `seller:settings-sales-follow-bot` ("บอทติดตามยอดขาย" icon `target-arrow` · `src/lib/seller-menu.ts`) · 🛑 **ONLINE_SALES เท่านั้น** (อยู่ใน `ONLINE_SALES_ONLY_SLUGS`) และซ่อนเมื่อร้านไม่อยู่ใน `SALES_FOLLOW_BOT_SHOP_IDS` (`applySalesFollowBotMenu` fail-closed) · เปิดหน้า = **H2** (`gatePage(session,'H2')` ในไฟล์หน้าเอง) — บทบาทไม่ถึง = `NoPermissionCard` · ร้านนอกรายชื่อ/ไม่ใช่ ONLINE_SALES เข้า URL ตรง = หน้า "เร็ว ๆ นี้" (`gate.tsx::gateBotPage` — ไม่ใช่ 404/500) · ดู §5.7 · §6.82 · §7.37 · §9.19

**รายงานสรุปยอดเข้ากลุ่ม LINE (feature 00070)** — สถานะ ณ 2026-10-05 (ตรวจจากโค้ด): เมนู sidebar (`seller:line-reports`) + **`page.tsx` ของ 3 หน้าแรกมีในโค้ดแล้ว** (`(paces)/seller/(dashboard)/business/line-reports/{page,new/page,[groupId]/page}.tsx`) · ~~🛑 หน้า `/template` (ส่วนต่อขยาย EXT) = กำลังสร้าง ยังไม่ commit~~ **sync 2026-10-15: `page.tsx` ของ `/template` มีในโค้ดแล้ว (ดูตารางด้านล่าง) — ยังไม่ได้ตรวจสถานะ commit/ผล QA บนจอจริง**

| เมนู | Path | สถานะ |
|------|------|-------|
| รายการกลุ่ม (+ หน้าล็อกเมื่อแพ็กเกจไม่ ACTIVE) | `/business/line-reports` | มีในโค้ด |
| วิซาร์ดผูกกลุ่มใหม่ | `/business/line-reports/new` | มีในโค้ด |
| รายละเอียด/ตั้งค่ากลุ่ม | `/business/line-reports/[groupId]` | มีในโค้ด |
| จัดข้อความที่ส่งเข้ากลุ่ม (เต็มจอ — `(paces)/seller/(fullscreen)/business/line-reports/[groupId]/template`) | `/business/line-reports/[groupId]/template` | **มีในโค้ด** (sync 2026-10-15: พบ `page.tsx` + `TemplateBuilderClient.tsx` + `components/*` ใต้โฟลเดอร์นี้ — เดิมเขียนว่ากำลังสร้าง/ยังไม่มี `page.tsx`) · สวิตช์ "ปุ่มเปิดหน้าสรุปรายละเอียด" (EXT 2026-10-14) อยู่ใน `components/CanvasList.tsx` · ไม่ได้ตรวจสถานะ commit/การใช้งานจริง |
| **หน้า "สรุปรายละเอียด" สาธารณะ (EXT 2026-10-14)** — ไฟล์ `src/app/(public-report)/seller/lr/[token]/page.tsx` (route group `(public-report)` + root layout แยก) | `seller.<โดเมน>/lr/{token}` (proxy rewrite `/lr/…` → `/seller/lr/…`) | มีในโค้ด · **public ไม่มี session** · ลิงก์ถือแล้วเปิดได้ · หมดอายุ 00:00 ไทยของวันที่ 2 นับจากวันส่ง |

หน้า `/template` ใช้ layout `(fullscreen)` (ไม่มี sidebar/bottom nav) · segment ต้องชื่อ `[groupId]` เหมือน `(dashboard)/…/[groupId]` · 🛑 ห้ามมีไฟล์ชื่อ `template.tsx` ใน `src/app` (ชื่อสงวนของ Next — โฟลเดอร์ชื่อ `template/` ปลอดภัย)

เป็น static segment ใต้ `/business` ไม่ชน `business/[shopId]` และ **ไม่ถูกด่านเด้งออกของ `/business` root** (`business/page.tsx` เด้งออกในแอป) · เมนูเห็นเฉพาะ `staff.role === 'OWNER'` (`applyLineReportMenu`) · **ไม่ผูก** `hidePaidFeatures`/`hidePayments` · ทุก vertical เห็น (ห้ามใส่ใน `*_ONLY_SLUGS`)

> path ฝั่ง seller **ไม่มี** `/settings/` prefix (sync ตามโค้ดจริง)
> **force-redirect:** seller authed + `needsOnboarding` → proxy redirect ทุก route → `/onboarding` (ยกเว้น `/auth/*`, `/api/*`)

### 3.4a ผู้ตรวจ (feature 00060 — backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ)

> **หมายเหตุความไม่ตรงกัน:** เอกสารต้นทางของ feature 00060 (`DATABASE.md`/`API.md`) ไม่ได้ระบุ
> subdomain ที่แน่ชัดของบทบาทนี้ — component อยู่ใต้ `(paces)/inspector/**` (Paces เหมือน seller/admin)
> แต่ยังไม่ชัดว่าเสิร์ฟจาก `seller.*`, `admin.*`, หรือ subdomain ใหม่ — **ต้องตัดสินก่อน implement จริง**
> ไม่ใช่ contract ที่ล็อกแล้ว (path ด้านล่างเป็น path สัมพัทธ์ ยังไม่ผูก subdomain)

| เมนู | Path |
|------|------|
| คิวรอบตรวจของตน | `/inspector/rounds` |
| รายละเอียดรอบ + บันทึกผล | `/inspector/rounds/[id]` |

### 3.5 Admin (`admin.deepthailand.app/...`) — login แยก + isAdmin

| เมนู | Path |
|------|------|
| Dashboard | `/dashboard` |
| Users | `/users` |
| Verifications | `/verifications` |
| Orders | `/orders` |
| **เติมเครดิต SMS (topup queue)** | **`/topups`** |
| Badges | `/badges` |
| **โควตารับสมัคร + คิวรอบตรวจ (feature 00060 — backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ)** | **`/inspection/quota`**, **`/inspection/rounds`** |

### 3.6 Route Auth

**ทุก authed route ต้อง server-side guard (proxy/server) ไม่พึ่ง client-side อย่างเดียว.**
known-gap: ปัจจุบัน buyer `/orders` `/reviews` `/settings/*` ยัง client-only — ต้องแก้ (ดู PRD §7 Known Gaps #7).

**feature 00070 (รายงานกลุ่ม LINE):**
- `/business/line-reports` · `/new` · `/[groupId]` (+ `/[groupId]/template` — ดู §3.4) = **เจ้าของร้านเท่านั้น (L1: session + เป็น `Shop.userId` ของร้านใดร้านหนึ่ง)** · แพ็กเกจธุรกิจไม่ ACTIVE = เห็นหน้าล็อก + CTA ตามกฎ shell (เว็บ → `/business` · iOS → `/business/subscribe` · Android ไม่มี CTA/ราคา) · ไม่ใช่เจ้าของ = ไม่เห็นเมนู
- `POST /api/line-report/webhook` = **ไม่มี session** — authentication คือลายเซ็น LINE `x-line-signature` (`validateSignature`, timing-safe) ที่ route ตรวจเอง · ผิด/ไม่มี = 401 ก่อนแตะ DB
- `GET /api/cron/line-report-sweep` = `Authorization: Bearer ${CRON_SECRET}` (ว่าง = 401)
- **`seller.*/lr/{token}` (EXT 2026-10-14) = public ไม่มี session** — กุญแจคือ token ใน URL (128 บิต, เก็บ hash) · `proxy.ts` ตอบสาขานี้ก่อน `getToken` จึง **ไม่ถูกด่าน `needsOnboarding`/`needsRegistration`/shell แอป iOS เด้ง** ไม่ว่าผู้เปิดล็อกอินแบบไหน · rate limit 30/15 นาที/IP · ดู NFR-2.13 · §7.24 · §9.10
- ตัวตน owner API ใช้ `sessionUserId()` ห้าม cast (`session-exists-is-not-identity`) · ตาราง endpoint/สิทธิ์ → §7.24 · §9.10

---

## §4 Non-Functional Requirements

### NFR-1: Performance

| ID | ข้อกำหนด |
|----|---------|
| NFR-1.1 | API response < 500ms (p95) |
| NFR-1.2 | Public Profile โหลด < 2s |
| NFR-1.3 | File upload: แชท ≤ 25MB · รูป/เอกสาร ≤ 10MB (ต่อไฟล์), ภาพสินค้า ≤ 10 รูป — เพดานต่อ purpose อยู่ที่ `src/lib/upload-policy.ts` (SSOT) และถูกบังคับ 2 ชั้น: `file_size_limit` ของ bucket (25MB, Supabase ตอบ 413 เอง) + `POST /api/uploads/commit` ที่อ่านขนาดจริงด้วย HEAD. 🛑 เดิมระบุ 5MB แต่ **ไม่มีผลจริง** เพราะทุก upload วิ่งผ่าน body ของ Vercel Function ที่จำกัด 4.5MB → ตกตั้งแต่ 4.5MB (แก้ 2026-08-10 ด้วย direct upload; ดู `docs/conventions/upload-body-size-limit.md`). **2026-10-01:** รูป jpg/png/webp ถูกบีบในเบราว์เซอร์ก่อนส่งทุกครั้งผ่านตัวกลาง `src/lib/image-compress.ts` (เรียกจาก `uploadToStorage`) — IMAGE/CHAT = `standard` (≤2048px q0.85, ข้าม <300KB) · DOCUMENT = `document` (≤3000px q0.92, ข้าม <1.5MB) · หลักฐาน (inspector/scam report) + LINE rich menu = `off` · gif/pdf/วิดีโอไม่ถูกแตะ · บีบไม่ได้ = ส่งไฟล์เดิม · เพดานบนหน้าจอ "ก่อนบีบ" ของรูป = `MAX_RAW_IMAGE_INPUT` 40MB (server ยังบังคับเพดาน purpose หลังบีบ) · `.jfif/.jpe` = JPEG ถูกเก็บเป็น `.jpg` (`normalizeUploadExt`) · ไฟล์เดิมในบัคเก็ตไม่ถูกแก้ · spec `docs/superpowers/specs/2026-10-01-image-compress-upload-design.md` |
| NFR-1.4 | **feature 00060 (backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ)** — โปรไฟล์สาธารณะของร้านที่มีที่พักหลายหลัง (`Room`) ต้องอ่านผลตรวจแบบไม่ N+1 (query รวมทุกหลังครั้งเดียวด้วย `DISTINCT ON`, ไม่ query ต่อหลัง) |

### NFR-2: Security

| ID | ข้อกำหนด |
|----|---------|
| NFR-2.1 | Host-scoped cookie ต่อ subdomain |
| NFR-2.2 | CSRF protection — Origin-check (mutation) ใน `guardApi` (`src/proxy.ts`); allowlist `*.deepthailand.app` / `*.deepth.local` | 
| NFR-2.3 | Rate limiting: 100 req/min public, 30 req/min auth (in-memory globalThis; Vercel per-instance = known gap, Redis = Phase 2); OTP: 5 req/min / เบอร์ |
| NFR-2.4 | File upload: validate MIME, limit size, rename UUID, serve นอก public/ + auth check |
| NFR-2.5 | Input validation ทุก endpoint — Valibot (API) / Yup (form) |
| NFR-2.6 | OTP rate limit 3 ครั้ง/10 นาที/เบอร์ |
| NFR-2.7 | Admin self-review block (verification) — FR-2.6 |
| NFR-2.8 | **feature 00035** — `BuilderPreviewBridge` (postMessage ระหว่าง builder iframe กับ `/u`,`/b` โหมด draft) ต้องตรวจ `event.origin` ผ่าน `isAllowedOrigin()` (reuse `lib/csrf-origin.ts`) ก่อนรับ/ตอบข้อความทุกครั้ง — ห้าม `targetOrigin: '*'` ทั้งสองทาง |
| NFR-2.9 | **feature 00060 (backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ)** — `InspectionEvidence.visibility='PRIVATE'` (บัตรประชาชน/โฉนด/สเตทเมนต์/บัญชีธนาคาร) ห้ามหลุดเข้า RSC flight payload ของหน้าโปรไฟล์สาธารณะไม่ว่ากรณีใด — mask/neutralize ที่ server boundary (แพตเทิร์นเดียวกับ S-C1) และ query ฝั่งสาธารณะต้องกรอง `visibility='PUBLIC'` ที่ระดับ SQL ไม่ใช่กรองหลังดึง |
| NFR-2.10 | **feature 00070** — webhook `/api/line-report/webhook` ตรวจลายเซ็น `x-line-signature` (HMAC-SHA256 ของ body ดิบ, `validateSignature` timing-safe) ก่อนแตะข้อมูลทุกครั้ง · ผิด/ไม่มี = 401 `INVALID_SIGNATURE` · secret ว่าง = ตอบ 200 โดยไม่ประมวลผล + warn · หลังลายเซ็นผ่านตอบ 200 เสมอ · ไม่ log token/secret/ข้อความผู้ใช้ · `proxy.ts` ยกเว้น CSRF Origin-check ให้ path นี้ด้วยการเทียบ **ตรงตัว** (`pathname !== …`, ไม่ใช้ `startsWith`) เพื่อไม่เปิด exemption ให้ owner API ใต้ `/api/line-report/*` |
| NFR-2.11 | **feature 00070** — โค้ดผูกกลุ่มเป็น **8 ตัว Crockford base32** (`XXXX-XXXX`, ~1.1×10¹², สุ่มด้วย `crypto.randomInt` ทีละตัวอักษร) อายุ 10 นาที · เก็บเฉพาะ HMAC-SHA256 (`key = HMAC(NEXTAUTH_SECRET, "line-report:bind-code:v1")`, `hash = HMAC(key, normalize(code))`) ไม่เก็บค่าดิบ · fail-closed ถ้าไม่ตั้ง `NEXTAUTH_SECRET` · เดาผิดเกิน 5 ครั้ง/10 นาที/กลุ่ม LINE = ตอบข้อความ "ไม่ถูกต้อง" เดียวกับโค้ดผิด (ไม่รั่วว่าโค้ดหมดอายุ/ใช้แล้ว/เจ้าของหมดแพ็กเกจ) · ไม่เก็บ LINE userId หรือข้อความที่ไม่ใช่คำสั่ง |
| NFR-2.12 | **feature 00070** — rate-limit ของ webhook อยู่ใน bucket แยก `line-report-webhook` เพดาน **1200 req/นาที/IP** (`proxy.ts`) แทนเพดาน unauth mutation 100/นาที — IP ของ LINE ไม่กี่ตัวยิงแทนทุกกลุ่ม ถ้าใช้เพดานปกติคำสั่ง `ผูก`/`สรุปวันนี้` จะหายเงียบ (LINE ไม่ยิงซ้ำ) · owner API ทุกตัวตอบ `Cache-Control: no-store` |
| NFR-2.13 | **feature 00070 EXT 2026-10-14 (หน้า `/lr/{token}`)** — หน้าสาธารณะไม่มี session ใช้ token สุ่ม 128 บิต (`randomBytes(16)` base64url 22 ตัว) เป็นกุญแจ · DB เก็บเฉพาะ sha256 hex (ไม่เก็บ token ดิบ) · อ่านด้วย hash เสมอแม้รูปแบบผิด · `proxy.ts` สาขา `subdomain==='seller' && pathname.startsWith('/lr/')` (ก่อน `getToken`) ใส่ `Cache-Control: no-store` + `X-Robots-Tag: noindex, nofollow` + `Referrer-Policy: no-referrer` ทุกการตอบ และจำกัด **30 ครั้ง/15 นาที/IP** (key `lr:${ip}` นับทุก request, in-memory ต่อ instance → 429 HTML เล็ก) · หน้าอยู่ route group `(public-report)` root layout แยก **ไม่มี Vercel Analytics/SpeedInsights** (token อยู่ใน path) · ไม่ log token/path · ตัดสินกลุ่ม REMOVED/หมดอายุที่ server ตอนอ่าน · PII ในสำเนาตัดที่จุดเขียน (ชื่อลูกค้า + เบอร์ปิดบางส่วน `•••-•••-891`) · ล้าง payload หลังหมดอายุทุก tick ของ sweep · `public/robots.txt` = `Disallow: /lr/` (มีผลทั้งโดเมน) |

### NFR-3: Usability

| ID | ข้อกำหนด |
|----|---------|
| NFR-3.1 | **UI user-facing ภาษาไทยทั้งหมด** (รวม seller/admin) |
| NFR-3.2 | Responsive mobile-first สำหรับ order link + public profile |
| NFR-3.3 | Order Link / Free flow ต้อง **"ง่ายมาก ๆ"** — ขั้นตอนน้อยสุด, ไม่ต้องสมัครก่อนยืนยัน |
| NFR-3.4 | Sidebar layout (buyer Vuexy / seller-admin Paces), collapse เป็น drawer บน mobile |

### NFR-4: Reliability

| ID | ข้อกำหนด |
|----|---------|
| NFR-4.1 | Uptime > 99% |
| NFR-4.2 | Database backup รายวัน (Supabase) |
| NFR-4.3 | **feature 00060 (backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ)** — ต้องเฝ้าที่ **ตัวชี้วัดงานค้าง** ของคิวรอบตรวจ ไม่ใช่ที่ error rate เพราะ error rate เป็น 0 ตลอดเวลาที่ฟีเจอร์กำลังเสื่อมเงียบ ๆ (ป้ายผลตรวจตกเป็น "รอตรวจซ้ำ" ทีละข้อโดยไม่มีใครมาตรวจซ้ำเลย ทั้งที่โค้ดถูกทุกบรรทัด) — เกณฑ์ "ค้างเท่าไรถือว่าผิดปกติ" และเจ้าของตัวชี้วัดยัง **รอเคาะ** (open question ของเอกสารต้นทาง) |

### NFR-5: Maintainability

| ID | ข้อกำหนด |
|----|---------|
| NFR-5.1 | Service layer แยกจาก API layer |
| NFR-5.2 | Prisma ORM, migration ผ่าน Prisma |
| NFR-5.3 | Docker Compose local; prod Supabase |
| NFR-5.4 | Unit tests สำหรับ critical services (Vitest) |

---

## §5 Tech Stack

| Component | Technology |
|-----------|-----------|
| Framework | Next.js 16.1 (App Router, Turbopack) |
| Language | TypeScript (strict) |
| UI Theme | **Dual:** buyer/marketing = Vuexy (**MUI v9** + Emotion + Tailwind 4); seller/admin = Paces (Preline 4 + Tailwind 4, no MUI) |
| Database | PostgreSQL 16 (Supabase) |
| ORM | Prisma |
| Auth | NextAuth.js v4 (`FacebookProvider` + `CredentialsProvider` phone-OTP + `seller-credentials` username+password) |
| OTP / SMS | SMS Gateway provider — apitel (ใช้ทั้ง auth OTP + SMS Order Link); FB OAuth creds ยังขาด (prod login ใช้ OTP ได้แล้ว) |
| Validation | Valibot (API) + Yup (form, react-hook-form) |
| Charts | ApexCharts / ECharts / Chart.js |
| Alerts | react-toastify |
| Analytics | Google Analytics + Google Search Console |
| Container | Docker + Docker Compose |
| Testing | Vitest |

### 5.1 env ใหม่ของ feature 00070 (รายงานสรุปยอดเข้ากลุ่ม LINE — OA กลางของ Deep)

> 🛑 **ห้ามใช้ `LINE_CHANNEL_*`** — ตัวนั้นเป็น LINE Login (`src/lib/auth.ts`) คนละ channel กับ Messaging API ของบอทรายงาน · อ่าน env ตอนเรียก (`src/lib/line-report/config.ts`) ไม่ cache ระดับ module

| env | ใช้ที่ | จำเป็น | หมายเหตุ |
|---|---|---|---|
| `LINE_REPORT_BOT_CHANNEL_SECRET` | `validateSignature` ของ webhook | ใช่ | ว่าง = webhook ตอบ 200 ไม่ประมวลผล + warn |
| `LINE_REPORT_BOT_CHANNEL_ACCESS_TOKEN` | ทุกคำขอขาออกไป LINE (`lineApiRequest`) | ใช่ | long-lived token · ห้าม log |
| `LINE_REPORT_BOT_BASIC_ID` | ลิงก์/QR เพิ่มเพื่อน `https://line.me/R/ti/p/@<id>` | ไม่ | ว่าง = UI ซ่อนปุ่มเพิ่มเพื่อน |

- `isReportBotReady()` = secret ∧ token มีค่า · false → API สร้างโค้ด/ส่งทดสอบตอบ 503 `BOT_NOT_CONFIGURED`, sweep คืน `{skipped:'NOT_CONFIGURED'}` ไม่ throw
- **ไม่มี env ของ secret โค้ดผูก** — derive จาก `NEXTAUTH_SECRET` (หมุน `NEXTAUTH_SECRET` ทำให้โค้ดที่ค้างอยู่ ≤10 นาทีใช้ไม่ได้ — ยอมรับ)
- ใช้ `CRON_SECRET` (เดิม) กับ cron · ปุ่ม "เปิด Deep" ใน Flex ใช้ `NEXT_PUBLIC_SELLER_URL` เฉพาะเมื่อเป็น `https://`
- ตัวแปรทั้ง 3 อยู่ใน `.env.example` แล้ว

### 5.2 env ใหม่ของ feature 00019-ext (Typhoon auto-suggest · 2026-10-09)

> เอกสารต้นทาง: `docs/20 - Features/00019 - AI Reply Assistant/EXTENSIONS-2026-10-09-typhoon-auto-suggest.md` · อ่านฝั่ง server เท่านั้น ห้ามมี `NEXT_PUBLIC_`

| env | ใช้ที่ | จำเป็น | หมายเหตุ |
|---|---|---|---|
| `TYPHOON_API_KEY` | `src/lib/typhoon.ts` (Bearer) | ใช่ (ร้านที่อยู่ใน allow-list) | ห้ามอยู่ใน error/log · ร้านอยู่ใน allow-list แต่ไม่มีกุญแจ = provider `none` (ไม่ถอยไป Gemini) |
| `TYPHOON_MODEL` | `typhoon.ts` | ไม่ | default `typhoon-v2.5-30b-a3b-instruct` |
| `TYPHOON_SUGGEST_SHOP_IDS` | `resolveSuggestProvider` | ไม่ | ว่าง = ไม่มีร้านใดใช้ Typhoon · `id1,id2` = เฉพาะร้านในรายการ · `*` = ทุกร้าน |
| `AI_SUGGEST_RPS` | pacing ใน `ai-suggest-auto.service` | ไม่ | default 3 (ยิงจริงรวมต่อวินาที) |
| `AI_SUGGEST_RPM` | pacing | ไม่ | default 100 (รวมต่อนาที · ต่อร้าน ≤ `floor(RPM/2)`) |

### 5.3 env ที่ feature 00078 ใช้ (ไม่มี env ใหม่ · 2026-10-17)

> เอกสารต้นทาง: `docs/20 - Features/00078 - Chat Customer Signals & Auto Notify/SDS.md` §0 F-2 · D-5

| env | ใช้ที่ | หมายเหตุ |
|---|---|---|
| `FB_CHAT_APP_ID` (**มีอยู่แล้ว**) | `src/lib/facebook/app-id.ts::ourMetaAppId()` (ไฟล์ใหม่) — ตัดสินว่า echo/ผู้ถือห้อง "เป็นของเรา" หรือไม่ | 🛑 **ไม่มี env ชื่อ `META_APP_ID` ในโค้ด** (เอกสาร 00078 รุ่นก่อนเขียนผิด — แก้แล้วตาม D-5) · ใช้ตัวเดียวกับ `graph.ts` / `connect/route.ts` |

### 5.4 env ใหม่ของ feature 00084 (Flash Express ตรง · 2026-10-22)

> เอกสารต้นทาง: `docs/20 - Features/00084 - Flash Express Direct Integration/SDS.md` §9.3 · ไม่มี secret ใหม่ (ใช้ `CHANNEL_TOKEN_KEY` + `CRON_SECRET` เดิม) · โค้ดอ่านเฉพาะ 4 ตัวนี้ใน `src/lib/flash/gate.ts`

| env | ใช้ที่ | จำเป็น | หมายเหตุ |
|---|---|---|---|
| `OPEN_FLASH_EXPRESS` | `gate.ts::flashEnv/isFlashDirectEnabled/flashBaseUrl` | ไม่ | `prod` = เปิด + คุย `https://open-api.flashexpress.com` · `uat` = เปิด + คุย `https://open-api-tra.flashexpress.com` · ไม่ตั้ง/ค่าอื่น = **ปิดทุกร้าน** · URL ฝังในโค้ด ห้ามรับจากผู้ใช้ (BR-FLASH-18) · 🛑 สลับ uat↔prod แล้วร้านที่เชื่อมด้วย key ของอีกระบบจะได้ 1001/1002 ต้องวาง key ใหม่ |
| `FLASH_PILOT_SHOP_IDS` | `gate.ts::isFlashDirectEnabled(shopId)` | ไม่ | id ร้านคั่น comma — ตั้งไว้ = เห็น/ใช้ Flash เฉพาะร้านในรายชื่อ · ไม่ตั้ง = ทุกร้าน (ONLINE_SALES) · ใช้ตอนชี้ `uat` บน prod |
| `FLASH_DRY_RUN` | `gate.ts::isFlashDryRun` | ไม่ | `1` = ไม่ยิง create/notify จริง · ไม่มีผลบน production (เช็ค `NODE_ENV` ซ้ำ) |
| `FLASH_WEBHOOK_BASE_URL` | `gate.ts::flashWebhookBase` | ไม่ | ว่าง = `NEXTAUTH_URL` · dev ต้องเป็น tunnel ที่ Flash ยิงถึง · ว่างทั้งคู่ = ลงทะเบียน webhook ไม่ได้ (`webhookStatus=FAILED`) |

### 5.5 env ของ feature 00089 (ส่งยอดขายให้ Meta · Conversions API · 2026-11-11)

> เอกสารต้นทาง: `docs/20 - Features/00089 - Meta Conversion API/SRS.md` §7.4–7.5 · ไม่มี secret ใหม่ · โค้ดอ่าน 2 ตัวแรกใน `src/lib/meta-capi/gate.ts` (แบบเดียวกับ `src/lib/flash/gate.ts`)

| env | ใช้ที่ | จำเป็น | หมายเหตุ |
|---|---|---|---|
| `OPEN_META_CAPI` | `gate.ts::isMetaCapiEnabled` | ไม่ | **`1` เท่านั้น = เปิด** · ไม่ตั้ง/ค่าอื่นทุกค่า (รวม `true`) = **ปิดทุกร้าน** (ไม่เข้าคิว · API 404 · เมนูซ่อน) |
| `META_CAPI_PILOT_SHOP_IDS` | `gate.ts` | ไม่ | id ร้านคั่น comma — ตั้งไว้ = เฉพาะร้านในรายชื่อ · **ว่าง = ทุกร้าน (เมื่อ `OPEN_META_CAPI=1`)** · เอาร้านออก = แถวค้างไม่ถูกส่ง |
| `CRON_SECRET` (**มีอยู่แล้ว**) | `/api/cron/meta-capi` | ใช่ | `Authorization: Bearer ${CRON_SECRET}` · ว่าง = 401 ทุกคำขอ |
| `CHANNEL_TOKEN_KEY` (**มีอยู่แล้ว**) | `token-crypto.ts` | ใช่ | เข้ารหัส `MetaCapiDataset.tokenEnc` (ทาง MANUAL) และถอดรหัส token เพจ |

**สิทธิ์ Meta (ไม่ใช่ env):** ทางอัตโนมัติ (`source=PAGE`) ใช้ token เพจที่เชื่อมไว้ ต้องมีสิทธิ์ **`page_events`** · แอป "Deep Chat & LIVE" (App ID `1570859340799126`) **ยังไม่ได้ตั้งสิทธิ์นี้ (Standard)** — ต้องเพิ่มที่ App Dashboard และใน Configuration ของ Facebook Login for Business (`config_id` `1080845061590909`) แล้วร้านต้องเชื่อมเพจใหม่ · ปัจจุบัน `CONNECT_SCOPES` (`src/lib/facebook/constants.ts`) **ไม่มี `page_events`** · ทางกรอกเอง (`source=MANUAL`) **ไม่ต้องใช้สิทธิ์แอป**

### 5.6 env ของ feature 00092 (ส่งรายชื่อลูกค้าที่ซื้อแล้วเข้า Custom Audience · 2026-11-14)

> เอกสารต้นทาง: `docs/20 - Features/00092 - Purchaser Custom Audience Sync/SRS.md` · gate แบบเดียวกับ 00089 (`src/lib/meta-audience/gate.ts`)

| env | ใช้ที่ | จำเป็น | หมายเหตุ |
|---|---|---|---|
| `OPEN_META_AUDIENCE` | `gate.ts::isMetaAudienceEnabled` | ไม่ | **`1` เท่านั้น = เปิด** · ไม่ตั้ง/ค่าอื่น = ปิดทุกร้าน (hook ไม่เขียน · cron ข้าม · API 404) |
| `META_AUDIENCE_PILOT_SHOP_IDS` | `gate.ts` | ไม่ | id ร้านคั่น comma — ตั้งไว้ = เฉพาะร้านในรายชื่อ · ว่าง = ทุกร้าน (เมื่อเปิด) |
| `CRON_SECRET` (**มีอยู่แล้ว**) | `/api/cron/meta-audience` | ใช่ | `Bearer ${CRON_SECRET}` · ว่าง = 401 |
| `CHANNEL_TOKEN_KEY` / `FB_CHAT_APP_ID` / `FB_CHAT_APP_SECRET` / `FB_CHAT_ROLE_USER_IDS` (**มีอยู่แล้ว**) | `token-crypto` · OAuth เชื่อมบัญชีโฆษณา | ใช่ | เข้ารหัส `MetaAudienceConnection.tokenEnc` + cookie พัก token · OAuth `ads_management` เฉพาะ user ใน `FB_CHAT_ROLE_USER_IDS` · ต้องเพิ่ม redirect URI `/api/meta-audience/callback` ใน App Dashboard |

### 5.7 env ของ feature 00095 (บอทติดตามยอดขาย · 2026-11-16)

> เอกสารต้นทาง: `docs/20 - Features/00095 - Sales Follow Bot/` · ด่านอยู่ที่ `src/lib/sales-follow-bot/gate.ts`

| env | ใช้ที่ | จำเป็น | หมายเหตุ |
|---|---|---|---|
| `SALES_FOLLOW_BOT_SHOP_IDS` (**ใหม่**) | `gate.ts::isSalesFollowBotEnabled` | ไม่ (ไม่ตั้ง = ปิด) | รายการ `Shop.id` คั่น comma (ไม่สนตัวพิมพ์) · **ว่าง/ไม่ตั้ง = ปิดทั้งระบบ (fail-closed)** · `*` = ทุกร้าน · อ่านสดทุกครั้งที่เรียก ไม่ cache · ใช้ที่: route ใต้ `/api/shops/current/sales-follow-bot/**` ทุกตัว (`route-gate.ts::featureGate` → 403 `FEATURE_NOT_ENABLED`) · service เขียน (`assertAvailable`) · ตัวแนบ run ใน cron (ข้ามบอทของร้านที่ไม่อยู่ในรายการ) · เมนู · 3 หน้า · แผงในห้อง (`available:false`) · 🛑 ถอนร้านออกระหว่างมี run ค้าง = **HOLD `SHOP_NOT_ENABLED`** (ไม่ส่ง ไม่ใช่ STOP) และ `POST …/follow-bot/stop` ไม่ผ่านด่านนี้ ร้านที่ถูกถอดยังหยุดบอทที่ค้างได้ |
| `CRON_SECRET` (**มีอยู่แล้ว**) | `/api/cron/sales-follow-bot` | ใช่ | `Bearer ${CRON_SECRET}` · ว่าง = 401 |
| `FB_CHAT_APP_ID` (**มีอยู่แล้ว**) | `decide.ts` → `decideMetaAiHolding(…, ourMetaAppId)` | ไม่ | ใช้ตัดสินว่า Meta AI ถือห้องอยู่ไหม — ไม่เพิ่ม env อื่น |

cron: `{ "path": "/api/cron/sales-follow-bot", "schedule": "* * * * *" }` ใน `vercel.json` — ดู §7.20

---

## §6 Data Model & Schema

> ดู `prisma/schema.prisma` เป็นแหล่งความจริงเดียว section นี้เป็น reference สำหรับ dev

### 6.1 ER Overview (ความสัมพันธ์หลัก)

```
User (1) ──────── (0..1) Shop
User (1) ──────── (N) AuthAccount
User (1) ──────── (N) VerificationRecord
User (1) ──────── (N) UserBadge ── (N) Badge
User (1) ──────── (N) TrustScoreHistory
User (1) ──────── (N) Order [as buyer]

Shop (1) ──────── (N) Product ── (M:N) Tag
Shop (1) ──────── (N) Order [as seller]
Shop (1) ──────── (0..1) SellerWallet
Shop (1) ──────── (N) TopUpRequest
Shop (1) ──────── (0..1) ShopPageLayout          [feature 00035]
Shop (1) ──────── (N) ShopPageBlock              [feature 00035]
ShopPageBlock (N) ─ (0..1) FacebookPost          [feature 00035 — onDelete Cascade]
ShopChannel (1) ─── (N) CommentReplyLog          [feature 00038 — onDelete Cascade]
PageComment (1) ─── (0..1) CommentReplyLog       [feature 00038 — commentId, onDelete Cascade]
ExternalContact (1) ─ (N) CustomerFile           [feature 00048 — onDelete Cascade]
Conversation (1) ──── (N) CustomerFile           [feature 00048 — เฉพาะเธรด DEEP ที่ไม่มี ExternalContact]
Shop (1) ─ (N) ShopTag · Shop (1) ─ (N) ShopTagEvent   [feature 00083 — onDelete Cascade] · ShopTag ผูกกับ ExternalContact.tags ด้วย **ชื่อ** (ไม่มี FK)
Shop (1) ──────── (N) CustomerFollowUp           [feature 00066 — onDelete Cascade]
Conversation (1) ─ (N) CustomerFollowUp          [feature 00066 — onDelete Cascade · ผูก "ห้องแชท" ไม่ผูก Customer]
User (1) ──────── (N) CustomerFollowUp           [feature 00066 — 3 บทบาท assignee/doneBy/createdBy ทั้งหมด onDelete SetNull]

Order (1) ──────── (N) OrderItem
Order (1) ──────── (0..1) ShipmentTracking
Order (1) ──────── (0..1) Review
Order (1) ──────── (N) SmsCode
Order (1) ──────── (N) OrderEvent [Activity Log — insert-only]

SellerWallet (1) ── (N) WalletTransaction

Shop (1) ──────── (0..1) InspectionPlan             [feature 00060]
Shop (1) ──────── (N) InspectionRound                [feature 00060]
Shop (1) ──────── (N) InspectionResult               [feature 00060]
Shop (1) ──────── (N) InspectionTermsAcceptance      [feature 00060 — append-only]
Room (1) ──────── (N) InspectionRound                [feature 00060 — roomId nullable = รอบระดับร้าน]
Room (1) ──────── (N) InspectionResult               [feature 00060 — roomId nullable = ข้อผูกร้าน]
Room (1) ──────── (N) RoomImageFingerprint            [feature 00060 — sha256 รูปประกาศ, onDelete Cascade]
User (1) ──────── (N) InspectionRound [as inspector, optional]  [feature 00060]
InspectionRound (1) ─ (N) InspectionEvidence         [feature 00060]
InspectionResult (0..1) ─ (N) InspectionEvidence     [feature 00060 — optional]

User (1) ──────── (N) LineReportGroup               [feature 00070 — ownerId, onDelete Restrict]
User (1) ──────── (N) LineReportBindCode            [feature 00070 — onDelete Cascade]
LineReportGroup (1) ─ (N) LineReportGroupShop ─ (1) Shop   [feature 00070 — Cascade ทั้งสองฝั่ง]
LineReportGroup (1) ─ (N) LineReportBindCode        [feature 00070 — Cascade]
LineReportGroup (1) ─ (N) LineReportDelivery        [feature 00070 — onDelete Restrict]
LineReportRateEvent                                  [feature 00070 — ไม่มี FK, อ้าง lineGroupId ของ LINE ตรง ๆ]
```

### 6.1a `CustomerFile` (feature 00048 — คลังไฟล์ต่อลูกค้า)

ไฟล์ที่ผู้ขาย **คัดเข้ามาเองทีละใบ** จากเธรดแชท (ไม่ใช่ index อัตโนมัติของทุกไฟล์ในห้อง)

| กติกา | รายละเอียด |
|-------|-----------|
| เจ้าของคลัง | `externalContactId` **หรือ** `conversationId` อย่างใดอย่างหนึ่งเท่านั้น — บังคับด้วย CHECK `CustomerFile_owner_exactly_one_check` (unmanaged SQL) |
| กันเก็บซ้ำ | `@@unique([externalContactId, fileId])` + `@@unique([conversationId, fileId])` — NULL ใน Postgres ไม่ชนกันเอง จึงได้ผลเป็น partial-unique ต่อเจ้าของโดยไม่ต้องเขียน partial index |
| ชนิดไฟล์ | CHECK `kind IN ('IMAGE','VIDEO','FILE')` — 🛑 เพิ่มค่าที่ 4 ต้องเขียน migration แบบ **additive** (อ่านนิยามเดิมมาต่อท้าย) ตาม `docs/conventions/migration-check-constraint-additive.md` |
| `sourceMessageId` | **ไม่ใช่ FK โดยตั้งใจ** — ข้อความถูกลบ/unsend ต้องไม่ลบแถวคลัง (นี่คือเหตุผลทั้งหมดที่คลังมีอยู่) |
| `sentAt` | เวลาที่ไฟล์ถูกส่งจริง (`ChatMessage.createdAt`) = **คีย์เรียงลำดับของคลัง** ไม่ใช่ `savedAt` |
| `savedByName` | snapshot ชื่อผู้เก็บ — ต้องยังอ่านได้แม้คนนั้นออกจากทีมร้านไปแล้ว จึงไม่ join ตอนอ่าน |
| Cascade | ร้าน/ผู้ติดต่อ/เธรดถูกลบ → แถวคลังหายตาม **แต่ไฟล์ใน storage ไม่ถูกลบ** (ยังถูกอ้างจาก `ChatMessage`) |

### 6.1b `ChannelIceBreaker` (2026-08-27 — คำถามแนะนำก่อนเริ่มแชท)

คำถามสำเร็จรูป ≤4 ข้อที่ Meta แสดงในกล่องแชท **เฉพาะเธรดที่ยังไม่เคยมีข้อความ และเฉพาะมือถือ**
พร้อมคำตอบที่ระบบส่งให้อัตโนมัติเมื่อลูกค้าแตะ

| กติกา | รายละเอียด |
|-------|-----------|
| ขอบเขต | `MESSENGER` / `INSTAGRAM` เท่านั้น — LINE มี Rich Menu (feature 00045) ซึ่งเป็นคนละกลไกคนละ endpoint |
| ลำดับ | `@@unique([shopChannelId, order])` · `order` = 0..3 · **เป็นส่วนหนึ่งของ `payload` ที่ส่งให้ Meta** จึงต้องคงที่ระหว่างสองฝั่ง |
| เจ้าของความจริง | **Meta** สำหรับ *คำถาม* (สิ่งที่ลูกค้าเห็น) · **ตารางนี้** สำหรับ *คำตอบ* (Meta ไม่เก็บให้) ⇒ เขียนตารางนี้ได้ก็ต่อเมื่อ Meta รับชุดนั้นไปแล้ว |
| การแก้ | ลบทั้งชุดแล้วเขียนใหม่เสมอ — Meta ไม่มี partial update (D-IB-3) |
| Cascade | ช่องทางถูกถอด → คำถามหายตาม (`onDelete: Cascade`) — ค่าที่ค้างอยู่จะชี้ไปยังเพจที่เราไม่มี token แล้ว |
| ความยาว | คำถาม ≤80 (ความกว้างปุ่มของ Meta) · คำตอบ ≤**1,000** (เพดานข้อความของ Instagram — ไม่ใช่ 2,000 ของ `QuickMessage` เพราะคำตอบเดินทางออกเป็นข้อความแชทจริง) · นับด้วย **code point** ไม่ใช่ `.length` |

### 6.1c ตาราง feature 00061 — สร้างออเดอร์อัตโนมัติจากคำสั่งในแชท (2026-09-05)

| ตาราง | หน้าที่ | Key |
|---|---|---|
| `AutoOrderAgentConfig` | ชุดตั้งค่า **1 แถวต่อ 1 ร้าน** · `status` = `OFFLINE`/`TEST`/`LIVE` (CHECK ที่ DB) | `shopId @unique` |
| `AutoOrderAgentPhrase` | วลีจุดชนวนหลายวลีต่อชุด · `normalizedPhrase` มาจาก **`normalizeTriggerPhrase()` ตัวใหม่** | `@@unique([configId, normalizedPhrase])` |
| `AutoOrderAgentChannel` | เพจที่เปิดใช้ (join table ไม่ใช่ `String[]` — array ทำ FK cascade ไม่ได้) | `@@unique([configId, shopChannelId])` |
| `AutoOrderAgentTestThread` | ห้องแชทสำหรับทดสอบ (มีผลเฉพาะ `status='TEST'`) | `@@unique([configId, conversationId])` |

🛑 **`normalizedPhrase` ต้องมาจากฟังก์ชันคนละตัวกับ `AutoReplyPhrase.normalizedPhrase`** —
ตัวของ Auto-Reply ลบเครื่องหมายวรรคตอนก่อนเทียบ ⇒ `/go` กลายเป็น `go` แล้วชนคำทั่วไป

**คอลัมน์ที่เพิ่มบน `Order` (11 ตัว · additive · nullable/default ทั้งหมด):**
`isDryRun` · `sourceChatMessageId` (**UNIQUE** = ด่าน dedup เดียวที่มีจริงเมื่อ 2 จุดดักจับ
ยิงพร้อมกัน · FK → `ChatMessage` **Restrict**) · `matchedTriggerPhrase` · `draftReasons` (text[]) ·
`contentHash` · `supersedesOrderId` (self-FK · SetNull) · `createdVia` · `expiresAt` ·
`detectionResolvedAt` · `draftRawItems` (jsonb) · `draftStatedTotalAmount`

🛑 `expiresAt` = **เวลาที่แถวถูก insert จริง + 7 วัน** — **อิสระจาก `createdAt`** เพราะตั้งแต่
00033 `createdAt` แปลว่า "วันที่ลูกค้าสั่ง" ซึ่งย้อนหลังได้ 90 วัน ผูกกันแล้วร่างจะหมดอายุ
ตั้งแต่วินาทีแรก

**คอลัมน์ที่เพิ่มบน `ChatMessage`:** `autoOrderId` (FK → `Order` Cascade · **ไม่ unique**
เพราะออเดอร์ใบเดียวมีการ์ดได้หลายใบตามเวลา) · `autoOrderKind` (`RESULT`/`SOURCE_EDITED`/`SOURCE_UNSENT`)
· index ใหม่ `@@index([senderRole, createdAt])` (watchdog กวาดข้ามทุกห้อง ⇒ index เดิมที่นำหน้า
ด้วย `conversationId` ใช้เร่งไม่ได้เลย)

**คอลัมน์ที่เพิ่มบน `ShopChannel`:** `messageEchoesStatus` (default **`'UNKNOWN'`** ห้ามเป็น
`'GRANTED'` — เพจเก่าทุกแถวยังไม่เคยถูกตรวจจริง ตั้ง GRANTED = ข้ามด่านทั้งข้อ) ·
`messageEchoesCheckedAt` (`NULL` = ไม่เคยตรวจ · มีค่า+`UNKNOWN` = ตรวจแล้วแต่ Graph ตอบไม่ชัด)

**ชนิดข้อความใหม่:** `ChatMessage.type = 'AUTO_ORDER_RESULT'` — 🛑 **ส่งผ่าน `sendMessage()`
ไม่ได้** บังคับด้วยระบบชนิด: `SendableMessageType` (แคบ) vs `StoredMessageType` (กว้าง)
ใน `chat.service.ts` ⇒ `tsc` ล้มตั้งแต่ compile ถ้ามีใครพยายาม

**ชนิดข้อความ `ChatMessage.type = 'META_NOTICE'`** (2026-10-10, ส่วนขยาย 00018 `EXTENSIONS-2026-10-10-meta-notice-type.md`) —
บันทึกภายในของ Meta ในนามเพจ ("replied to an ad" · "Lead stage set to …" ฯลฯ) ตัดสินตอนรับเข้าด้วย `isMetaInternalNote` ·
แสดงกลางห้อง · ไม่แตะสรุปเธรด · ตัดออกจาก AI/ความจำ/เวลาตอบ/บอทคู่กับ `AUTO_ORDER_RESULT` · ส่งไม่ได้ (อยู่ใน `StoredMessageType` เท่านั้น)

**ชนิดข้อความ `ChatMessage.type = 'FOLLOW_BOT_NOTE'`** (2026-11-16, feature 00095 — `FOLLOW_BOT_NOTE_TYPE` ใน `src/lib/auto-order-message-type.ts`) — บรรทัดระบบในห้องแจ้งว่าบอทหยุด (`stopRunsWithNote` เขียนพร้อมหยุด run ใน `$transaction` เดียว) · เป็นสมาชิกตัวที่ 3 ของ `INTERNAL_MESSAGE_TYPES` (`AUTO_ORDER_RESULT` · `META_NOTICE` · `FOLLOW_BOT_NOTE`) ⇒ ไม่ใช่ "ร้านตอบ" · ส่งไม่ได้ (อยู่ใน `StoredMessageType` เท่านั้น) · migration `20261117100100_00095_follow_bot_note_realtime` แก้ฟังก์ชัน Realtime ไม่ให้ยิง `shop_reply` · ส่วนฟองที่บอทส่งจริงใช้ `autoReplyKind='AUTO_FOLLOW'` (ดู §8.22)

### 6.2 Models

#### User (`prisma/schema.prisma:11`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `id` | String UUID PK | `@default(uuid())` |
| `displayName` | String | ชื่อแสดงผล |
| `username` | String `@unique` | ใช้ใน public profile `/u/{username}` |
| `avatar` | String? | fileId หรือ URL รูปโปรไฟล์ |
| `phone` | String? `@unique` | เบอร์มือถือไทย `0[689][0-9]{8}` — PII · แถวเก่าก่อน 2026-08-21 อาจเป็น `0[0-9]{9}` (ด่านใหม่กันเฉพาะค่าที่เขียนเข้ามาใหม่ ไม่มี CHECK ที่ระดับ DB) |
| `email` | String? `@unique` | อีเมล FB OAuth — PII |
| `trustScore` | Int default 0 | คะแนน 0-100 |
| `isShop` | Boolean default false | true เมื่อสร้างร้านสำเร็จ |
| `isAdmin` | Boolean default false | ตั้งผ่าน DB seed เท่านั้น |
| `passwordHash` | String? | bcryptjs hash — ใช้กับ seller-credentials login + admin login; buyer ไม่มี (no email+password) |
| `createdAt` | DateTime | วันสมัคร — ใช้คำนวณ Age component trust score |
| `chatScopeMode` | String default `"SINGLE"` | **feature 00037** — มุมมองกล่องข้อความของผู้ใช้คนนี้: `"SINGLE"` = เห็นเฉพาะแชทของร้านที่ active (พฤติกรรมเดิมทั้งหมด) · `"UNIFIED"` = เห็นแชทของทุกร้านที่เข้าถึงได้รวมในรายการเดียว. เก็บที่ `User` ไม่ใช่ `Shop` เพราะเป็น "วิธีทำงานของคน" ไม่ใช่ "การตั้งค่าของร้าน". **ไม่มี CHECK constraint โดยตั้งใจ** (ดู `docs/conventions/migration-check-constraint-additive.md`) — ด่านอยู่ที่ Valibot ขาเขียนกับ `normalizeChatScopeMode()` ขาอ่าน (ค่าที่ไม่รู้จัก → `SINGLE`) |
| `chatPushSound` | String default `"chat"` | **2026-10-09** — เสียงแจ้งเตือน "แชทใหม่" ในแอปผู้ขายของผู้ใช้คนนี้: `"chat"` = เสียงแชท Deep (ไฟล์เดียวกับในเว็บ · ค่าตั้งต้น = พฤติกรรมของ #133) · `"default"` = เสียงมาตรฐานของเครื่อง · ตั้งที่ `/account` ผ่าน `PATCH /api/account/notification-sound` · ผูกกับตัวคน ไม่ใช่ร้าน · ไม่มี CHECK constraint (Valibot picklist ขาเขียน · `toChatPushSound()` ขาอ่าน ค่าที่ไม่รู้จัก → `chat`) · ใช้เฉพาะ `pushNewChatMessage` |
| _(PushToken)_ `chatSoundMuted` | Boolean default `false` | **2026-10-14** — อยู่ในตาราง `PushToken` (ต่อเครื่อง ไม่ใช่ต่อคน): ปุ่มลำโพงหน้าแชท "ปิดเสียงแจ้งเตือนข้อความใหม่" ของเครื่องนั้น · เว็บในแอปส่งค่าผ่าน `PATCH /api/seller/push-token` (localStorage ของเครื่องคือตัวจริง ส่งซ้ำทุกครั้งที่เปิดหน้าแชท) · `pushNewChatMessage` เท่านั้นที่ใช้ (`respectChatMute`) ⇒ token ที่ปิด: ไม่มี `sound` (iOS) + `channelId: chat_silent` (Android) · Android ตั้งเป็น true ได้เฉพาะแอปที่ประกาศ `silent-chat-channel` · migration `20261014090000_push_token_chat_sound_muted` |

**Relations:** `shop`, `authAccounts`, `verifications`, `userBadges`, `trustScoreHistory`, `ordersAsBuyer`, `reviewsGiven`, `verificationsReviewed`, `topUpRequestsReviewed`

#### AuthAccount (`prisma/schema.prisma:36`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `userId` | String FK → User | cascade delete |
| `provider` | String | `"facebook"`, `"credentials"` (phone-OTP), หรือ `"seller-credentials"` (username+password) |
| `providerAccountId` | String | FB user id / phone number / username (ตาม provider) |
| `accessToken` / `refreshToken` | String? | FB OAuth tokens |

**Unique constraint:** `[provider, providerAccountId]`

#### Shop (`prisma/schema.prisma:50`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `userId` | String `@unique` FK → User | 1 user = 1 shop สูงสุด |
| `shopName` | String | ≤100 chars (Valibot) |
| `description` | String? | bio ร้าน |
| `logo` | String? | fileId จาก `/api/upload` |
| `category` | String? | picklist จาก `src/lib/shop-categories.ts` (10 key) — ≤50 chars |
| `address` | String? | ≤200 chars — แสดงบน public profile |
| `businessType` | String default `"INDIVIDUAL"` | `"INDIVIDUAL"` หรือ `"COMPANY"` |
| `slug` | String? `@unique` | ชื่อ URL ร้าน (3–30 a-z0-9- ไม่ขึ้น/ลงด้วย hyphen) — `src/lib/shop-slug.ts`; **บังคับตั้งตอน onboarding** ก่อน access dashboard; migration 2026-06-16 (nullable ADD COLUMN) |

**Relations:** `products`, `orders`, `wallet` (SellerWallet), `topUpRequests`

#### VerificationRecord (`prisma/schema.prisma:69`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `userId` | String FK → User | คนที่ส่ง/ถือการยืนยันใบนี้ (audit) — มีค่าเสมอทุกแถว |
| `shopId` | String? FK → Shop | `null` = ระดับของ "คน" (personal) · `<businessId>` = เอกสารของร้าน BUSINESS นั้น. 🛑 **L1 `PHONE_OTP` เขียน `shopId = null` เสมอทุกทางเข้า** (`api/account/set-phone`, `lib/auth.ts` ×2, `scripts/backfill-phone-l1-verifications.ts`) — ไม่มีทางเข้าไหนเขียน L1 พร้อม `shopId` เลย ดู FR-2.7 |
| `type` | String | `PHONE_OTP` / `ID_DOC` / `BUSINESS_REG` |
| `level` | Int | 1 / 2 / 3 |
| `status` | String default `"PENDING"` | `PENDING` / `APPROVED` / `REJECTED` |
| `documents` | Json? | flat object `{idCard: fileId, selfie: fileId, ...}` |
| `rejectedReason` | String? | เหตุผลปฏิเสธ — admin กรอก |
| `reviewedById` | String? FK → User | admin ที่ review — ใช้ self-review block |
| `reviewedAt` | DateTime? | |

#### Badge (`prisma/schema.prisma:85`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `name` | String | ชื่อไทย ≤80 |
| `nameEN` | String `@unique` | ชื่ออังกฤษ — ใช้เป็น key ใน badge evaluator (ปัจจุบัน) |
| `icon` | String? | Iconify icon name — nullable, มี fallback |
| `imageUrl` | String? | URL รูป badge (จาก `/api/admin/badges/upload`) |
| `type` | String | `ACHIEVEMENT` / `VERIFICATION` |
| `criteria` | Json | discriminated union ตาม `KnownCriteriaTypes` (ดู §8) |
| `audience` | String default `"SELLER"` | `SELLER` / `BUYER` / `ANY` |

#### UserBadge (`prisma/schema.prisma:99`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `userId` | String FK → User | |
| `badgeId` | String FK → Badge | |
| `earnedAt` | DateTime | วันที่ได้รับ badge |

**Unique constraint:** `[userId, badgeId]` — sticky (ไม่ revoke)

#### Product (`prisma/schema.prisma:111`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `shopId` | String FK → Shop | cascade delete |
| `name` | String | ≤200 chars |
| `description` | String? `@db.Text` | ≤5000 chars |
| `shortDescription` | String? `@db.VarChar(200)` | |
| `attributes` | Json default `{}` | key-value pairs (key≤50, value≤200, ≤10 keys) |
| `price` | Decimal(12,2) | **≥0** (เปลี่ยนจาก ≥0.01 เมื่อ 2026-08-23 ตามที่ user สั่ง — ร้านตั้ง ฿0 ได้: ของแถม/ตัวอย่างฟรี/คิดเงินปลายทาง). 🛑 `0` = **ราคาศูนย์จริง** ไม่ใช่ "ยังไม่ได้ตั้งราคา" — ค่าหลังคือช่องว่างซึ่งยังบังคับกรอกเหมือนเดิม. บังคับ 3 ชั้นที่ต้องตรงกันเสมอ (`input min` · Yup `.min(0)` · Valibot `CreateProductSchema`/`UpdateProductSchema` `minValue(0)`) — ด่าน `product-price-zero.test.ts`. ไม่มี CHECK ที่ DB |
| `images` | Json default `[]` | array of fileId — max 10 |
| `type` | String default `"PHYSICAL"` | `PHYSICAL` / `DIGITAL` / `SERVICE` / `SUBSCRIPTION` |
| `fulfillmentMode` | String default `"SHIPPED"` | `SHIPPED` / `NO_SHIPPING` — **ship guard จริง** (FR-6.5) |
| `billingMode` | String default `"ONE_TIME"` | `ONE_TIME` / `RECURRING` |
| `billingPeriod` | String? | `MONTHLY` / `YEARLY` / `CUSTOM` |
| `billingPeriodDays` | Int? | กรณี `CUSTOM` billing (1-365) |
| `isActive` | Boolean default true | กรอง product grid public profile |
| `cost` | Decimal(12,2)? | **ราคาทุน** (feature 00016) — nullable/opt-in, `CHECK(cost IS NULL OR cost >= 0)`. snapshot ลง `OrderItem.cost` ตอนสร้างออเดอร์ทุกครั้ง → **แก้ค่านี้ทีหลังไม่มีผลย้อนหลัง** (ข้อยกเว้นครั้งเดียว: migration `20260808210000_backfill_order_item_cost` เติมค่าเข้า `OrderItem.cost` ที่ยังเป็น NULL — เติมเฉพาะช่องว่าง ไม่ทับของเดิม ดู §7.13). ตั้งแต่ 2026-08-07 **ไม่มี gate ของแพ็กเกจแล้ว** ทุกร้านกรอกได้ (D-EXT-1) |
| `tags` | Tag[] | M:N relation — upsert โดย server ตามชื่อ tag |

#### Tag (`prisma/schema.prisma:135`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `name` | String `@unique` | ชื่อ tag 1-50 chars |
| `slug` | String `@unique` | lowercase-kebab |

#### Order (`prisma/schema.prisma:144`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `publicToken` | String `@unique` UUID | ใช้ใน URL `/o/{token}` |
| `shopId` | String FK → Shop | เจ้าของออเดอร์ |
| `createdAt` | DateTime `@default(now())` | 🛑 **feature 00033 — คือ "วันที่/เวลาที่ลูกค้าสั่ง" ไม่ใช่แค่เวลาที่แถวถูกสร้าง** ผู้ขายระบุเองได้ผ่าน `createdAt` ใน `CreateOrderSchema` (ทั้งตอนสร้างและแก้ไข) ย้อนหลังได้สูงสุด 90 วัน / ล่วงหน้าได้ 7 วัน (SSOT ของช่วง: `src/lib/order-date-window.ts`) ไม่ส่งมา = ค่าเริ่มต้นเดิมทุกประการ. ค่านี้พา `orderNo` (`formatOrderNo` คิดปี/เดือนจากค่านี้), keyset pagination ของรายการออเดอร์ และยอดขายทุกหน้าไปด้วยทั้งชุด. เวลาจริงที่กดสร้าง/แก้ไข **ไม่เก็บที่นี่** — อยู่ใน `OrderEvent.occurredAt` (ดู §6.2 OrderEvent) |
| `buyerUserId` | String? FK → User | null = buyer ยังไม่สมัคร |
| `buyerContact` | String? | เบอร์มือถือของ buyer — PII; RC-6 lock ตอน SMS send · เขียนใหม่ได้เฉพาะค่าที่ผ่าน `MOBILE_PHONE_RE` (รวมทาง iShip import ตั้งแต่ 2026-08-21) |
| `type` | String default `"PHYSICAL"` | inherit จาก product type |
| `totalAmount` | Decimal(12,2) | ยอดรวมสุทธิ |
| `status` | String default `"PENDING"` | state machine: `PENDING` / `SHIPPED` / `CONFIRMED` / `CANCELLED` |
| `fulfillmentMode` | String default `"SHIPPED"` | `SHIPPED` / `NO_SHIPPING` — **ship guard ตรวจ field นี้** |
| `cancelInitiator` | String? | `"seller"` / `"buyer"` — เก็บเมื่อ CANCELLED (ดู §2 Zero Complaint) |
| `shippingAddress` | Json? | shape: `{line1, subdistrict, district, province, postcode, note}` — required เมื่อ fulfillmentMode=SHIPPED. 🛑 **`subdistrict`=ตำบล/แขวง · `district`=อำเภอ/เขต** (คู่นี้สลับกันแล้วไม่มีอะไรฟ้อง — ค่าที่ผิดยังเป็นสตริงไทยที่ดูถูกต้อง) และคู่ ตำบล+อำเภอ+จังหวัด+รหัสไปรษณีย์ **ต้องมีอยู่จริงใน `public/data/iship-address.json`** ไม่งั้นเปิดพัสดุ iShip ไม่ผ่าน (`ADDRESS_INVALID`) — ไฟล์นั้นเขียน กทม. ว่า `"กรุงเทพ"` และไม่มีอำเภอชื่อ `"เมือง"` เดี่ยว ๆ เลย มีแต่ `"เมืองสมุทรปราการ"`. ดู `docs/conventions/external-payload-schema.md` §5 |
| `paymentMethod` | String? | Phase B — วิธีชำระเงิน (FR-6.11) · ค่าบน prod มี `COD` / `CASH` / `TRANSFER` แต่เป็น free text (ร้านพิมพ์เองได้) ⇒ การตัดสินว่า "ใบนี้เก็บเงินปลายทางไหม" ต้องผ่าน `isCODPayment()` (`src/lib/order-display.ts`) ห้ามเทียบ `=== 'COD'` เอง. 🛑 **มีผู้เขียน 2 ราย**: ร้านตอนสร้าง/แก้ออเดอร์ และ `syncOrderPaymentToParcel()` ที่เขียนเป็น `COD` ให้เมื่อพัสดุ iShip เก็บเงินปลายทางจริง (event `PAYMENT_METHOD_SYNCED`) — ตัวหลังเชื่อยอด COD บนพัสดุ ดังนั้น **ยอด COD ของพัสดุที่ผิดจะกลายเป็นวิธีชำระเงินที่ผิดทันที** ยอดนั้นต้องมาจาก `resolveDefaultCodAmount()` ที่เดียว (00022 SRS §24 · BR-ISHIP-89/90/91) |
| `salesChannel` | String? | Phase B — ช่องทางขาย · ค่า: `STOREFRONT` \| `FACEBOOK` \| `LINE` \| `TIKTOK` \| `OTHER` — 🛑 **Messenger และ Instagram แมปเป็น `FACEBOOK` ทั้งคู่** (ฟอร์มไม่มี `INSTAGRAM` แยก) ดู `src/lib/chat-sales-channel.ts` |
| `shopChannelId` | String? FK → ShopChannel | *(migration `20260810100000`)* **บัญชี/เพจที่ลูกค้าทักเข้ามาตอนสร้างออเดอร์** — ต่างจาก `salesChannel` ที่บอกแค่ "แพลตฟอร์มไหน" คอลัมน์นี้บอก "ใบไหน" จึงเป็นตัวที่ทำให้หน้า `/orders` โชว์รูปเพจ/LINE OA จริงได้. 🛑 **ออเดอร์ก่อน 2026-08-10 เป็น `NULL` และยัง backfill ไม่ได้** — การโยงผ่าน `customerId` เป็นการเดา และมี 2 ใบที่ระบุ `salesChannel=FACEBOOK` ไว้แล้ว ห้าม backfill จนพิสูจน์ได้ |
| `conversationId` | String? FK → Conversation *(SetNull)* | **ห้องแชทที่ออเดอร์ใบนี้ถือกำเนิด** (2026-07-31) — เขียนครั้งเดียวตอน `createOrder` จากเธรดที่ผ่าน `WHERE shopId` แล้ว **ไม่มีหน้าจอไหนแก้ได้ทีหลัง**. 🛑 เป็นตัวตัดสินร่วมว่า "ใบไหนควรอยู่ในแผงของห้องแชทนี้" คู่กับ `customerId` — ดู `resolveThreadOrderFilter()` (`src/lib/chat-thread-orders.ts`): กรองด้วย `customerId` อย่างเดียวไม่ได้ เพราะ `Customer.phone` เป็น unique ทั้งระบบ ⇒ คีย์เบอร์ใหม่ = ลูกค้าคนละแถว แล้วเธรดถูก *สลับ* ไปคนใหม่ ⇒ ใบเก่าหายจากแผงเงียบ ๆ (user report 2026-09-05). ออเดอร์ก่อน 2026-07-31 เป็น `NULL` (282/824 ใบบน prod) กู้เข้าห้องด้วยเกณฑ์นี้ไม่ได้ |
| `adId` / `adTitle` / `adClickedAt` / `adPhotoFileId` | String? / String? / DateTime? `@db.Timestamptz(3)` / String? | **feature 00091** — แอดที่ลูกค้าคลิกล่าสุดก่อนสร้างคำสั่งซื้อ (**ภาพนิ่ง** ไม่ผูกห้อง — ลบห้องแล้วไม่หาย) · เขียนครั้งเดียวหลัง commit (`stampOrderAdAttribution` ใน `createOrder`/`promoteDraftCore` · เวลาอ้างอิง = `createdAt` ของใบ / ตอนยืนยันร่าง) หรือโดยสคริปต์เติมย้อนหลัง · NULL = ไม่ได้มาจากแอด · 🛑 server ไม่ส่งสี่ค่านี้ให้ผู้เรียกฝั่งผู้ซื้อ (`orderAdFieldsForViewer`) · index `Order_shopId_adId_idx (shopId, adId)` |
| `internalNote` | String? `@db.Text` | Phase B — note ภายใน seller |
| `buyerName` | String? | Phase B — ชื่อผู้ซื้อที่ร้านกรอก (ฟอร์มบังคับกรอก) · 🛑 **ร้าน `SERVICE_QUEUE`: เป็นชื่อหลักบนทุกจอฝั่งร้านเสมอ** แม้ลูกค้าล็อกอินแล้ว (ร้านขายของ/บ้านพัก = ของเดิม: ชื่อบัญชีมาก่อน · `@username` · ตัดสินที่ `usesTypedBuyerName()`) — ชื่อบัญชี (`User.displayName`) เป็นบรรทัดรองเท่านั้น และไม่โชว์เมื่อซ้ำหรือเป็นชื่อที่ระบบตั้งให้ (`User` / `User_1234`) · กติกาเดียวที่ `resolveOrderBuyerName()` (`src/lib/buyer-name.ts`) · ค้นหาในหน้ารายการได้ทั้งชื่อนี้ · ชื่อบัญชี · username · ดู `docs/20 - Features/00058 - Order List Search/EXTENSIONS-2026-10-04-buyer-name.md` |
| `discount` | Decimal(12,2)? | Phase B — ≥0 |
| `vatRate` | Decimal(5,4)? | Phase B — decimal fraction (0.07 = 7%, maxValue 1) |
| `vatAmount` | Decimal(12,2)? | Phase B — ≥0 |
| `slipFileId` | String? | Phase 2 OOS-1 — fileId ของสลิปโอนเงิน; null = ยังไม่แนบ |
| `accessUrl` | String? | Phase 2 OOS-2 — URL ส่งมอบ digital order |
| `serviceClosedAt` | DateTime? `@db.Timestamptz(3)` | **feature 00073** — ร้านบริการ "ปิดงาน" เมื่อไร (ขั้น 3) · NULL = ยังไม่ปิด · ตั้ง/ล้างผ่าน `closeServiceJob`/`reopenServiceJob` เท่านั้น · **วันที่ของยอดขายร้านบริการ** (แทน createdAt) · index `Order_shopId_serviceClosedAt_idx` · ร้านอื่นไม่อ่านค่านี้ · migration `20261011120000_service_closed_at` (+ ปิดย้อนหลังงานเก่าของร้านบริการ) |
| `serviceStartedAt` | DateTime? `@db.Timestamptz(3)` | **feature 00078 (ออกแบบแล้ว · M5)** — เวลา "เริ่มงาน" ร้านบริการ · NULL = ยังไม่เริ่ม · เขียนครั้งเดียว (`WHERE serviceStartedAt IS NULL`) ผ่าน `startServiceJob` · **ไม่ใช่สถานะ** ไม่แตะ `status`/`appointmentStatus`/ป้าย 10 ป้าย · ปิดงานโดยไม่เริ่มได้ · `reopenServiceJob` ไม่ล้างค่า · ไม่มี index · ไม่เพิ่มคอลัมน์ "ผู้กด" (อยู่ใน `OrderEvent.actorUserId`) · ดู §6.72 |
| `serviceResourceId` / `serviceSeat` / `serviceStart` / `serviceEnd` / `appointmentStatus` / `buyerConfirmedAt` / `rescheduleRequestNote` / `depositAmount` | nullable ทั้งหมด | **feature 00024 (Service Appointment Booking)** — ฟิลด์นัดหมายบริการ (ร้าน `Shop.vertical='SERVICE_QUEUE'` เท่านั้น; NULL เสมอสำหรับร้านอื่น) ยังไม่เคย sync เข้าเอกสารนี้มาก่อน (หนี้เดิม — รายละเอียดเต็ม: constraint EXCLUDE `Order_service_seat_no_overlap`, state machine ของ `appointmentStatus`, กฎมัดจำ อยู่ที่ `docs/20 - Features/00024 - Service Appointment Booking/{SRS,DATABASE}.md`). 🛑 ตั้งแต่ 2026-08-08: `serviceStart`/`serviceEnd`/`appointmentStatus`/`depositAmount` ถูก select เพิ่มใน `getThreadPanelOrders()` (ชื่อเดิม `getOrdersByCustomer` — เปลี่ยน 2026-09-05, `src/services/order.service.ts`) **และ** `inbox/[conversationId]/page.tsx` เพื่อป้อนแกนสถานะนัดในห้องแชท (`src/lib/chat-service-progress.ts` — ดูด้านล่าง) — สอง select ต้อง sync ฟิลด์ชุดนี้เสมอ ไม่งั้นออเดอร์ที่โหลดทีหลัง (lazy-load) จะกลายเป็น walk-in เงียบ ๆ |

**Index:** `[slipFileId]` — รองรับ `/api/files` order-slip gate

**`src/lib/chat-service-progress.ts` (ใหม่ 2026-08-08, feature 00024/00018/00036):** adapter pure module ที่แปล `serviceStart`/`serviceEnd`/`appointmentStatus`/`Order.status` เป็นแกน "นัดถึงขั้นไหน" สำหรับแถบสถานะออเดอร์ในห้องแชทของร้าน `SERVICE_QUEUE` (คู่ขนานกับ `chat-order-progress.ts` ของแกนขนส่งที่ร้านอื่นใช้) — walk-in (ไม่มี `serviceStart`) ที่ยังไม่ปิดงาน = `PENDING` ("รอเริ่มงาน" — 00086 มติ 2026-10-30 · เดิม "รับงานแล้ว" · ป้าย = `SERVICE_STATUS_META.WALK_IN.seller` · งานหน้าร้าน `arrivalMode=WALK_IN` ที่มีเวลาแต่ยังไม่เริ่มก็เป็น `PENDING`) · **00086:** เพิ่มขั้น `IN_SERVICE` "กำลังให้บริการ" (`serviceStartedAt`) และ `FINISHED_AWAITING_CLOSE` "ทำเสร็จ · รอปิดงาน" (`serviceFinishedAt`) ยังค้างจนปิดงาน · `COMPLETED`/`NO_SHOW`/`CANCELLED`/**ปิดงานแล้ว (`serviceClosedAt`)** = หลุดจากรายการงานค้างทันที · **00073:** ลูกค้ายืนยันก่อนร้านปิด = `AWAITING_CLOSE` (ยังค้าง) · ป้ายมาจาก `src/lib/service-status.ts` (ป้ายชุดเดียว 10 ตัวของงานบริการ — ฝั่งร้าน/ฝั่งลูกค้า)

#### OrderItem (`prisma/schema.prisma:183`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `orderId` | String FK → Order | cascade delete |
| `productId` | String? FK → Product | nullable — `SetNull` เมื่อ product ถูกลบ (FR-6.7 snapshot) |
| `name` | String | snapshot ชื่อ ณ เวลาสั่ง |
| `description` | String? | snapshot คำอธิบาย |
| `qty` | Int | ≥1 |
| `price` | Decimal(12,2) | snapshot ราคา **≥0** — ฿0 บันทึกได้ (2026-08-10: ร้านคิวงานรับจองไว้ก่อนโดยยังไม่เก็บเงิน/ไม่เก็บมัดจำ) ติดลบไม่ได้ |

#### OrderEvent (`prisma/schema.prisma:2721`)

> Activity Log ระดับออเดอร์ ("ใครทำอะไรกับออเดอร์นี้เมื่อไหร่") — คนละคำถามกับ `Order.status`. **insert-only** ไม่มี UPDATE/DELETE ผ่าน application code (หลักฐานข้อพิพาท). รายละเอียดเต็ม: `docs/20 - Features/00033 - Backdated Order Date/`

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `orderId` | String FK → Order | cascade delete |
| `type` | String | **ปัจจุบัน 35 ค่า** ใน `ORDER_EVENT_TYPES` (นับจากโค้ด 2026-10-26: 27 ณ 00073 + 00078 ×3 + 00080 ×3 [`MANUAL_DISPATCHED`/`SELLER_DELIVERED`/`MANUAL_DISPATCH_UNDONE`] + **00085 ×2** [`PARCEL_PROBLEM_CLOSED`/`PARCEL_PROBLEM_REOPENED`]) — ข้อความ "27/30/+2" ที่ตามหลังเป็นประวัติการออกแบบ · ดู §8.1b (SSOT: `src/lib/order-event.ts::ORDER_EVENT_TYPES`) · **feature 00078 ออกแบบเพิ่ม +3 → 30 ค่า (ยังไม่ implement · M4 — ดู §6.72)** · **feature 00080 ออกแบบเพิ่ม +2** (`MANUAL_DISPATCHED`, `SELLER_DELIVERED` — ดู §8.1b; จำนวนรวมให้ตรวจกับ `ORDER_EVENT_TYPES` ตอน implement) |
| `actorUserId` | String? FK → User | `SetNull` เมื่อลบ user — ห้าม fallback เป็นเจ้าของร้าน |
| `meta` | Json default `{}` | โครงต่างกันตาม `type` — **ห้ามมี PII ผู้ซื้อดิบ** (เบอร์/อีเมล/ที่อยู่) เด็ดขาด |
| `occurredAt` | DateTime (ไม่มี default) | 🛑 **เวลาจริงที่เหตุการณ์เกิด เสมอ — ห้ามย้อนตามวันที่ที่ผู้ใช้กรอก** (เช่น `Order.createdAt` ที่ backdate ได้ตาม feature 00033). วันที่สั่งซื้อที่ผู้ขายเลือกอยู่ใน `meta.orderedAt`/`orderedAtFrom`/`orderedAtTo` เท่านั้น — ประวัติคือหลักฐาน |
| `seq` | Int `@unique @default(autoincrement())` | tie-break ลำดับเมื่อ `occurredAt` ชนกันเป๊ะ (ห้ามใช้ `id` — uuid v4 สุ่ม) |
| `createdAt` | DateTime `@default(now())` | เวลาที่แถวถูกบันทึก — แยกจาก `occurredAt` |

**🛑 CHECK constraint `OrderEvent_type_check` เป็น unmanaged SQL** (Prisma DSL ประกาศ CHECK ไม่ได้) — ห้าม `prisma db pull`/`migrate dev` เด็ดขาด (introspect ไม่เห็น CHECK นี้ แล้วจะสร้าง migration ที่ DROP ทิ้ง). **ใครเพิ่ม event type ใหม่ ต้องเขียน migration แบบอ่านรายชื่อเดิมจาก `pg_constraint` แล้วต่อท้าย** ห้าม hardcode รายชื่อเต็มทับของเดิม — มี branch คู่ขนานเคยรันพร้อมกันแล้ว DROP+ADD ของอีกฝ่ายลบค่าทิ้งเงียบ ๆ มาแล้วจริง (ดู `prisma/migrations/20260806150000_order_event_date_changed/`)

#### ShipmentTracking (`prisma/schema.prisma:196`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `orderId` | String `@unique` FK → Order | 1 order = 1 tracking |
| `provider` | String | ชื่อขนส่ง |
| `trackingNo` | String | หมายเลขพัสดุ |
| `status` | String default `"SHIPPED"` | |
| `lastSyncAt` | DateTime? | Phase 2 — shipping status sync |
| `dispatchedAt` | DateTime? (`timestamptz(3)`) | **feature 00080 (ออกแบบแล้ว · ยังไม่ implement)** — เวลาที่ร้านกด "จัดส่งแล้ว" · NULL = ยังไม่กด หรือใบเก่าก่อนมีฟีเจอร์ · ผู้อ่าน "เวลาส่งจริง" (เหรียญ FAST_SHIPPING · "แจ้งเมื่อ") ใช้ `dispatchedAt ?? createdAt` · หลังแยกขั้น `createdAt` = เวลาบันทึกเลข · ไม่ backfill · ดู §2.1a |
| `outboundShippingCost` | Decimal(12,2)? | **feature 00078 (ออกแบบแล้ว · M6)** — ต้นทุนค่าส่ง "ขาไป" ของพัสดุที่ร้านส่งเอง · NULL = ยังไม่ระบุ (นับ pending) ≠ 0 = ไม่มีค่าใช้จ่ายจริง · CHECK `>= 0` · 🛑 ต้นทุนของร้าน ซ่อนจากระดับเงิน `NONE` และห้ามส่งหน้า guest `/o/{token}` · ชื่อต่างจาก `OrderReturn.shippingCost` (ขากลับ 00056) โดยเจตนา · ดู §6.72 |

#### Review (`prisma/schema.prisma:209`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `orderId` | String `@unique` FK → Order | 1 order = 1 review |
| `reviewerUserId` | String? FK → User | null = anonymous guest buyer |
| `reviewerContact` | String? | phone/email ของ anonymous reviewer — PII |
| `rating` | Int | 1-5 |
| `comment` | String? | ≤500 chars |
| `images` | Json `@default("[]")` | **feature 00041** — fileId ของรูปแนบ ≤4 ใบ (BR-BOE-19); เพดานจำนวนบังคับที่ service ไม่ใช่ DB CHECK · ขนาดต่อไฟล์บังคับที่ `/api/uploads/commit` |
| `shopReplyComment` | String? `@db.Text` | **feature 00041** — คำตอบของร้าน 1 ต่อ 1 รีวิว (BR-BOE-21) ตอบซ้ำ = **เขียนทับ** ไม่ใช่แถวใหม่ จึงเป็นคอลัมน์ inline ไม่ใช่ตารางแยก |
| `shopRepliedAt` | DateTime? | เวลาที่ตอบ — 🛑 ต้องมีคู่กับ `shopReplyComment` เสมอถึงจะนับว่า "ตอบแล้ว" (แถวเก่ามีข้อความโดยไม่มีเวลาได้) |
| `shopRepliedByUserId` | String? FK → User `onDelete: SetNull` | ใครในร้านเป็นคนตอบ — **บันทึกแล้วแต่ยังไม่มีหน้าจอไหนแสดง** (หนี้ที่รู้ตัว: ร้านที่มีพนักงานหลายคนยังตรวจสอบย้อนหลังไม่ได้) |
| `deletedAt` | DateTime? | **feature 00041 — soft delete ที่ "ต้องมี" ไม่ใช่ทางเลือกเชิงสไตล์** ดูกล่องเตือนด้านล่าง |
| `updatedAt` | DateTime `@updatedAt` | ขยับทุกครั้งที่แถวถูกแก้ **รวมตอนร้านตอบกลับ** — ห้ามใช้วัด "ผู้ซื้อแก้ไขกี่ครั้ง" ตรง ๆ |

🛑 **ทำไม Review ต้อง soft delete:** `canEditReview()` นับหน้าต่างแก้ไข 24 ชม. จาก `createdAt`
ถ้า hard-delete แล้วเขียนใหม่ได้ แถวใหม่จะได้ `createdAt` ใหม่ = เริ่มจับเวลาใหม่ ⇒ ลบ-เขียนใหม่
ทุก 23 ชม. ก็แก้รีวิวได้ตลอดกาล ทำลาย BR-BOE-17 ทั้งข้อ. แถวยังอยู่ ⇒ `Order.review` ไม่เป็น null
⇒ guard ของ `createReview()` ยังทำงาน ⇒ `createdAt` ไม่มีวันรีเซ็ต

🛑 **ทุก read path ต้องกรอง `deletedAt: null`** ยกเว้น 2 จุดที่ต้องไม่กรองโดยตั้งใจ:
`createReview()` guard (ต้องเห็นแถวที่ถูกลบเพื่อกันเขียนใหม่) และ `linkBuyerHistory`

**หมายเหตุ:** anonymous review นับเข้า avgRating แต่ **ไม่นับ** unique reviewer ของ Community Favorite badge

#### TrustScoreHistory (`prisma/schema.prisma:222`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `userId` | String FK → User | |
| `score` | Int | snapshot คะแนน 0-100 |
| `breakdown` | Json | breakdown 5 component (verification, orders, rating, age, badges) |
| `calculatedAt` | DateTime | |

#### SellerWallet (`prisma/schema.prisma:234`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `shopId` | String `@unique` FK → Shop | 1:1 Shop |
| `balance` | Int default 0 | หน่วย ฿ integer; **CHECK(balance ≥ 0)** enforce ใน migration SQL |

**หมายเหตุ:** CHECK constraint สร้างด้วยมือใน migration SQL (Prisma ไม่ generate CHECK อัตโนมัติ)

#### WalletTransaction (`prisma/schema.prisma:246`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `walletId` | String FK → SellerWallet | |
| `type` | String | `TOPUP` / `DEDUCT` |
| `amount` | Int | หน่วย ฿ |
| `balanceAfter` | Int | ยอด balance หลัง transaction |
| `description` | String | คำอธิบาย — ไม่มี PII |
| `refId` | String? | orderId หรือ topUpRequestId (audit trail) |

**Index:** `[walletId, createdAt]`

#### TopUpRequest (`prisma/schema.prisma:262`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `shopId` | String FK → Shop | |
| `amount` | Int | หน่วย ฿ (100-100000) |
| `slipFileId` | String | fileId ของสลิปโอนเงิน — KYC-class file (admin-only viewer) |
| `status` | String default `"PENDING"` | `PENDING` / `APPROVED` / `REJECTED` |
| `reviewedById` | String? FK → User | admin ที่ approve/reject — RC-7 self-block |
| `reviewedAt` | DateTime? | |
| `rejectedReason` | String? | ≤500 chars |
| `notifiedAt` | DateTime? | null = ยังไม่แจ้ง seller; ใช้ `/api/wallet/events` poll |

**Indexes:** `[status]`, `[shopId]`, `[slipFileId]`, `[shopId, status, notifiedAt]`

#### SmsCode (`prisma/schema.prisma:285`)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `codeHash` | String `@unique` | SHA-256 hex ของ raw 12-char code — **hash-at-rest** (RC-3/D1) |
| `orderId` | String FK → Order | cascade delete |
| `buyerPhone` | String | เบอร์ buyer — PII |
| `expiresAt` | DateTime | TTL 72 ชั่วโมงจากเวลา issue |
| `usedAt` | DateTime? | null = ยังไม่ใช้ (single-use) |
| `deliveryStatus` | String default `"PENDING"` | `PENDING` / `SENT` / `FAILED` — ใช้ reconcile crash (AR-1) |

**Indexes:** `[codeHash]`, `[orderId]`, `[expiresAt]`

#### ShopPageLayout (`prisma/schema.prisma:2705`) — feature 00035

> สวิตช์เผยแพร่ + ลำดับแท็บของหน้าร้านสาธารณะ — 1:1 `Shop`

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `shopId` | String `@unique` FK → Shop | cascade delete — 1 ร้าน 1 ชุดตั้งค่า (pattern เดียวกับ `AutoReplyConfig`) |
| `isPublished` | Boolean `@default(true)` | สวิตช์เผยแพร่ทั้งหน้า (FR-9.14) — 🛑 default มีผลเฉพาะตอน INSERT แถวใหม่เท่านั้น ร้านที่ยังไม่เคยมีแถวนี้เลย (ไม่มีแถว ≠ ไม่เผยแพร่) ต้อง fallback เป็น `true` ที่ชั้น service เสมอ (`getShopPageLayout`) ห้ามพึ่ง DB default อย่างเดียว |
| `tabOrder` | String[] `@default([])` | ลำดับ tab key ที่ร้านจัดเอง — เก็บแค่ "ลำดับ" ไม่ใช่ "รายการที่จะแสดง" ค่าที่ถูกต้อง 7 ตัว (SSOT `src/lib/profile-tab-keys.ts::PROFILE_TAB_KEYS`) — ว่าง `[]` = ใช้ลำดับ default ของระบบ; ไม่มี CHECK ที่ DB (validate ที่ Valibot อย่างเดียว มิเรอร์ `Shop.categories`) |
| `createdAt` / `updatedAt` | DateTime | |

#### ShopPageBlock (`prisma/schema.prisma:2753`) — feature 00035

> บล็อกเหนือแถบแท็บของหน้าร้านสาธารณะ — มี 2 ชนิด: `BADGE_HIGHLIGHT` (เหรียญตราเด่น, ≤1 แถวต่อร้าน) และ `FACEBOOK_POST` (โพสต์ Facebook, หลายแถวได้)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `shopId` | String FK → Shop | cascade delete |
| `type` | String | `BADGE_HIGHLIGHT` / `FACEBOOK_POST` — ดู §8.2b |
| `sortOrder` | Int `@default(0)` | ตำแหน่งในกลุ่มบล็อกของร้านนี้ — เขียนทับเป็น `0..n-1` ทุกครั้งที่บันทึก ไม่มี unique |
| `badgeIds` | String[] `@default([])` | ใช้เฉพาะ `type=BADGE_HIGHLIGHT` — เก็บ `UserBadge.id` (ไม่ใช่ `Badge.id`) ไม่มี FK จริง (array) ฝั่งอ่านต้อง query `UserBadge` ซ้ำเสมอว่ายังเป็นของร้าน/ผู้ใช้นี้ + `Badge.type='ACHIEVEMENT'` |
| `facebookPostId` | String? FK → FacebookPost | ใช้เฉพาะ `type=FACEBOOK_POST` — `onDelete: Cascade` (โพสต์ต้นทางหาย → แถวนี้หายไปเงียบ ๆ ไม่เหลือ orphan) |
| `createdAt` / `updatedAt` | DateTime | |

**🛑 CHECK constraints (unmanaged SQL — ห้าม `prisma db pull`/`migrate dev`):**
- `ShopPageBlock_type_check` — `type` ∈ `('BADGE_HIGHLIGHT','FACEBOOK_POST')`
- `ShopPageBlock_type_fields_check` — `type='BADGE_HIGHLIGHT'` ⇒ `facebookPostId IS NULL AND cardinality(badgeIds)<=4`; `type='FACEBOOK_POST'` ⇒ `facebookPostId IS NOT NULL AND cardinality(badgeIds)=0`
- `ShopPageBlock_sortOrder_non_negative` — `sortOrder >= 0`

**Partial unique indexes (unmanaged SQL — Prisma DSL ประกาศไม่ได้):**
- `ShopPageBlock_shopId_badgeHighlight_key` — `(shopId) WHERE type='BADGE_HIGHLIGHT'` (เหรียญตราเด่นมีได้แถวเดียวต่อร้าน)
- `ShopPageBlock_shopId_facebookPostId_key` — `(shopId, facebookPostId) WHERE type='FACEBOOK_POST' AND facebookPostId IS NOT NULL` (โพสต์เดียวกันเพิ่มซ้ำในร้านเดียวกันไม่ได้)

**Indexes:** `[shopId, sortOrder]` (อ่านเรียงตำแหน่ง — public render + builder canvas), `[facebookPostId]` (lookup ย้อนกลับ)

#### FacebookPost (`prisma/schema.prisma:2650`) — feature 00029

> 🛑 **หนี้เดิม:** ตารางนี้มาจาก feature 00029 (แท็บความคิดเห็น Facebook) ที่ยังไม่เคยเขียน SRS/SDS/API/Tests เลย — entry ด้านล่างเป็น**เวอร์ชันย่อ**เพิ่มเข้ามาเพราะ feature 00035 แตะตารางนี้ตรง ๆ (เพิ่ม 2 คอลัมน์ mirror) **`ShopChannel` และ `PageComment` ที่เกี่ยวข้องกันยังไม่มี entry ในเอกสารนี้เลย** — ยังเป็นหนี้ค้าง ไม่ใช่ครบแล้ว

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `shopChannelId` | String FK → ShopChannel | cascade delete (ตารางนี้ยังไม่ได้เขียนใน SRS — ดูหมายเหตุด้านบน) |
| `externalPostId` | String `@unique` | id ฝั่ง Meta รูปแบบ `"{pageId}_{postNum}"` — กันซ้ำ |
| `message` / `permalink` / `thumbnailUrl` | String? | เนื้อหา/ลิงก์/รูปปกโพสต์ — `thumbnailUrl` เป็น URL ของ Meta ตรง ๆ (ไม่ mirror) |
| `createdTime` / `lastCommentAt` | DateTime? | เวลาโพสต์ / เวลาคอมเมนต์ล่าสุด (ตัวหลังใช้เรียงรายการ) |
| `mediaType` | String? | `video`/`photo`/`album`/`link`/`status` |
| `reactionCount` / `fbCommentCount` / `shareCount` | Int? | ยอด engagement — `NULL` = ยังไม่เคยดึง ต่างจาก `0` |
| `statsSyncedAt` | DateTime? | เวลาที่ sync ยอด engagement ล่าสุด |
| `mirroredFileId` | String? | **feature 00035** — fileId ของ storage ที่ mirror รูปปกแล้ว, เขียนครั้งแรกตอนร้านกด "เพิ่มลงหน้าร้าน" เท่านั้น (ไม่ mirror ทุกโพสต์ที่ดึงมา) `NULL` = ไม่เคยถูกเพิ่มลงหน้าร้านของร้านไหนเลย |
| `mirroredAt` | DateTime? | **feature 00035** — เวลาที่ mirror สำเร็จ |

**Index:** `[shopChannelId, lastCommentAt]`

#### ShopChannel (`prisma/schema.prisma:1294`) — เวอร์ชันย่อ (feature 00038)

> 🛑 **หนี้เดิม:** ตารางเต็มยังไม่มี entry ในเอกสารนี้ (มาจาก feature 00018 — ยังไม่เคยเขียน
> SRS/SDS/API/Tests) ด้านล่างคือ**เฉพาะ 4 คอลัมน์ใหม่**ที่ feature 00038 เพิ่มเข้ามา ไม่ใช่ตารางเต็ม

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `commentPublicReplyEnabled` | Boolean default `false` | สวิตช์ "ตอบใต้คอมเมนต์" ต่อเพจ |
| `CommentReplyRule` | ตารางใหม่ (00038 E2, 2026-08-15) | กฎตอบคอมเมนต์ตามคีย์เวิร์ดต่อร้าน — `shopChannelId` NULL = ทุกเพจ · `normalizedPhrases` เก็บรูปที่ผ่าน `normalizeMessage()` (**แก้ตัว normalize ต้อง backfill ทั้งตารางในรอบ deploy เดียวกัน**) · เลือกกฎด้วย `src/lib/comment-rule-match.ts` (เจาะจงเพจ → priority → createdAt → id) · **คืนกฎเดียว** และ **ไม่ข้ามสวิตช์หลักของเพจ** |
| `CommentReplyLog.matchedRuleId` | String? (FK SetNull) | กฎที่ถูกใช้กับคอมเมนต์นี้ — NULL = ตกไปใช้ข้อความ fallback ของเพจ |
| `commentPublicReplyText` | String? `@db.Text` | ข้อความสวิตช์ A — เปิดสวิตช์แล้วข้อความว่างไม่ได้ (บังคับที่ Valibot) · **เก็บเป็น template:** `{ชื่อ}` = ชื่อ Facebook ของผู้คอมเมนต์ แทนค่าตอนส่งด้วย `renderCommentReplyText()` (`src/lib/comment-reply-template.ts` — SSOT ที่เดียว) ⇒ **ค่าที่เก็บกับค่าที่ลูกค้าเห็นไม่ใช่สตริงเดียวกัน** ห้ามเทียบตรง ๆ · ข้อความที่เหลือว่างหลังแทนชื่อถือเป็น `DISABLED` ไม่ส่งออก |
| `commentPrivateReplyEnabled` | Boolean default `false` | สวิตช์ "ทักแชทส่วนตัว" ต่อเพจ — แยกอิสระจากสวิตช์ A |
| `commentPrivateReplyText` | String? `@db.Text` | ข้อความสวิตช์ B |

**คอลัมน์กลุ่ม LINE (feature 00025 + ส่วนขยาย 2026-08-12)** — `provider='LINE'` เท่านั้นที่ใช้ ที่เหลือเป็น `NULL` ตลอด

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `channelSecretEnc` | String? | Channel secret ผ่าน AES-256-GCM — ใช้ตรวจ `x-line-signature`. Messenger/IG ใช้ app secret ระดับแอป จึงเป็น `NULL` เสมอ |
| `basicId` | String? | Basic ID ของ OA (`@xxxxxxx`) โชว์ให้ร้านยืนยันว่าเชื่อมถูกบัญชี |
| `quotaValue` / `quotaUsed` / `quotaFetchedAt` | Int? / Int? / DateTime? | cache โควตาข้อความรายเดือน TTL 5 นาที — 🛑 `quotaValue=null` ตัวเดียว **แยก "ไม่จำกัด" ออกจาก "ยังไม่เคยอ่าน" ไม่ได้** ต้องอ่านคู่ `quotaFetchedAt` เสมอ · อ่านไม่ได้ = **ไม่บล็อกการส่ง** (TD-006) |
| `lineTokenExpiresAt` | DateTime? | วันหมดอายุ access token จาก `POST /v2/oauth/verify` · **`NULL` = ไม่หมดอายุ หรือ ยังไม่เคยอ่าน** · 🛑 **ใช้เตือนเท่านั้น ห้ามอ่านในเส้นทางส่งข้อความ** (เป็นภาพนิ่ง — ร้าน revoke เมื่อไหร่ก็ได้) |
| `lineTokenCheckedAt` | DateTime? | เวลาที่อ่านค่าข้างบนล่าสุด — ต้องอ่านคู่กันเสมอ (กติกาเดียวกับ `quotaValue`/`quotaFetchedAt`) |
| `lineLastInboundFailAt` | DateTime? | เวลาที่ webhook ปฏิเสธ event ล่าสุด |
| `lineInboundFailCount` | Int default `0` | นับสะสม เคลียร์เป็น 0 เมื่อ ingest สำเร็จ |
| `lineLastInboundFailReason` | String? | `SIGNATURE_MISMATCH` \| `DESTINATION_NOT_FOUND` |

> 🛑 **ทำไมต้องมี 3 คอลัมน์ล่าง:** ลายเซ็นไม่ผ่านและ `destination` หาช่องทางไม่เจอ **ต้องตอบ HTTP 200 เสมอ**
> (BR-LINE-05/06) ⇒ ขาเข้าตายได้เงียบสนิทโดยไม่มีสถานะ ไม่มี error และ Vercel plan นี้ query runtime log
> ย้อนหลังไม่ได้ · เป็นเหตุผลเดียวกันที่ทำให้ `POST /v2/bot/channel/webhook/test` ของ LINE ตอบ
> `success:true` ได้ทั้งที่เราประมวลผล event ไม่ได้เลย — **ปุ่มตรวจสุขภาพต้องอ่านตัวนับนี้เป็นจังหวะที่สอง
> ห้ามเชื่อ `success` ของ LINE อย่างเดียว**

> 🛑 `ShopChannel` มี `accessTokenEnc` + `channelSecretEnc` อยู่แถวเดียวกัน — query ที่คืนคอลัมน์เหล่านี้
> ให้ client ต้อง `select` ระบุคอลัมน์เสมอ ห้ามคืนทั้งแถว

#### PageComment (`prisma/schema.prisma:2790`) — เวอร์ชันย่อ (feature 00038)

> 🛑 **หนี้เดิม:** ตารางเต็มยังไม่มี entry ในเอกสารนี้ (มาจาก feature 00029) ด้านล่างคือ**เฉพาะ
> คอลัมน์ใหม่**ที่ feature 00038 เพิ่มเข้ามา

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `isAutoReply` | Boolean default `false` | คำตอบใต้คอมเมนต์นี้ถูกเขียนโดยระบบตอบอัตโนมัติ (ไม่ใช่คนในทีมร้าน) — ใช้แยกสถานะที่ 3 "บอทตอบแล้ว". 🛑 **มีผู้เขียน 2 ราย** (เราเขียนตอน `replyToComment()` / webhook เขียนอีกครั้งตอน Meta echo กลับมา) — `ingestFeedComment`'s `update` block **ห้ามใส่คอลัมน์นี้เด็ดขาด** ไม่งั้นธงถูกรีเซ็ตเป็น `false` เงียบ ๆ ทุกครั้งที่ Meta echo (`docs/conventions/external-payload-schema.md`) |
| `resolvedAt` | DateTime? | **ส่วนขยาย 2026-08-19** — คอมเมนต์นี้ "จบงานแล้ว" โดยที่ระบบเราไม่ได้เป็นคนตอบ. `NULL` = ยังไม่จบงาน (ค่าของทุกแถวที่มีอยู่ก่อนวันนั้น — additive ไม่มี backfill) |
| `resolvedByUserId` | String? | ใครกด — `NULL` เมื่อระบบเป็นคนตั้งเอง. **plain String ไม่ผูก FK** ตามแพตเทิร์นเดิมของตารางเดียวกัน (`repliedByUserId`) |
| `resolvedReason` | String? | `MANUAL` (ผู้ขายกดข้ามเอง) / `ALREADY_REPLIED_EXTERNALLY` (Facebook ตอบ `(#10900)` = เพจทัก private reply ไปแล้วจาก Business Suite). 🛑 CHECK ที่ชั้นฐาน 2 ตัวบังคับ: ค่าที่ไม่รู้จักเขียนไม่ลง (`PageComment_resolvedReason_check`) และ `resolvedAt`/`resolvedReason` ต้องมี/ไม่มีพร้อมกัน (`PageComment_resolved_pair_check`) — ตัวแปลงฝั่ง TS (`toResolvedReason`) fail-closed คืน `null` เมื่อเจอค่าที่สาม |

#### CommentReplyLog (ใหม่ — feature 00038)

> ประวัติทุกครั้งที่ระบบตัดสินใจเกี่ยวกับคอมเมนต์หนึ่งอัน (ตอบหรือข้าม) ทั้งโหมดอัตโนมัติและแมนนวล —
> มิเรอร์ `AutoReplyLog` (feature 00023) และทำหน้าที่กันซ้ำในตัวผ่าน partial unique index

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `shopChannelId` | String FK → ShopChannel | cascade delete |
| `postId` | String | อ้างอิง `FacebookPost.id` — ไม่ประกาศ FK จริง (log อยู่รอดแม้โพสต์ถูกลบ) |
| `commentId` | String FK → PageComment | คอมเมนต์ต้นเหตุ — cascade delete |
| `fromExternalId` | String? | ผู้คอมเมนต์ (PSID) — `NULL` = payload ไม่ส่ง `from` มา |
| `trigger` | String | `"AUTO"` / `"MANUAL"` |
| `actorUserId` | String? | `MANUAL` = คนที่กด · `AUTO` = `NULL` เสมอ |
| `publicReplyStatus` / `privateReplyStatus` | String? | `"SENT"` / `"SKIPPED"` / `"FAILED"` |
| `skipReason` | String? | รหัสเหตุผลที่ข้าม — ดู `docs/20 - Features/00038 - Comment Auto-Reply/DATABASE.md` §3.4 |
| `errorMessage` | String? `@db.Text` | 🛑 **DEPRECATED (2026-08-10) ห้ามเขียนเพิ่ม** — อ่านได้เฉพาะแถวเก่าที่ backfill ไม่ถึง ดูเหตุผลใต้ตาราง |
| `publicErrorMessage` | String? `@db.Text` | เหตุผลที่ "ตอบใต้คอมเมนต์" ล้มเหลว — คู่กับ `publicReplyStatus='FAILED'` เท่านั้น |
| `privateErrorMessage` | String? `@db.Text` | เหตุผลที่ "ทักแชท" ล้มเหลว — คู่กับ `privateReplyStatus='FAILED'` เท่านั้น |
| `conversationId` | String? | ห้องที่เกิดจาก private reply (ถ้าสำเร็จ) |

**🛑 ทำไมเหตุผลความล้มเหลวต้องแยก 2 คอลัมน์ (migration `20260810090000_comment_reply_error_per_side`):**
"ตอบใต้คอมเมนต์" กับ "ทักแชท" เป็นงานอิสระต่อกัน (BR-CR-A5 — public ล้มไม่หยุด private) เดิมใช้
`errorMessage` ร่วมกันคอลัมน์เดียว ซึ่งพัง 2 ทาง: (1) ล้มทั้งคู่ → private เขียนทับ public เพราะรัน
ทีหลังเสมอ (2) **public ล้มแล้ว private สำเร็จ → โค้ดเขียน `NULL` ทับ เหตุผลฝั่งสาธารณะถูกล้างทุกครั้ง**
ร้านเห็นป้าย "ไม่สำเร็จ" เปล่า ๆ ไม่มีอะไรให้อ่าน (user รายงานเอง 2026-08-10: *"เพราะ reply ไม่ผ่าน
อาจจะทักแชทได้ก็ได้"*) · `skipReason` **ไม่ต้องแยก** เพราะเขียนที่ `recordSkip()` ที่เดียวก่อนยิงฝั่งไหน
ทั้งสิ้น = เหตุผลระดับแถวจริง

**🛑 Partial unique indexes (unmanaged SQL — Prisma DSL ประกาศไม่ได้ — ห้าม `prisma db pull`/`migrate dev`):**
- `(shopChannelId, postId, fromExternalId) WHERE trigger='AUTO'` — กันซ้ำโหมดอัตโนมัติ "1 ครั้ง/คน/โพสต์" (กฎของ Deep เอง กันบอทดูเป็นสแปม)
- `(commentId) WHERE trigger='MANUAL'` — กันซ้ำโหมดแมนนวล "1 ครั้ง/คอมเมนต์" (เพดานจริงของ Facebook) — **แยกจากกฎ AUTO โดยตั้งใจ** ถ้าใช้ index เดียวครอบทั้งคู่ คนที่คอมเมนต์ 2 ครั้งบนโพสต์เดียวกันจะถูกร้านทักด้วยมือได้แค่ครั้งเดียวทั้งที่ Meta อนุญาต 2 ครั้ง

**Indexes:** `[shopChannelId, createdAt]`, `[commentId]`

---

#### ChatMessage — เวอร์ชันย่อ (ส่วนขยาย 2026-08-23, คิวส่งข้อความขาออก)

> 🛑 **หนี้เดิม:** ตารางเต็มยังไม่มี entry ในเอกสารนี้ (feature 00011/00018) ด้านล่างคือ**เฉพาะคอลัมน์ใหม่**ที่ CR
> "คิวส่งข้อความแชทผู้ขายแบบเข้าคิว" (2026-08-23) เพิ่มเข้ามา — รายละเอียดเต็มดู
> `docs/20 - Features/00018 - Facebook Chat Integration/EXTENSIONS-2026-08-23-outbound-queue.md`

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `sendLockedAt` | DateTime? | 🛑 เกณฑ์ความปลอดภัยของทั้งงาน: `NULL` = ยังไม่เคยแตะ Meta แน่นอน → ยิงได้ · มีค่า = เคยเริ่มยิงไปแล้ว ผลไม่แน่ชัด → **ห้าม claim ซ้ำ/ยิงซ้ำอัตโนมัติเด็ดขาด** |
| `sendLockedBy` | String? | ใครหยิบงานนี้ไปทำเป็นคนสุดท้าย: `'after'` \| `'sweep'` \| `'cron'` — **ไม่เคลียร์เมื่อสำเร็จ** โดยตั้งใจ บนแถว `SENT` มันจึงตอบว่า "ใครส่งสำเร็จ" (ใช้เป็นตัววัดหลัง deploy) |
| `sendPayload` | Json? | เจตนาการส่งที่ไม่มีคอลัมน์ของตัวเอง (sticker/template/messageTag) — มีความหมายเฉพาะตอน `deliveryStatus='QUEUED'` เท่านั้น ต้อง tolerate shape เก่า/ไม่รู้จัก (deploy กลางคิว = แถวนั้น `FAILED` ไม่ใช่ throw ทั้ง worker) |

`deliveryStatus` (คอลัมน์เดิม, `prisma/schema.prisma:1833`, `String?` ไม่มี CHECK constraint) เพิ่มค่าที่ 3
`'QUEUED'` — ปลายทางยังมีแค่ `SENT`/`FAILED` เหมือนเดิมทุกประการ ดูค่าครบทั้ง 4 ที่ §8.2d

**Index ใหม่:** partial `("conversationId","createdAt") WHERE "deliveryStatus"='QUEUED'` — ตารางนี้โต
~24,000 แถว/เดือน แต่แถวที่ค้างจริงมีหลักสิบ

---

#### ChatMessage.updatedAt / Conversation.metaBackfilledAt (ส่วนขยาย 2026-09-14, "ห้องแชทเปิดแล้วเห็นทันที")

> `docs/20 - Features/00018 - Facebook Chat Integration/EXTENSIONS-2026-09-14.md` — additive ล้วน ไม่แตะคอลัมน์เดิม

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `ChatMessage.updatedAt` | `DateTime @updatedAt @default(now())` | watermark แกนที่ 2 ของ delta (`GET .../messages?afterUpdatedAt=`) — Prisma เขียนให้เองทุก `update`/`updateMany` 🛑 **ห้ามเขียนมือ/raw SQL** (ด่าน `chat-message-no-raw-write.test.ts` สแกนทั้ง `src/`) 🛑 **แถวที่มีอยู่ก่อน migration `20260914150000` มีค่า `1970-01-01`** (fast default ของ Postgres 11+ — เขียนแบบนี้เพื่อไม่ต้อง `UPDATE`/rewrite ตารางที่ใหญ่ที่สุดในระบบ ~106k แถวตอนเขียน) ⇒ **ห้ามอ่านคอลัมน์นี้ตรง ๆ เป็น "เวลาแก้ล่าสุด" ต้องใช้ `max(createdAt, updatedAt)` เสมอ** (`src/lib/chat-message-store.ts::watermarksOf`) |
| `Conversation.metaBackfilledAt` | `DateTime?` | `null` = ยังไม่เคยไล่ดึงข้อความย้อนหลังจาก Meta ครบถึง `conversation.createdAt` (เปิดห้องครั้งถัดไปไล่ต่อ) · มีค่า = ครบแล้ว รอบถัดไปดึงหน้าเดียวพอ. 🛑 เธรดที่มีข้อความเกิน ~2,000 ใบ (limit 100 × เพดาน 20 หน้า/รอบ) ไม่มีวันได้ธง เพราะไม่เก็บ cursor ข้ามรอบ (known-gap ที่เปิดเผยแล้ว — ดู EXTENSIONS §8) |

**Index ใหม่:** `[conversationId, updatedAt]` (`ChatMessage_conversationId_updatedAt_idx`) — แกน `updatedAt` ของ delta ไม่ full-scan

---

#### BusinessPackageSubscription (`prisma/schema.prisma:1293`) — feature 00008 · ขยาย feature 00064

> 🛑 โมเดลนี้ **ไม่เคยอยู่ใน SRS เลยตั้งแต่ feature 00008** — เติมเข้ามาพร้อมกับ 00064 (2026-09-01)

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `id` | String UUID PK | |
| `ownerId` | String `@unique` | **1 เจ้าของบัญชี = 1 subscription** ไม่ว่าจ่ายทางไหน |
| `tier` | String | `GROWTH` \| `PRO` \| `BUSINESS` — ราคา/โควตา hardcode ที่ `src/lib/business-package.ts` |
| `status` | BusinessPackageStatus | `ACTIVE` \| `LOCKED_RENEWAL_FAILED` (`NOT_SUBSCRIBED` = ไม่มีแถว) |
| **`source`** | String default `'WALLET'` | 🆕 **ใครเก็บเงินและต่ออายุใบนี้** — `WALLET` \| `APPLE_IAP` |
| **`appleOriginalTransactionId`** | String? `@unique` | 🆕 รหัสธุรกรรมแรกฝั่ง Apple · UNIQUE บังคับ BR-IAP-04 |
| **`appleProductId`** | String? | 🆕 product id ใน App Store Connect |
| **`appleEnvironment`** | String? | 🆕 `Production` \| `Sandbox` |
| `activatedAt` | DateTime | subscribe ครั้งแรกเท่านั้น — ห้ามแตะตอน renew/upgrade/downgrade (cohort marker) |
| `currentPeriodStart` | DateTime | |
| `nextRenewalAt` | DateTime | 🛑 ใบ `APPLE_IAP` ค่านี้มาจาก `expiresDate` ของ Apple **ห้ามคำนวณ +30 วันเอง** |
| `lastRenewalAt` | DateTime? | |
| `lockedAt` | DateTime? | reset NULL ทันทีที่ reactivate สำเร็จ |

**index:** `(status, nextRenewalAt)` *(เดิม)* · `(source, status, nextRenewalAt)` *(ใหม่ — cron ต่ออายุ)*

🛑 **นิยาม "ใครต่ออายุ" เปลี่ยนไปแล้ว** — เดิมคือ "cron ของเราเสมอ" ตอนนี้ขึ้นกับ `source`:

| `source` | ใครเก็บเงิน | cron ของเราแตะไหม |
|---|---|---|
| `WALLET` | เรา (`deductCredit` จากกระเป๋าร้าน personal) | ✅ ใช่ |
| `APPLE_IAP` | **Apple** (ตัดบัตรผู้ใช้) | ❌ **ห้ามแตะเด็ดขาด** |

หักซ้ำ = เก็บเงินลูกค้าสองต่อ และถ้ากระเป๋าว่างจะกลายเป็น `LOCKED_RENEWAL_FAILED`
แล้ว `lockAllBusinessShops()` จะล็อกร้าน business **ทุกร้าน** ของเขาทั้งที่จ่ายเงินครบ
⇒ เกณฑ์อยู่ที่ `src/lib/subscription-source.ts` (fail-closed) มีเทส `[blocker]` + mutation 9 แบบคุม

#### AppleIapNotification (`prisma/schema.prisma`) — feature 00064 (ใหม่)

บันทึกดิบของ App Store Server Notifications v2

| Field | Type | หมายเหตุ |
|-------|------|---------|
| `id` | String UUID PK | |
| `notificationUUID` | String `@unique` | กุญแจกันประมวลผลซ้ำ — **insert ก่อนลงมือเสมอ** |
| `notificationType` | String | `DID_RENEW` · `EXPIRED` · `REFUND` · `DID_FAIL_TO_RENEW` · … |
| `subtype` | String? | `BILLING_RETRY` · `GRACE_PERIOD` · `VOLUNTARY` |
| `originalTransactionId` | String? | จับคู่กับ `BusinessPackageSubscription` |
| `environment` | String? | `Production` \| `Sandbox` |
| `signedPayload` | String `@db.Text` | JWS ดิบ — หลักฐานเวลามีข้อโต้แย้งเรื่องเงิน |
| `processedAt` | DateTime? | NULL = รับไว้แล้วแต่ยังทำไม่สำเร็จ |
| `error` | String? | เหตุผลที่ล้มเหลว — ไม่กลืนเงียบ |

**เหตุผลที่ต้องเป็นตาราง:** Vercel plan นี้ query runtime log ย้อนหลังไม่ได้ (404 · ยืนยัน 2026-08-08)
เรื่องเงินของลูกค้าต้องตรวจย้อนหลังได้เสมอ — แพตเทิร์นเดียวกับ `ChatHandoverEvent`

### 6.x OrderPayment — เงินที่ "ได้รับจริง" (feature 00050, 2026-08-15)

> migration `20260815190000_service_queue_order_payment` — **additive ล้วน ไม่แตะคอลัมน์เดิม**

🛑 **แยกจาก `Order.depositAmount` และ `Order.slipFileId` โดยเจตนา** — สองอันนั้นคือ *ข้อตกลง*
กับ *รูปภาพ* ส่วนตารางนี้คือ *ข้อเท็จจริงว่ามีคนกดยืนยันว่าเงินเข้าแล้ว* ก่อนหน้านี้ระบบไม่มี
ที่เก็บคำตอบนี้เลย (โค้ดเขียนสารภาพไว้เองที่ `APPOINTMENT_SUMMARY_LABEL.deposit`)

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `id` | TEXT PK | |
| `orderId` | FK → `Order.id` | ON DELETE CASCADE (เหมือน `OrderItem`/`OrderEvent`) |
| `shopId` | TEXT | **denormalized** — รวมยอดระดับร้าน/รายวันโดยไม่ต้อง join |
| `kind` | TEXT | `DEPOSIT` \| `BALANCE` |
| `amount` | DECIMAL(12,2) | CHECK `> 0` (`OrderPayment_amount_positive`) |
| `method` | TEXT | `TRANSFER` \| `CASH` \| `OTHER` · default `TRANSFER` |
| `slipFileId` | TEXT? | สลิปของ **ก้อนนี้** — 1 งานมีหลายก้อน/หลายสลิปได้ |
| `receivedAt` | TIMESTAMP | เวลาที่ **ได้รับเงิน** (≠ `createdAt` — บันทึกย้อนหลังได้) |
| `receivedByUserId` | TEXT | 🛑 บังคับมีเสมอ — "มีสลิป ≠ ได้รับเงิน" ต้องมีคนยืนยัน |
| `note` | TEXT? | **บันทึกภายในของร้าน ห้ามส่งลงหน้าลูกค้า** |
| `voidedAt` / `voidedByUserId` / `voidedReason` | | ยกเลิกรายการ (soft) — ไม่ลบแถว |

**Index:** `@@index([shopId, receivedAt])` (dashboard รายวัน) · `@@index([orderId])` (relation load)

**Relation ใหม่บน `Order`:** `payments OrderPayment[]` — ไม่เปลี่ยนโครงตาราง `Order`

🛑 **ไม่มีทาง `update` ยอดเงิน** ทั้งใน service และ API (มติหัวหน้า *"จ่ายมาแล้ว แก้ไม่ได้"*)
กรอกผิด = ยกเลิกรายการแล้วบันทึกใหม่ (การกลับรายการทางบัญชี)

#### 6.x.0 "ได้เงินหรือยัง" — เจ้าของคำตอบแยกตามประเภทร้าน (2026-08-31)

ระบบมีกลไกบันทึกเงิน **3 ตัวที่ไม่เขียนถึงกัน** ต้องรู้ว่าตัวไหนเป็นความจริงของร้านแบบไหน

| ประเภทร้าน / เงื่อนไข | เจ้าของคำตอบ | ฟีเจอร์ |
|---|---|---|
| `SERVICE_QUEUE` | **ตาราง `OrderPayment`** (มัดจำ + ส่วนที่เหลือ · รู้จำนวนเงิน) | 00050 |
| `ONLINE_SALES` · `LODGING` (ไม่ใช่ COD) | `Order.paymentConfirmedAt` (ธงใบเดียว · ไม่มีจำนวนเงิน) | 00062 |
| COD ทุก vertical | `Order.codReceivedAt` | เดิม |

🛑 **`Order.status === 'CONFIRMED'` ไม่ใช่คำตอบของคำถามนี้** — มันแปลว่า *ผู้ซื้อยืนยันว่าได้รับ
ของ/บริการแล้ว* ซึ่งเป็นตัวแทนที่ใช้ได้กับร้านขายของ (จ่ายก้อนเดียวก่อนรับของ) แต่ **ผิดกับร้านบริการ**
ที่จ่ายมัดจำ → เข้ารับบริการ → เก็บส่วนที่เหลือ ⇒ ใบที่ปิดงานแล้วแต่ยังไม่เก็บเงินเป็นเรื่องปกติ

`getPaymentBadge(status, paymentMethod, slipFileId, paymentConfirmedAt, money?)` —
พารามิเตอร์ที่ 5 คือทางที่บัญชีเงินเข้ามา **ชนะ `status` เสมอเมื่อมี** · ไม่ส่ง = ตรรกะเดิมทุกบรรทัด
(เป็นพารามิเตอร์ของฟังก์ชันเดิม ไม่ใช่ฟังก์ชันที่สอง — HR16)

🛑 **ห้ามให้ทั้งสองระบบโผล่บนบิลเดียวกัน** — เคยเกิดจริงบนบิลบริการ: ปุ่ม "รับเงินแล้ว" (บัญชี)
กับ "ได้รับเงินแล้ว" (ธง) อยู่ในหน้าเดียว กดคนละปุ่มได้ผลคนละอย่างโดยไม่มีอะไรฟ้อง
ด่านอยู่ที่ `OrderDetailClient.tsx` (`!isServiceQueue` หน้า `<PaymentReceivedCard>`) +
เทส `[blocker]` `src/lib/__tests__/payment-truth-per-vertical.test.ts`

**กติกานี้ครอบ 3 จอ ไม่ใช่แค่จอร้าน** (2026-08-31) — `/orders/{token}` (ร้าน) ·
`/o/{token}` ทั้งแบบล็อกอินและแบบผู้ถือลิงก์

🛑 **จอผู้ซื้อสองแบบต้องกินตัวเลขชุดเดียวกัน** — `o/[token]/page.tsx` คำนวณ `serviceMoney`
**ครั้งเดียวเหนือจุดแยกสาขา** `if (!session || !viewerUserId)` แล้วส่งให้ทั้งสองทาง
แก้ข้างเดียว = บิลใบเดียวกันขึ้นป้ายคนละอย่างก่อน/หลังล็อกอิน · จอ guest ได้ยอด
"จ่ายมาแล้ว/ยอดค้างชำระ" ด้วย (allow-list — ดู `00041/SRS.md`) แต่ **ไม่มี `entries`**
ด่าน: `buyer-seller-payment-parity.test.ts`

#### 6.x.1 ตัวคำนวณและเกณฑ์ที่ผูกกับตารางนี้ — `src/lib/order-payment.ts` (SSOT · HR16)

| ฟังก์ชัน | ตอบคำถาม | ห้าม |
|---|---|---|
| `computeOrderMoney()` | ยอดรวม/มัดจำ/รับแล้ว/ค้าง ของใบหนึ่ง | ห้ามบวกเองที่จอ — ตัวตัดยอดที่ถูกยกเลิก (`voidedAt`) อยู่ในนี้ |
| `computeOrderMoneyFromSerialized()` | เหมือนบน แต่รับค่าที่ข้าม RSC/JSON boundary มาแล้ว | ห้ามแต่ละจอ `Number(x)`/`new Date(y)` เอง |
| `hasMoneyStory()` | "ใบนี้มีเรื่องเงินให้พูดถึงไหม" = `totalReceived > 0 \|\| hasDeposit` | ห้ามเขียนนิพจน์ซ้ำที่จุดเรียก · **ไม่ใช่ด่าน vertical และใช้แทนกันไม่ได้** |

🛑 `hasMoneyStory()` ตัดสิน **3 จอพร้อมกัน** (รายการ `/orders` · หน้ารายละเอียดฝั่งร้าน ·
หน้าลูกค้า `/o/[token]`) เดิมเป็นนิพจน์ดิบเขียนซ้ำ 2 ที่โดยไม่มีเทสผูก — และรอบที่เพิ่มหน้ารายการ
เข้ามาเป็นที่ที่สาม ก็เกือบเขียนซ้ำอีก. เพี้ยนที่เดียว = **ใบเดียวกันขึ้นป้ายคนละคำในสองจอ
ห่างกันหนึ่งคลิก** โดยไม่มี `tsc`/build ตัวไหนฟ้อง เพราะทุกนิพจน์ถูกตามชนิด

**`getOrdersByShop(shopId, status?, opts?)`** รับ `opts.withPayments` — join แถวเงินเฉพาะร้าน
`SERVICE_QUEUE` (query นี้ไม่มีการแบ่งหน้า ดึงออเดอร์ทั้งร้านครั้งเดียว ต้นทุนโตตามจำนวนออเดอร์)
🛑 เงื่อนไขที่ใช้ดึง กับเงื่อนไขที่ใช้คำนวณ ต้องเป็น **สัญลักษณ์ตัวเดียวกัน** — แยกกันเมื่อไรจะเกิด
เคส "คำนวณเงินโดยไม่มีแถวเงินอยู่ในมือ" ซึ่งอ่านไม่ต่างจาก "ยังไม่จ่ายสักบาท" เลย
(ด่าน: `src/lib/__tests__/service-queue-vertical-gate.test.ts`)

### 6.z แผนการตรวจสอบร้านค้า — Shop Inspection Plan (feature 00060 — backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ)

> **สถานะ (อัปเดต 2026-09-05):** สคีมาและโค้ดฝั่ง backend **อยู่บนดิสก์จริงแล้ว** —
> migration `20260829120000_shop_inspection_plan` (7 ตาราง + 5 enum + `User.isInspector`)
> และ `20260905120000_inspector_role_audit` (`InspectionRound.summary`) · service + API ครบ
> 16 endpoint + cron `inspection-lifecycle` · เหลือหน้าจอ 4 surface
> 🛑 เลขคอลัมน์/enum ในหัวข้อนี้ต้องยืนยันกับ `prisma/schema.prisma` ทุกครั้งที่แก้ ไม่ใช่เชื่อ
> ตัวเลขในเอกสารต้นทาง (เอกสารต้นทางเขียนก่อน implement และมีจุดที่ implement เบี่ยงไปจริง —
> เช่น `InspectorRoleChange` ใช้ `actorUserId` ไม่ใช่ `changedByUserId` ตามที่ API.md ร่างไว้)
>
> โมดูลนี้เป็นแกนความน่าเชื่อถือที่ **แยกขาดจาก Trust Score/Trust Tier โดยสมบูรณ์** — ห้ามมีคอลัมน์/
> query ใดในกลุ่มนี้แตะ `trust-score.service` เลยแม้แต่บรรทัดเดียว (ดู `CONTEXT.md` หัวข้อ
> "ความน่าเชื่อถือ: สองแกน") · ห้ามใช้คำว่า "ระดับ/Level/Tier" — คำที่ใช้คือ **ขั้นการตรวจสอบ (step)**
>
> เอกสารต้นทาง: `docs/20 - Features/00060 - Shop Inspection Plan/{PRD,BRD,SRS,DATABASE,API}.md`

**คอลัมน์ใหม่บน `User`:** `isInspector Boolean @default(false)` — ไม่มีความสัมพันธ์เชิงลำดับชั้นกับ
`isAdmin` (ผู้ตรวจส่วนใหญ่เป็นบุคคลภายนอกที่จ้างรายครั้ง ไม่ใช่ทีมภายใน) · **ไม่มี endpoint ตั้งค่านี้
ในสัญญา API ที่ล็อกแล้ว (15 endpoint)** — ตั้งผ่าน DB โดยตรงเหมือน `User.isAdmin` (ดู §9.6)

#### `InspectionPlan` — 1 ร้าน 1 แผน (มิเรอร์โครง `InventoryEntitlement`)

| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| `shopId` | uuid | NO | FK → `Shop.id`, **UNIQUE** |
| `step` | int | NO | CHECK 1-4 — ขั้นการตรวจสอบปัจจุบัน |
| `status` | `InspectionPlanStatus` | NO | `ACTIVE \| LAPSED` **เท่านั้น — ห้ามเพิ่มค่าที่ 3** |
| `lapsedReason` | text? | YES | `"RENEWAL_FAILED"` \| `"OWNER_CANCELLED"` — String ตาม convention (ไม่มี DB CHECK) |
| `canceledAt` | timestamptz? | YES | OWNER กดยกเลิก — มีผลตอนสิ้นรอบบิล ไม่ใช่ทันที |
| `graceUntil` | timestamptz? | YES | เส้นตายผ่อนผันเมื่อหักเครดิตไม่สำเร็จ |
| `nextRenewalAt` | timestamptz | NO | = "สิ้นรอบบิล" ในตัวเอง — **ไม่มี `currentPeriodEnd` แยก** (ความหมายเดียวกัน, HR16) |
| `termsAcceptedAt` | timestamptz | NO | แคชค่าล่าสุด — แหล่งความจริงคือ `InspectionTermsAcceptance` |

🛑 **"ยกเลิกแล้วแต่ยังไม่หมดรอบ" = `status='ACTIVE' AND canceledAt IS NOT NULL` ไม่ใช่ค่าที่สามของ
enum** — ระหว่างนี้ป้ายบนโปรไฟล์สาธารณะยังแสดงปกติทุกประการ (ข้อตรวจอัตโนมัติยังรัน · รอบที่ค้างอยู่
ยังถูกทำต่อจนจบ)

#### `InspectionRound` — การตรวจหนึ่งครั้ง (ตัวมอบหมายงาน + ภาชนะหลักฐาน)

| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| `shopId` / `roomId` | uuid / uuid? | NO / YES | `roomId=NULL` = รอบระดับร้าน |
| `step` | int | NO | CHECK 1-4 |
| `method` | `InspectionMethod` | NO | `AUTO \| DOCUMENT \| VIDEO_CALL \| ONSITE` — **ไม่ผูกกับ `step` แบบ 1:1** |
| `inspectorUserId` | uuid? | YES | FK → `User.id` — NULL เมื่อ `method='AUTO'` **หรือ** เป็นรอบที่ cron สร้างล่วงหน้ายังไม่มอบหมาย |
| `inspectorDisplayName` | text | NO | **snapshot ชื่อ ณ รอบนั้น ไม่ใช่ live join** — ผู้ตรวจถูกแก้โปรไฟล์ทีหลังไม่กระทบประวัติเก่า |
| `assignedAt` | timestamptz | NO | เข้าคิวเมื่อไร — มีค่าเสมอแม้ยังไม่มีผู้ตรวจตัวจริง |
| `dueAt` | timestamptz? | YES | ควรเสร็จเมื่อไร (ผูกกับ `expiresAt` ของข้อตรวจ) — **คนละความหมายกับ `assignedAt`** |
| `completedAt` | timestamptz? | YES | `NULL` = คิวรอผู้ตรวจ — สถานะภายใน ผู้ซื้อห้ามเห็น |

🛑 **cron `/api/cron/inspection-lifecycle` ต้องสร้างรอบล่วงหน้าเองสำหรับข้อตรวจขั้น 2-4 ที่ใกล้หมดอายุ**
(lead time: `DOCUMENT`/`VIDEO_CALL` 14 วัน, `ONSITE` 30 วัน) — ถ้าไม่มีกลไกนี้ ร้านที่จ่ายเงินต่อเนื่อง
จะเห็นป้ายของตัวเองตกเป็น "รอตรวจซ้ำ" ทีละข้อโดยไม่มีใครมาตรวจซ้ำเลย ทั้งที่โค้ดถูกทุกบรรทัด (ฟีเจอร์
เสื่อมเองเงียบ ๆ ภายใน 6-12 เดือน) — จัดกลุ่มรอบตาม `(shopId, roomId, method)` ไม่ใช่รายข้อตรวจ

#### `InspectionResult` — ประวัติ "ช่วงที่ผลคงที่" ต่อข้อ (ผสม insert/update ไม่ใช่ append-only ล้วน)

| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| `shopId` / `roomId` | uuid / uuid? | NO / YES | `roomId=NULL` = ข้อผูกร้าน |
| `checkKey` | text | NO | 1 ใน 18 คีย์คงที่ — SSOT `src/lib/inspection/checks.ts` (ไม่ใช่ตาราง DB) |
| `roundId` | uuid? | YES | รอบที่ยืนยัน/สร้างแถวนี้**ล่าสุด** — `NULL` เมื่อเป็นแถว invalidate ที่ระบบสร้างเอง |
| `outcome` | `InspectionOutcome` | NO | `PASS \| FAIL \| NOT_APPLICABLE` **เก็บแค่ 3 ค่า** |
| `checkedAt` | timestamptz | NO | เวลาตัดสินครั้งแรก — เขียนครั้งเดียวตอน INSERT **ห้ามแก้อีกเลย** |
| `lastConfirmedAt` | timestamptz | NO | เวลายืนยันผลเดิมล่าสุด — UPDATE ได้ทุกครั้งที่ผลไม่เปลี่ยน |
| `expiresAt` | timestamptz? | YES | `= lastConfirmedAt + ttlDays(checkKey)` **ไม่ใช่นับจาก `checkedAt`** |
| `invalidatedAt` / `invalidatedReason` | timestamptz? / text? | YES | เปลี่ยนภาพประกาศ (`photos_match`) → เขียนแถวใหม่เสมอ |

🛑 **ไม่มี unique constraint บน `(shopId, checkKey)` หรือ `(roomId, checkKey)` ทั้งเต็มรูปและ partial**
— ถ้ามี ประวัติของช่วงก่อนหน้าจะหายทันทีที่ผลเปลี่ยน โดยไม่มีคำสั่งลบสักบรรทัดให้สังเกต

🛑 **สถานะที่ผู้ใช้เห็นมี 5 ค่า แต่คอลัมน์เก็บมี 3 ค่า** — 2 ค่าที่เหลือเป็น derived state
**ห้ามเก็บเป็นคอลัมน์เด็ดขาด**:

| สถานะที่แสดง | มาจาก |
|---|---|
| ผ่าน (`PASS`) | แถวล่าสุด `outcome='PASS'` และยังไม่หมดอายุ/ไม่ถูก invalidate |
| ไม่ผ่าน (`FAIL`) | แถวล่าสุด `outcome='FAIL'` |
| ไม่เกี่ยวกับร้านประเภทนี้ (`NOT_APPLICABLE`) | แถวล่าสุด `outcome='NOT_APPLICABLE'` |
| รอตรวจซ้ำ (`RECHECK_DUE`, derived) | แถวล่าสุด `outcome='PASS'` และ (`expiresAt <= now` หรือ `invalidatedAt` ไม่ว่าง) |
| ยังไม่มีข้อมูล (`NO_DATA`, derived) | ไม่มีแถวเลยสำหรับคู่ `(scope, checkKey)` นั้น |

**Tie-break หา "แถวล่าสุด" ต้องเป็นสูตรเดียวกันเป๊ะทั้ง TypeScript และ SQL:**
`ORDER BY checkedAt DESC, id DESC` — cron ของขั้น 1 เขียนหลายข้อของร้านเดียวกันในทรานแซกชันเดียว ⇒
`checkedAt` ซ้ำวินาทีกันเป็นเรื่องปกติของระบบนี้ ไม่ใช่ edge case (SSOT: `src/lib/inspection/result-status.ts`)

**สองคอลัมน์วันที่ห้ามสลับกัน:** `checkedAt` = "ผลเป็นค่านี้ตั้งแต่เมื่อไร" (นิ่ง) ·
`lastConfirmedAt` = "ตรวจล่าสุดเมื่อไร" (เลื่อนได้) — ป้าย "ตรวจล่าสุด" บนหน้าจอต้องอ่านจาก
`lastConfirmedAt` เท่านั้น ไม่งั้นข้อที่ผลนิ่งมานาน (สุขภาพดีที่สุด) จะโกหกผู้ใช้ว่าไม่ได้ถูกตรวจมานาน

#### `InspectionEvidence` — หลักฐานของรอบตรวจ

| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| `roundId` | uuid | NO | FK → `InspectionRound.id` |
| `resultId` | uuid? | YES | FK → `InspectionResult.id` — ผูกหลักฐานกับผลตรวจแถวใดแถวหนึ่งโดยเฉพาะ |
| `visibility` | `InspectionEvidenceVisibility` | NO | **default `PRIVATE` (fail-closed)** — ห้ามแก้เป็น `PUBLIC` |
| `kind` | `InspectionEvidenceKind` | NO | `PHOTO \| VIDEO_STILL \| DOCUMENT \| GEO` |
| `fileId` | text? | YES | CHECK: `fileId` หรือคู่ `(lat, lng)` ต้องมีอย่างน้อยหนึ่งอย่าง |
| `lat` / `lng` | decimal(9,6)? | YES | ใช้กับ `kind='GEO'` |

🛑 **`default='PRIVATE'` คือ fail-closed** — หลักฐานปิด (บัตรประชาชน/โฉนด/สเตทเมนต์/บัญชีธนาคาร) กับ
หลักฐานสาธารณะ (ภาพที่พัก) ใช้ตาราง**เดียวกัน** แยกด้วยคอลัมน์นี้คอลัมน์เดียว — ลืมส่งค่าจุดใดจุดหนึ่ง
= รั่วสู่สาธารณะทันที

#### `InspectionTermsAcceptance` — append-only แท้ ๆ

| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| `shopId` | uuid | NO | FK → `Shop.id` |
| `acceptedAt` | timestamptz | NO | เวลาที่กดยอมรับ |
| `step` | int | NO | CHECK 1-4 — ขั้นที่กำลังจ่ายในครั้งนั้น |
| `priceSnapshotBaht` | int | NO | ราคาที่แสดงให้ร้านเห็น ณ ตอนนั้น (snapshot — ราคาจะเปลี่ยนในอนาคต) |
| `termsVersion` | text | NO | เวอร์ชันข้อความเงื่อนไข ณ ตอนนั้น |

บันทึก**ทุกครั้ง**ที่ OWNER รับทราบเงื่อนไข "ไม่คืนเงิน + เส้นทางกรณีพบหลักฐานฉ้อโกง" ก่อนจ่ายเงิน
(สมัคร/อัปเกรด/ต่ออายุ) — `InspectionPlan.termsAcceptedAt` เก็บได้แค่ค่าล่าสุดจึงไม่พอเป็นหลักฐาน
ย้อนหลัง 🛑 **INSERT ในทรานแซกชันเดียวกับการหักเครดิตเสมอ ห้าม update แถวเดิม**

#### `InspectionIntakeQuota` — โควตารับสมัครใหม่รายเดือนต่อขั้น (ไม่มี FK ไปร้านใด)

| Column | Type | Null | หมายเหตุ |
|---|---|---|---|
| `periodYearMonth` | text | NO | รูปแบบ `"YYYY-MM"` ค.ศ. — ส่วนหนึ่งของ `@@unique` |
| `step` | int | NO | ส่วนหนึ่งของ `@@unique` |
| `capacity` | int | NO | เพดานจำนวนร้านใหม่ |
| `usedCount` | int | NO | default 0 |

🛑 **"ไม่มีแถว = โควตา 0 = ปิดรับ" (fail-closed ไม่ใช่ "ไม่จำกัด")** — นับแบบ conditional
`updateMany` (`usedCount < capacity`) ห้าม read-then-write แยกคำสั่ง · cron สร้างแถวเดือนถัดไป
ล่วงหน้าให้เองแบบ upsert idempotent โดยคัดลอก `capacity` ของเดือนปัจจุบัน

### 6.65 ใบเสร็จรับเงินของร้านบริการ (feature 00065, implement เสร็จ 2026-09-24)

> เฉพาะร้าน `Shop.vertical === 'SERVICE_QUEUE'` — vertical อื่นไม่มีทั้งการ์ดตั้งค่าและปุ่มพิมพ์เลย
> (ไม่ใช่ disabled) เอกสารต้นทาง: `docs/20 - Features/00065 - Service Receipt Printing/
> {PRD,BRD,SRS,SDS,DATABASE,API,TestCase}.md`

3 ตารางใหม่ทั้งหมด (additive, ไม่แตะ `Shop`/`Order`/`User` เดิม):

| Model | ความสัมพันธ์ | หน้าที่ |
|---|---|---|
| `ShopReceiptProfile` | 1:1 `Shop` (unique `shopId`) | ข้อมูลหัวใบเสร็จที่ร้านตั้งเอง — `legalName`/`address`/`taxId`(CHECK 13 หลัก, unmanaged SQL)/`phone`/`stamp`(fileId) ทุกช่อง optional; ไม่มีแถว = ยังไม่เคยตั้งค่า ไม่ใช่ error |
| `OrderReceipt` | 1:1 `Order` (unique `orderId`) | ใบเสร็จที่ออกแล้ว — `receiptNo` (unique ร่วมกับ `shopId`), `issuedAt`, `issuedByUserId` (FK→User, nullable, audit เบา — **คนละความหมายกับ "ผู้ขาย" ที่พิมพ์บนเอกสาร ซึ่งมาจาก `Order.createdByUserId` เสมอ**, HR16) |
| `ShopReceiptCounter` | composite PK `(shopId, period)` | ตัวนับเลขที่รายเดือน — `period` = `"YYYYMM"` **ปี ค.ศ.** (ต่างจากมาตรฐาน พ.ศ. ทั้งระบบโดยตั้งใจ — `receiptPeriodTH()` ใน `format-date.ts` แยกจาก `orderPeriodTH()`), `lastSeq` (CHECK > 0) |

**เลขที่ใบเสร็จ:** `"CA" + period(YYYYMM ค.ศ.) + lastSeq pad 4 หลัก` เช่น `CA2026090043` — ออกแบบ atomic ผ่าน `INSERT ... ON CONFLICT (shopId, period) DO UPDATE SET lastSeq = lastSeq + 1 RETURNING lastSeq` ในทรานแซกชันเดียวกับ `INSERT OrderReceipt` (`src/services/receipt.service.ts::issueOrReadReceipt`) — ชนกัน (`P2002` บน `orderId`) → rollback ทั้งทรานแซกชัน (ตัวนับย้อนคืน ไม่มีเลขข้าม) แล้วอ่านใบที่อีก request สร้างสำเร็จคืนแทน ทั้งสอง request ได้เลขเดียวกัน

🛑 **ใบที่ออกแล้วเปิดได้เสมอแม้ออเดอร์ถูกยกเลิกภายหลัง** (`issueOrReadReceipt` เช็ค `order.receipt` ก่อนเช็ค vertical/status ใด ๆ เสมอ) — เลขที่ของใบที่ถูกยกเลิกก็ห้ามถูกนำไปออกซ้ำให้ออเดอร์อื่น (`ShopReceiptCounter` ไม่เคยถูกย้อนคืนตอนยกเลิกออเดอร์)

### 6.66 ติดตามลูกค้า — `CustomerFollowUp` (feature 00066)

> เอกสารต้นทาง: `docs/20 - Features/00066 - Customer Follow-up Activities/` · migration
> `20260929100000_customer_follow_up` + `20260929100100_follow_up_cluster_indexes` (additive ตารางใหม่ว่าง)
> 🛑 **ผูกกับ "ห้องแชท" (`conversationId`) ไม่ผูก `Customer`** (SDS TD-FU-1) — ลูกค้าจำนวนมากไม่มีแถว `Customer`

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `id` | String PK (uuid) | |
| `shopId` | String FK→Shop | Cascade |
| `conversationId` | String FK→Conversation | Cascade |
| `type` | String default `FOLLOW_UP` | `FOLLOW_UP`/`MEET_CUSTOMER`/`OTHER` (§8.10) |
| `title` | String | trim แล้ว 1–200 ตัวอักษร |
| `note` | String? | ≤1000 · ค่าว่างเก็บเป็น `null` |
| `dueAt` | Timestamptz(3) | เวลาครบกำหนด · `allDay` = เที่ยงคืนไทยของวันนั้น |
| `allDay` | Boolean default false | |
| `assigneeUserId` | String? FK→User | SetNull · ต้องเป็นสมาชิกร้าน (เจ้าของ ∪ `ShopMember`) ตอนตั้ง |
| `status` | String default `OPEN` | `OPEN`/`DONE` |
| `outcome` | String? | `REACHED`/`NO_ANSWER`/`CALL_LATER`/`NOT_INTERESTED` — เฉพาะตอน `DONE` (ข้ามได้ = `null`) |
| `doneAt` / `doneByUserId` | Timestamptz(3)? / String? FK→User | SetNull |
| `snoozeCount` | Int default 0 | เพิ่มทีละ 1 ตอนเลื่อน (แก้เวลาผ่าน PATCH ไม่นับ) |
| `createdByUserId` | String? FK→User | SetNull |
| `remindedFor` | Timestamptz(3)? | ค่า `fireAt` ที่ "จอง" เตือนไปแล้ว — กัน cron เตือนซ้ำ (idempotency key ของ cron) |
| `remindedAt` | Timestamptz(3)? | เวลาที่จอง |
| `createdAt` / `updatedAt` | Timestamptz(3) | |

**Index:** managed 2 ตัว — `(shopId, dueAt)` · `(conversationId, status, dueAt)` · **unmanaged partial 4 ตัว** —
`(shopId, dueAt) WHERE status='OPEN'` · `(assigneeUserId, dueAt) WHERE status='OPEN'` ·
`(dueAt) WHERE status='OPEN'` · `(shopId, doneAt) WHERE status='DONE'`
· **index ธรรมดาใหม่บนตารางเดิม 2 ตัว (สำหรับ cluster query):** `ExternalContact(customerId)` ·
`Conversation(externalContactId)` (migration แยกไฟล์ `…follow_up_cluster_indexes`, `IF NOT EXISTS`, ไม่ใช้ `CONCURRENTLY`
เพราะ Prisma ห่อทรานแซกชัน — ถือ SHARE lock บล็อกการเขียนช่วงสร้าง)

**CHECK (unmanaged SQL — Prisma มองไม่เห็น ⇒ 🛑 ห้าม `prisma db pull`/`migrate dev`):**
`_type_check` · `_status_check` · `_outcome_check` (`NULL` หรือ 4 ค่า) ·
`_done_fields_check` (`OPEN` ⇒ `doneAt`/`doneByUserId`/`outcome` เป็น `NULL` ทั้งหมด · `DONE` ⇒ `doneAt NOT NULL`) ·
`_title_len_check` (`char_length(btrim(title))` 1–200) · `_note_len_check` (≤1000) · `_snooze_nonneg_check` ·
`_allday_midnight_check` (`allDay` ⇒ `dueAt` ตามเวลา `Asia/Bangkok` ต้องเป็น 00:00:00 พอดี).
รายชื่อค่าใน CHECK เป็นสแนปช็อต — เพิ่มค่า enum ต้องใช้ท่า additive (`docs/conventions/migration-check-constraint-additive.md`)

**"ลูกค้าเดียวกัน" (cluster) = `shopId:ExternalContact.customerId`** — ห้องที่ไม่มี contact/ไม่มี customer (รวมห้อง DEEP)
มีคีย์ของตัวเอง `v:<conversationId>` จึงไม่รวมกับใคร · นิยามอยู่ที่ `clusterKeySql()`
(`src/services/follow-up-scope.ts`) ที่เดียว — ห้ามเขียน join/เงื่อนไข cluster ที่อื่น (HR16) ·
แผงห้อง/ป้ายแถว/ตัวกรองกล่องแชทจึงนับรายการของทุกห้องใน cluster เดียวกัน

### 6.67 รายงานสรุปยอดเข้ากลุ่ม LINE — `LineReportGroup` + 4 ตาราง (feature 00070)

> เอกสารต้นทาง: `docs/20 - Features/00070 - LINE Group Summary Report/` · migration
> `20261005100000_line_group_summary_reports` (additive ตารางใหม่ว่าง) · เขียนจาก `prisma/schema.prisma` + migration จริง
> 🛑 **ต่างจากธรรมเนียม §8 (enum = String):** ฟีเจอร์นี้ใช้ **Prisma enum จริง (PostgreSQL enum type) 5 ตัว** — ดู §8.12 · เพิ่มค่าใหม่ต้อง `ALTER TYPE … ADD VALUE` ไม่ใช่แค่แก้ค่า String
> 🛑 **มี unmanaged SQL** (partial unique ×3 + CHECK ×7 + **[EXT-LINK] CHECK ×2 บน `LineReportSnapshot`**) ที่ Prisma มองไม่เห็น ⇒ **ห้าม `prisma db pull` / `migrate dev`**
> **EXT 2026-10-14:** migration ที่สาม `20261015090000_line_report_detail_snapshot` — ตารางใหม่ `LineReportSnapshot` (ดู **`LineReportSnapshot`** ท้ายหัวข้อนี้) · additive ล้วน
> **EXT 2026-10-05:** migration ที่สอง `20261005200000_line_report_template` (ADD COLUMN ×2 + CHECK ×2 บน `LineReportGroup` — additive ล้วน ไม่มี backfill) · ดูแถว `template`/`templateVersion` ด้านล่าง

```mermaid
erDiagram
    User ||--o{ LineReportGroup : "ownerId (Restrict)"
    User ||--o{ LineReportBindCode : "ownerId (Cascade)"
    LineReportGroup ||--o{ LineReportGroupShop : "Cascade"
    Shop ||--o{ LineReportGroupShop : "Cascade"
    LineReportGroup ||--o{ LineReportBindCode : "Cascade"
    LineReportGroup ||--o{ LineReportDelivery : "Restrict"
    LineReportGroup ||--o{ LineReportSnapshot : "Cascade (EXT-LINK)"
    LineReportDelivery |o--o{ LineReportSnapshot : "SetNull (EXT-LINK)"
    LineReportRateEvent { string lineGroupId "ไม่มี FK" }
```

**`LineReportGroup`** — กลุ่ม LINE 1 แถว = 1 เจ้าของ (`ownerId`) · 1 กลุ่ม LINE ผูกกับ ACTIVE ได้แถวเดียว

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `id` | String PK (uuid) | |
| `ownerId` | String FK→User | Restrict (ลบบัญชี = ย้ายแถวเป็น `REMOVED` ก่อน ไม่ใช่ลบแถว) |
| `lineGroupId` | String? | `null` ได้ตอน `PENDING` · คงค่าเก่าไว้ตอน `INACTIVE`/`PENDING` ที่ผูกใหม่ |
| `groupName` | String default `''` | ชื่อจาก `GET /group/{id}/summary` (ล้ม = `''`) |
| `status` | `LineReportGroupStatus` default `PENDING` | |
| `dailyEnabled` / `monthlyEnabled` | Boolean default false | |
| `dailyTimes` | Int[] default `[]` | slot นาที 30..1440 ก้าว 30 · ≤4 · service เรียง asc |
| `cutoffDay` | Int? | 1..31 · `null` = สิ้นเดือน |
| `showOrders` / `showSales` / `showCancelled` / `showTopProducts` | Boolean default **true** | |
| `showProfit` | Boolean default **false** | |
| `skipWhenNoOrders` / `attachCycleToDaily` | Boolean default false | |
| `profitEnabledAt` | DateTime? | ตั้งตอนเปิด `showProfit` (ต้อง `confirmProfit`) · ปิด = `NULL` (บังคับที่ service ไม่มี CHECK) |
| `template` | Json? | **[EXT]** เทมเพลตข้อความรายงานรูป `TemplateV1` (`src/lib/line-report/template.ts`) · `NULL` = แบบมาตรฐาน (สร้างจากคอลัมน์ `show*`) — กลุ่มเดิมทุกกลุ่มเป็น `NULL` ไม่มี backfill · CHECK ขนาด ≤16,384 octet |
| `templateVersion` | Int default `0` | **[EXT]** ตัวนับ optimistic lock (`+1` ทุก PUT/DELETE `…/template`) · PUT ต้องส่ง `expectedVersion` ตรงกัน ไม่งั้น `TEMPLATE_STALE` · CHECK `>= 0` |
| `finalNoticeSentAt` | DateTime? | มาร์กเกอร์ข้อความสุดท้ายตอนแพ็กเกจหยุด · ล้างเมื่อกลับ ACTIVE/ผูกใหม่ |
| `alertKind` / `alertAt` / `alertAckAt` | `LineReportAlertKind?` / DateTime? ×2 | แจ้งเจ้าของ (`raise`/`ack`/`resolve`) · "แพ็กเกจหยุด" **ไม่เก็บ** คำนวณสด |
| `boundAt` / `leftAt` / `removedAt` | DateTime? | |
| `createdAt` / `updatedAt` | DateTime | |

**Index:** `(ownerId, status)` · `(status)` · `(lineGroupId)`

**`LineReportGroupShop`** — ร้านที่รวมในกลุ่ม: `id` · `groupId` FK Cascade · `shopId` FK→Shop Cascade · `createdAt` · `@@unique(groupId, shopId)` · `@@index(shopId)` · 1–10 ร้านต่อกลุ่ม (บังคับที่ service/Valibot ไม่มี CHECK)

**`LineReportBindCode`** — โค้ดผูก: `id` · `ownerId` FK→User Cascade · `groupId` FK Cascade · **`codeHash`** (HMAC hex — ไม่เก็บค่าดิบ) · `expiresAt` (= สร้าง + 10 นาที) · `usedAt?` · `revokedAt?` · `createdAt` · index `(ownerId)` `(groupId)` `(expiresAt)`

**`LineReportRateEvent`** — ตัวนับกันเดา/ถามถี่ (insert-then-count): `id` · `lineGroupId` (ไม่มี FK) · `kind` `LineReportRateKind` · `createdAt` · index `(lineGroupId, kind, createdAt)` · cleanup ทิ้งที่ >1 วัน

**`LineReportDelivery`** — claim + log การส่ง: `id` · `groupId` FK **Restrict** · `kind` · `slotKey` (§8.12) · `status` default `CLAIMED` · `reason?` (§8.12) · `attempt` Int default 0 · `httpStatus?` · `memberCount?` · `pushMessageCount` Int default 0 · `retryKey?` (uuidv5 ของ `groupId|slotKey`) · `pendingPayload` Json? (`{raw:<JSON string>}` — ล้างเมื่อจบ/ที่ 24 ชม.) · `payloadSha256?` · `summary?` · `sentAt?` · `createdAt` · `updatedAt` · `@@unique(groupId, slotKey)` (= ตัวกันส่งซ้ำ) · index `(groupId, createdAt)` `(status, createdAt)` `(createdAt)`

**Unmanaged SQL (ใน migration — Prisma DSL ประกาศไม่ได้):**

| ชื่อ | ชนิด | กฎ |
|---|---|---|
| `LineReportGroup_lineGroupId_active_key` | partial UNIQUE | `(lineGroupId) WHERE status='ACTIVE' AND lineGroupId IS NOT NULL` — กลุ่ม LINE หนึ่งกลุ่ม ACTIVE ได้กับ 1 แถว (= 1 เจ้าของ) |
| `LineReportBindCode_codeHash_live_key` | partial UNIQUE | `(codeHash) WHERE usedAt IS NULL AND revokedAt IS NULL` — โค้ดสดไม่ซ้ำทั้งระบบ |
| `LineReportBindCode_ownerId_live_key` | partial UNIQUE | `(ownerId) WHERE usedAt IS NULL AND revokedAt IS NULL` — โค้ดสดต่อเจ้าของ 1 ใบ |
| `LineReportGroup_dailyTimes_valid_chk` | CHECK | `cardinality(dailyTimes) <= 4 AND dailyTimes <@ ARRAY[30,60,…,1440]` (48 ค่า) |
| `LineReportGroup_cutoffDay_valid_chk` | CHECK | `cutoffDay IS NULL OR BETWEEN 1 AND 31` |
| `LineReportGroup_metric_any_chk` | CHECK | `showOrders OR showSales OR showCancelled OR showTopProducts OR showProfit` |
| `LineReportGroup_active_has_group_chk` | CHECK | `status <> 'ACTIVE' OR lineGroupId IS NOT NULL` |
| `LineReportDelivery_counts_nonneg_chk` | CHECK | `attempt BETWEEN 0 AND 2 AND pushMessageCount >= 0` |
| `LineReportGroup_template_size_chk` **[EXT]** | CHECK | `template IS NULL OR octet_length(template::text) <= 16384` |
| `LineReportGroup_template_version_chk` **[EXT]** | CHECK | `templateVersion >= 0` |

**`LineReportSnapshot`** **[EXT 2026-10-14]** — สำเนาหน้า "สรุปรายละเอียด" สาธารณะ (1 ข้อความรายงาน = 1 แถว = 1 token) · migration `20261015090000_line_report_detail_snapshot` (ตารางใหม่ล้วน ไม่แตะตารางเดิม · ไม่เพิ่ม enum)

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `id` | String PK (uuid) | |
| `groupId` | String FK→`LineReportGroup` | **Cascade** (กลุ่ม REMOVED เป็น soft จึงไม่ cascade ในแอป — ล้างด้วย purge) |
| `deliveryId` | String? FK→`LineReportDelivery` | **SetNull** — ไว้สืบย้อน ไม่ใช่เส้นทางอ่านของหน้า |
| `kind` | `LineReportDeliveryKind` | `DAILY`/`MONTHLY`/`TEST`/`COMMAND` |
| `tokenHash` | String **UNIQUE** | sha256(token) hex — **ไม่เก็บ token ดิบ** · คีย์ค้นหาเดียวของหน้า |
| `windowStart` / `windowEnd` | String `YYYY-MM-DD` (ไทย) | |
| `computedAt` / `expiresAt` | DateTime | `expiresAt` = 00:00 ไทยของวันที่ 2 นับจากวันสร้าง (นานสุด 48 ชม.) |
| `payload` | Json? | `DetailSnapshotV1` (Valibot `strictObject`) — มีชื่อลูกค้า + เบอร์ปิดบางส่วน + ยอดรายใบ + ค่าใช้จ่ายพร้อมโน้ต (เฉพาะส่วนที่เทมเพลตเปิด) · **NULL = ล้างแล้ว (แถวโครงเปล่า)** |
| `purgedAt` | DateTime? | เวลาล้าง payload |
| `createdAt` | DateTime default now | |

**Index:** `tokenHash` UNIQUE · `(groupId, createdAt)` · `(expiresAt)` · `(deliveryId)` · **Unmanaged CHECK ×2 (เขียนมือใน migration):** `LineReportSnapshot_payload_size_chk` = `payload IS NULL OR octet_length(payload::text) <= 524288` · `LineReportSnapshot_expiry_chk` = `expiresAt > createdAt` · **Retention:** ล้าง `payload` (`NULL` + `purgedAt`) ทุก tick ของ sweep เมื่อ `expiresAt <= now` หรือกลุ่ม `REMOVED` · ลบแถวโครงเมื่อ `expiresAt < now − 30 วัน` (cleanup 03:00 ไทย)

ความคงที่ข้ามฟิลด์ที่ **บังคับที่ service ไม่ใช่ DB:** `(dailyEnabled ∨ monthlyEnabled) ⇒ dailyTimes.length ≥ 1` · `attachCycleToDaily` ล้างเป็น false เมื่อ `monthlyEnabled=false` · `profitEnabledAt` non-null ⇔ `showProfit` · กลุ่มต่อเจ้าของ ≤10 (`status<>'REMOVED'`) · ร้านต่อกลุ่ม ≤10 · **[EXT]** เมื่อ `template ≠ NULL` คอลัมน์ `show*`/`attachCycleToDaily`/`profitEnabledAt` = cache ที่ derive จากเทมเพลต (`deriveFlags`) เขียนใน transaction เดียวกับ `template` (ตัวตัดสินตอนส่งคือ `resolveReportConfig(group)` ไม่ใช่คอลัมน์) · `LineReportDelivery.summary` ต่อท้าย ` · ข้าม: …` เมื่อ composer ข้ามบล็อก/ตัดบรรทัด (ไม่เปลี่ยนสคีมา)

### 6.68 `AiSuggestRun` — คำแนะนำตอบแชทอัตโนมัติ (feature 00019-ext, Typhoon auto-suggest)

> เอกสารต้นทาง: `EXTENSIONS-2026-10-09-typhoon-auto-suggest.md` §9 + ภาคผนวก ก + `firedAt` (มติ C-2) · ตารางใหม่ 1 ตาราง additive (CREATE TABLE/INDEX ล้วน ไม่แตะตารางเดิม ไม่ backfill) · enum ทุกฟิลด์เป็น String (ค่าอยู่ §8.13)
> ทำ 3 หน้าที่ในตารางเดียว: (1) ผลล่าสุดของห้อง (2) ตัวนับจังหวะยิง (ข้าม instance บน serverless) (3) สถิติ outcome
> 🛑 **ไม่มี FK** (log อยู่อิสระจากวงจรเธรด · ลบเธรดแล้วแถวค้างโดยตั้งใจ) · **ไม่มีคอลัมน์ transcript/payload/ตารางป้าย PII** (BR-AIT-09) · `suggestion` เก็บเพื่อแสดงผลเท่านั้น · retention ยังไม่ทำ (งานแยก ต้องขออนุมัติก่อนลบ)

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `id` | String PK (uuid) | |
| `shopId` | String | ไม่มี FK |
| `conversationId` | String | ไม่มี FK |
| `anchorMessageId` | String | ข้อความ BUYER ที่คำแนะนำนี้ตอบ |
| `attempt` | Int default 1 | 1 = อัตโนมัติ · 2+ = กด ↻ (= attempt สูงสุดของ anchor + 1) |
| `trigger` | String | `AUTO_NEW_MESSAGE` \| `AUTO_OPEN` \| `MANUAL` |
| `status` | String | `THINKING` \| `READY` \| `NONE` |
| `outcome` | String? | 10 ค่า (§8.13) · `null` ขณะ `THINKING` |
| `suggestion` | String? | หลัง `restorePii` + ตัด 3 ประโยค/400 ตัวอักษร |
| `provider` | String | `typhoon` \| `gemini` (ค่า `none` ไม่ถูกเขียนลงแถว) |
| `model` | String? | |
| `latencyMs` / `inputTokens` / `outputTokens` | Int? | |
| `feedback` | String? | `UP` \| `DOWN` · `null` = ยังไม่กด |
| `feedbackReason` | String? | `WRONG_INFO` \| `OFF_TOPIC` \| `BAD_TONE` \| `LENGTH` |
| `feedbackNote` | String? | ≤120 ตัวอักษร · ผ่าน `redactPii` ก่อนบันทึก (BR-AIT-11) |
| `feedbackAt` | DateTime? | |
| `firedAt` | DateTime? | **[มติ C-2]** เวลาที่ "ยิงจริง" ไป provider — ตัวนับ pacing ใช้คอลัมน์นี้ ไม่ใช่ `createdAt` (แถวที่ข้าม/รอคิว/ทิ้งก็มี `createdAt`) · reserve-then-verify: เขียน `now` ก่อน นับอันดับตัวเอง เกินเพดาน → ล้างเป็น `null` แล้วรอ |
| `createdAt` | DateTime default now | ใช้เป็น lease ของ `THINKING` (อายุ >30 วินาที ยึดต่อได้) |
| `finishedAt` | DateTime? | |

**Constraint / Index:** `@@unique([conversationId, anchorMessageId, attempt])` (claim แบบ idempotent — ใช้ `createMany({skipDuplicates:true})` เพื่อไม่ให้เกิด ERROR ใน log Postgres) · `@@index([createdAt])` · `@@index([shopId, createdAt])` · `@@index([conversationId, createdAt])` · `@@index([firedAt])` · `@@index([shopId, firedAt])`

**ส่วนขยาย 00019-ext-mem:** ไม่เปลี่ยนโครง — แถวอัปเดตความจำใช้ `trigger='MEMORY_UPDATE'`, `anchorMessageId='mem:<id ข้อความล่าสุดที่รวมในฐาน>'`, `suggestion=null` และ `outcome` ชุด `MEMORY_UPDATE_OUTCOMES` (§8.13) · นับในตัวนับ pacing เดียวกัน (`provider='typhoon'`, `firedAt`) แต่สิทธิ์ต่ำกว่าคำแนะนำ · `getLatestAutoSuggest` กรองด้วย `anchorMessageId` ข้อความล่าสุดจึงไม่ปนกับแถวนี้

### 6.69 `ChatMemory` — ความจำของแชท (feature 00019-ext-mem)

> เอกสารต้นทาง: `EXTENSIONS-2026-10-09-chat-memory.md` §9 · ตารางใหม่ additive ไม่แตะตารางเดิม ไม่ backfill (เพิ่มแค่ relation back-reference ฝั่ง `Conversation`) · สถานะ: **สเปก** — ตรวจ `prisma/schema.prisma` ก่อนอ้างอิง
> 1 แถวต่อห้อง · ข้อความย่อหน้าเดียว ≤ 800 ตัวอักษร ที่ผ่านกฎไม่มี PII (BR-MEM-03) — เป็นข้อยกเว้นของ BR-AIT-09 "ไม่เก็บ transcript" (เป็นสรุป ไม่ใช่ transcript) · 🛑 **ห้ามเก็บที่ `Customer`** (ตารางข้ามร้าน) — ใช้ร่วมในกลุ่มลูกค้าเดียวกันด้วยการอ่านหา "แถวจริง" (`updatedAt` ใหม่สุดในห้องของ cluster ผ่าน `expandClusters` ของ `follow-up-scope.ts` เท่านั้น · ไม่ข้ามร้าน)

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `id` | String PK (uuid) | |
| `shopId` | String | ทุก query มีใน WHERE |
| `conversationId` | String **@unique** | FK → `Conversation` `onDelete: Cascade` |
| `text` | Text default `''` | ≤ `CHAT_MEMORY_MAX` (800) บังคับที่ Valibot + service |
| `source` | String default `'AI'` | `AI` \| `ADMIN` (ผู้เขียนล่าสุด · §8.13) |
| `version` | Int default 1 | compare-and-set (`updateMany where {id, shopId, version}`) — แอดมินชนะ AI เสมอ |
| `basedOnMessageId` | String? | ข้อความล่าสุดที่รวมในความจำแล้ว (ฐานรอบถัดไป) |
| `previousText` | Text? | ข้อความก่อนหน้า 1 เวอร์ชัน (กู้คืน) |
| `updatedByUserId` | String? | ผู้แก้ล่าสุดเมื่อ `source='ADMIN'` |
| `aiUpdatedAt` | DateTime? | ฐาน cooldown 120 วินาที |
| `createdAt` / `updatedAt` | DateTime | `updatedAt` ใช้เลือก "แถวจริง" |

**Index:** `@@index([shopId, updatedAt])`

### 6.70 `ChatInterestedProduct` — สินค้าที่สนใจที่แอดมินแปะกับห้อง (feature 00019-ext-mem)

> แปะได้ ≤ `INTERESTED_PRODUCT_MAX` (10) ต่อห้อง · **ไม่เก็บราคา/สต็อก** (ดึงสดตอนใช้) · ตัวเลือกเป็นป้ายจาก `Product.attributes` ไม่ใช่ variant (ระบบไม่มี variant/สต็อกต่อตัวเลือก) · สถานะ: **สเปก**

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `id` | String PK (uuid) | |
| `shopId` | String | |
| `conversationId` | String | FK → `Conversation` `onDelete: Cascade` |
| `productId` | String? | FK → `Product` `onDelete: SetNull` (สินค้าถูกลบ → แสดง snapshot + สถานะ `DELETED`) |
| `productName` | String | snapshot ตอนแปะ |
| `optionLabel` | String default `''` | เช่น `"สีครีม · L"` · `''` = ไม่มีตัวเลือก |
| `createdByUserId` | String | |
| `createdAt` | DateTime default now | |

**Constraint / Index:** `@@unique([conversationId, productId, optionLabel])` (กันแปะซ้ำ · `productId` null หลังสินค้าถูกลบ → NULL ไม่ชนกัน ยอมรับ) · `@@index([shopId, conversationId])`

### 6.71 บทบาทสมาชิกร้าน — `ShopMember.roles` + คอลัมน์ใน invite (feature 00071)

> สถานะ: **P1 implement แล้ว (ไม่มี migration) · P2 implement แล้ว (migration `20261010120000_shop_member_roles` · additive ไม่มี DROP) · P3 implement แล้ว (ไม่มี migration — ตัดต้นทุนด้วย Prisma global `omit` ดูด้านล่าง)** · รายละเอียด: `docs/20 - Features/00071 - Shop Member Roles & Permissions/DATABASE.md`

| ตาราง.คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `ShopMember.role` (เดิม) | String `'OWNER'\|'ADMIN'` | ความหมายคงเดิม = เจ้าของ vs พนักงาน — ไม่เปลี่ยนค่า |
| `ShopMember.roles` (**P2 ✅**) | String[] NOT NULL default `[]` | หน้าที่ของพนักงาน 1-4 ค่าจาก `MANAGER`/`CHAT`/`BILLING`/`TECHNICIAN` · เจ้าของ = ว่าง · ถือ 3 บทบาทนับ 1 คนในโควตา `staffCountWhere()` · CHECK `ShopMember_roles_check` |
| `ShopInvite.roles` (**P2 ✅**) | String[] NOT NULL default `["MANAGER"]` | เชิญเป็นเจ้าของไม่ได้ · CHECK `ShopInvite_roles_check` (1..4 ค่าในชุด) |
| `ShopInviteLink.roles` (**P2 ✅**) | String[] NOT NULL default `["MANAGER"]` | เช่นเดียวกัน · CHECK `ShopInviteLink_roles_check` |
| `Shop.staffCanViewFinance` | Boolean | **deprecated โดย 00071 P1 (implement แล้ว)** — ยังอยู่ใน schema แต่ไม่มีโค้ดอ่านเพื่อตัดสินสิทธิ์ (ตั้งเป็น `true` ก็ไม่มีผล) · ห้าม drop โดยไม่ขออนุมัติ user |

**Prisma global `omit` (P3 · `src/lib/prisma.ts`):** `OrderItem.cost` และ `Product.cost` ไม่ติดมากับ query ปกติโดยค่าตั้งต้น (ไม่ใช่การเปลี่ยน schema) · query ของเจ้าของ/F1 ที่ต้องใช้ต้นทุน **opt-in เอง** ด้วย `select: { cost: true }` · `omit: { cost: false }` · `include: { items: { omit: { cost: false } } }` · ไม่ครอบ `$queryRaw` และ aggregate (`_sum` ที่อ้าง cost) — ด่านกันลืม opt-in ของหน้าคำนวณต้นทุน: `src/lib/__tests__/cost-optin-guard.test.ts` · ตรวจคีย์จริงในผลลัพธ์: `tests/integration/role-contract.test.ts`

Migration `20261010120000_shop_member_roles`: เพิ่มคอลัมน์ → backfill `ShopMember.role='ADMIN'` → `roles=['MANAGER']` (คำเชิญ/ลิงก์ค้างได้ `['MANAGER']` จาก default) → `SET NOT NULL` → CHECK 3 ตัว (`NOT VALID` + `VALIDATE`) — CHECK เป็น **unmanaged SQL** (Prisma ประกาศไม่ได้) ห้าม `db pull`/`migrate dev` · invariant: `role='OWNER' ⇒ roles=[]` · `role='ADMIN' ⇒` 1..4 ค่าในชุด · เขียน `role='OWNER'` ต้องส่ง `roles: []` คู่กัน

### 6.72 สัญญาณลูกค้าในแชท + ส่งอัตโนมัติถึงลูกค้า (feature 00078)

> สถานะ: **ออกแบบแล้ว อนุมัติ 2026-10-17 · ยังไม่ implement ยังไม่มี migration บนดิสก์** — เขียนจากเอกสาร ไม่ใช่จากโค้ด; ตรวจกับ `prisma/schema.prisma` อีกครั้งเมื่อ dev เสร็จ · เอกสารต้นทาง (SSOT ของรายละเอียด/SQL/เหตุผล): `docs/20 - Features/00078 - Chat Customer Signals & Auto Notify/DATABASE.md` (+ มติ Controller ท้ายไฟล์) · `SDS.md` §8.4 · Scope `docs/scope/2026-10-17-00078-chat-signals-auto-notify-scope-baseline.md` (Change Log)
> ทุก migration **additive · ไม่มี backfill · ไม่มี DROP** · CHECK ทุกตัวเป็น **unmanaged SQL** → ห้าม `prisma db pull` / `migrate dev` กับฐานแชร์ (HR13/14) · ไม่มี RLS (สิทธิ์ตัดสินที่ `src/services/`) · migration ไฟล์ละส่วน ชื่อเสนอ `20261017100000` … `20261017100500` (เช็คชนข้าม branch แล้ว: ล่าสุด = `20261016230000`)

| M | ไฟล์ (ชื่อเสนอ) | สิ่งที่ทำ |
|---|---|---|
| M1 | `…100000_chat_meta_owner_facts` | `Conversation` +6 คอลัมน์ · `ChatMessage` +3 คอลัมน์ (nullable ไม่มี default) · หัวไฟล์ `SET LOCAL lock_timeout = '5s'` (ล้ม = deploy ไม่ขึ้น แจ้งตาม HR15 ดีกว่าบล็อก webhook แชท) |
| M2 | `…100100_auto_notify_settings` | ตารางใหม่ `AutoNotifyConfig` / `AutoNotifySwitch` / `AutoNotifyTemplate` |
| M3 | `…100200_auto_notify_ledger` | ตารางใหม่ `AutoNotifyLedger` |
| M4 | `…100300_order_event_service_started` | ขยาย `OrderEvent_type_check` **+3 ชนิด** (`SERVICE_STARTED`, `AUTO_NOTICE_SENT`, `AUTO_NOTICE_FAILED`) — อ่านนิยามเดิมจาก `pg_get_constraintdef` แล้วต่อท้าย (ห้าม hardcode ทับ) · กิ่ง fallback ต้องมีรายชื่อครบ = ค่าใน `ORDER_EVENT_TYPES` ณ วันเขียน (27) + 3 = 30 · idempotent ด้วย `position('SERVICE_STARTED' IN def)` · forward-only |
| M5 | `…100400_order_service_started_at` | `Order.serviceStartedAt` |
| M6 | `…100500_shipment_tracking_outbound_cost` | `ShipmentTracking.outboundShippingCost` + CHECK |

**M1 — ข้อเท็จจริงผู้ถือห้อง Meta (ไม่เก็บ verdict)** — เก็บ *ข้อเท็จจริงล่าสุดที่ Meta บอก* ให้ฟังก์ชันบริสุทธิ์ใน `src/lib/` (ไม่ import prisma) ตัดสิน "Meta AI ถือห้อง" จากข้อเท็จจริง + `now()` + `FB_CHAT_APP_ID` · 🛑 **ไม่เก็บ "kind" (AI/คน/แอปอื่น) และไม่เก็บธง `aiHolds`** (verdict ค้างทันทีที่ rule/env เปลี่ยน — `stored-flag-vs-owner-truth`) · ไม่เพิ่ม index · ไม่ backfill (หลักฐานมี TTL 24 ชม.; NULL = ไม่รู้ = ไม่ขึ้นป้าย) · `viaStandby` เดิมไม่แตะ (00077 ใช้อยู่)

| ตาราง.คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `Conversation.metaOwnerAppId` | `text?` | `new_owner_app_id` ของ `pass`/`take` ล่าสุด · NULL + `metaOwnerObservedAt` มีค่า = ห้องว่าง · `take_thread_control` ไม่มี new owner → NULL (D-17) |
| `Conversation.metaOwnerObservedAt` | `timestamptz(3)?` | เวลา `timestamp` **ของ Meta** (ไม่ใช่ `now()`) — กัน event เก่าเขียนทับ |
| `Conversation.metaForeignEchoAt` | `timestamptz(3)?` | เวลา echo ฝั่งร้านล่าสุดที่ **ไม่ใช่ของเรา** |
| `Conversation.metaForeignEchoAppId` | `text?` | `app_id` ของ echo นั้น |
| `Conversation.metaForeignEchoAi` | `boolean?` | `ai_generated` ตามที่ Meta ส่ง · NULL = ไม่มี field (spike Q-23: Meta ไม่ส่ง handover ตอน AI ตอบ → ใช้ echo `ai_generated` ล่าสุด) |
| `Conversation.metaForeignEchoAdminText` | `boolean?` | echo นั้น **มี** `admin_text` หรือไม่ (เก็บแค่มี/ไม่มี) |
| `ChatMessage.echoAppId` / `echoAiGenerated` / `echoHasAdminText` | `text?` / `boolean?` / `boolean?` | หลักฐานระดับ echo · เขียนผ่าน Prisma `create`/`update` เท่านั้น (ด่าน `chat-message-no-raw-write.test.ts`) · `Conversation.metaForeignEcho*` เขียนแบบมีเงื่อนไขเวลา `updateMany where metaForeignEchoAt IS NULL OR < t` |

**M2 — ตั้งค่า (แยกจาก `AutoReplyConfig` และไม่ใส่ `Shop`)** · ไม่มีโหมดทดสอบ/ห้องทดสอบ/สถานะ 3 ค่า (OOS-2)

| ตาราง | คอลัมน์/คีย์หลัก | กติกา |
|---|---|---|
| `AutoNotifyConfig` (1 ร้าน 1 แถว) | `shopId` UNIQUE (CASCADE) · `dailyCapPerRoom` int default 5 · `updatedByUserId` (SetNull) | CHECK `AutoNotifyConfig_dailyCap_range` `BETWEEN 1 AND 20` · **ไม่มีแถว = 5** (อ่านด้วย `?? 5` จุดเดียวใน `src/lib`) · **feature 00080 (ออกแบบแล้ว):** +`trackingNoticeTiming` `text NOT NULL default 'ON_SAVE'` + CHECK ∈ {`ON_SAVE`,`ON_DISPATCH`} · ไม่มีแถว = `ON_SAVE` · มีผลกับส่งเองเท่านั้น (§8.16) |
| `AutoNotifySwitch` | UNIQUE `(shopId, kind)` · `kind` · `enabled` default false · `enabledAt` timestamptz(3)? · `updatedByUserId` (SetNull) | CHECK `AutoNotifySwitch_kind_check` (5 ค่า §8.15) · CHECK `AutoNotifySwitch_enabled_has_enabledAt` (`NOT enabled OR enabledAt IS NOT NULL`) · **ไม่มีแถว = ปิด** (ค่าตั้งต้นทุกร้านรวมร้านเดิม) · `enabledAt` ตั้งใหม่เฉพาะตอน ปิด→เปิด และคงไว้ตอนปิด (ไว้ตอบ "เคยเปิดไหม" ให้ Swal ครั้งแรก) · upsert ใน SQL เดียว (`ON CONFLICT … CASE WHEN enabled …`) · **ตัวส่งต้องอ่านสวิตช์ซ้ำตอนส่งจริง** |
| `AutoNotifyTemplate` | UNIQUE `(shopId, kind)` · `kind` · `body` text · `updatedByUserId` (SetNull) · `updatedAt` = ตัวกันแก้ชน | CHECK `AutoNotifyTemplate_kind_check` · CHECK `AutoNotifyTemplate_body_len` `char_length(body) BETWEEN 1 AND 500 AND btrim(body, E' \t\r\n') <> ''` · **แถวมี = ร้านแก้แล้ว / ไม่มีแถว = ค่าตั้งต้น** · "คืนค่าตั้งต้น" = DELETE แถว · กันแก้ชน `UPDATE … WHERE updatedAt = expected` · DB ไม่รู้จักชุดตัวแปร (บังคับที่ Valibot) · ไม่เก็บประวัติแก้ |

**M3 — `AutoNotifyLedger` (กันส่งซ้ำ + ผลการแจ้ง + เพดานต่อวัน + จุดรับช่วงของ sweeper)**

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `shopId` / `orderId` | FK → `Shop` / `Order` (CASCADE) | `shopId` เขียนจาก `Order.shopId` เสมอ (ไม่รับจาก client) |
| `conversationId` | FK → `Conversation` (SetNull)? | ใช้นับเพดานต่อห้อง |
| `kind` | `text` | CHECK `AutoNotifyLedger_kind_check` (ชุดเดียวกับ §8.15) |
| `valueKey` | `text` NOT NULL | `'-'` สำหรับ kind ครั้งเดียวต่อใบ · เลขพัสดุ **normalize แล้ว** (trim + UPPER) สำหรับ `TRACKING` · CHECK `AutoNotifyLedger_valueKey_len` 1..120 |
| `status` | `text` default `'INTENT'` | CHECK `_status_check`: `INTENT` / `SENT` / `FAILED` / `SKIPPED` |
| `reason` | `text?` | CHECK `_reason_check`: `DAILY_CAP` `EMPTY_MESSAGE` `WINDOW_CLOSED` `QUOTA_EXCEEDED` `REJECTED_BY_PLATFORM` `NOT_ELIGIBLE_ANYMORE` `UNCERTAIN_SEND` `RESEND_LIMIT` (8 ค่า — ดู §8.15) |
| `chatMessageId` | FK → `ChatMessage` (SetNull)? | ข้อความที่ส่งจริง |
| `claimedAt` | `timestamptz(3)?` | NULL = ยังไม่เคยเริ่มยิง · มีค่า + ยัง `INTENT` + ไม่มี `chatMessageId` + เกินเวลา ⇒ **ห้ามยิงซ้ำอัตโนมัติ** (Meta ไม่มี idempotency key) ปิดเป็น `FAILED/UNCERTAIN_SEND` · claim ด้วย `UPDATE … WHERE status='INTENT' AND claimedAt IS NULL` (count=1 เท่านั้นที่ได้ส่ง) |
| `createdAt` / `settledAt` | `timestamptz(3)` / `timestamptz(3)?` | CHECK `_settled_shape`: `(status='INTENT') = (settledAt IS NULL)` |

- **UNIQUE `AutoNotifyLedger_key` `(shopId, orderId, kind, valueKey)`** = ด่านกันซ้ำ · `valueKey` NOT NULL โดยตั้งใจ (NULL ≠ NULL ใน UNIQUE ของ Postgres จะรั่ว)
- CHECK `_status_reason_shape`: `(status IN ('INTENT','SENT') AND reason IS NULL) OR (status IN ('FAILED','SKIPPED') AND reason IS NOT NULL)` — ล้มต้องมีเหตุผล
- Index: `(orderId)` · `(conversationId, createdAt)` (นับเพดาน — ห้ามห่อ `createdAt` ด้วยฟังก์ชัน) · `(status, createdAt)` (sweeper) · `(chatMessageId)` (SetNull)
- จองกุญแจด้วย `INSERT … ON CONFLICT DO NOTHING RETURNING id` (ไม่ `create` แล้ว catch P2002 — ก่อ ERROR log) ใน tx เดียวกับเหตุการณ์ต้นทาง + **`pg_advisory_xact_lock(hashtextextended('auto-notify:'||conversationId,0))` ต่อห้อง** ตอนนับเพดาน/จอง (มติ Controller ข้อ 4 · SDS TD-002 — ถูกต้องที่ขอบ ไม่ปล่อยเกิน) · ขอบวัน = ปฏิทินไทย Asia/Bangkok
- `SENT` = ปลายทางรับแล้ว ≠ สถานะส่งถึงลูกค้า — จอแสดงผลต้อง join อ่าน `ChatMessage.deliveryStatus` สด ห้ามสะท้อนค่าใน ledger · ledger เป็น SSOT ของผลส่ง ส่วน `OrderEvent` `AUTO_NOTICE_*` เป็นภาพสำหรับไทม์ไลน์ · 🛑 **ห้ามตัดแถวเก่าทิ้ง** (เป็นด่านกันซ้ำ; อยู่ตาม `Order` ด้วย cascade) · ไม่เก็บเนื้อข้อความ/เบอร์/ชื่อลูกค้า

**M4–M6** — `OrderEvent` +3 ชนิด (ดู §8.1b) · `Order.serviceStartedAt` (ดู §6.2 Order) · `ShipmentTracking.outboundShippingCost` (ดู §6.2 ShipmentTracking · ผู้แก้บันทึกใน `OrderEvent` ชนิดเดิม `ORDER_EDITED` meta `{field:'outboundShippingCost'}` **ไม่ใส่ตัวเลขดิบ**) · สูตรเลือกต้นทุน: ใบ iShip active → `carrierPrice ?? estimatedPrice` + `codFee` · ไม่มีราคา → `outboundShippingCost` · ไม่มีทั้งหมด → ยังไม่ระบุ (`pending=false` เมื่อค่ามาจากที่ร้านกรอก — D-11) · ไม่ backfill เป็น 0 เด็ดขาด

**ไม่มี migration:** `ChatMessage.autoReplyKind` (`String?` ไม่มี CHECK — ยืนยันจาก migration `20260729000000_auto_reply`) รับค่าใหม่ `AUTO_NOTICE` ได้เลย (ดู §8.15) · ความเสี่ยงอยู่ที่ผู้บริโภคที่เขียน `<> 'AUTO'` / `NOT IN (…)` / `not: null` ต้องไล่ทุกจุด (SDS §0 F-5/F-6)

**Rollback:** ย้อนโค้ดก่อนแล้วปล่อย schema ไว้ (additive + inert) · M1/M2/M3/M5/M6 ย้อน = DROP ที่เสียข้อมูล (ต้อง Controller สั่งชัด) · M3 ต้องปิดสวิตช์ทุกร้านก่อน · M4 forward-only · HR15: push `main` = `migrate deploy` บน prod, local ต้อง apply เอง (ปักหมุด URL localhost), migrate ล้ม = deploy ไม่ขึ้น

### 6.73 ติด tag อัตโนมัติจากคำที่ร้านพิมพ์ — `ShopTag` + `ShopTagEvent` (feature 00083)

> สถานะ: ออกแบบแล้ว อนุมัติ 2026-10-21 · migration `20261021100000_00083_shop_tags` เขียนแล้ว ยังไม่ apply · ต้นทาง: `docs/20 - Features/00083 - Auto Tag By Keyword/DATABASE.md` · additive ล้วน ไม่ backfill ไม่ DROP · CHECK เป็น unmanaged SQL → ห้าม `db pull`/`migrate dev` กับฐานแชร์ (HR13/14) · **ไม่เปลี่ยนรูปแบบเก็บ tag ของห้อง** (`ExternalContact.tags TEXT[]` ยังเป็นชื่อ ไม่มี FK)

| ตาราง | คอลัมน์/คีย์หลัก | กติกา |
|---|---|---|
| `ShopTag` | `id` · `shopId` (FK Shop, CASCADE) · `name` · `nameKey` · `keywords text[]` · `removeOnOrderCreate bool default false` · `createdByUserId?` · `createdAt`/`updatedAt` timestamptz(3) | UNIQUE `(shopId, nameKey)` · CHECK `ShopTag_name_len` (`char_length(name)` 1..30) · CHECK `ShopTag_keywords_max50` (เดิม max10 · ขยาย 2026-10-22) · `nameKey = name.normalize('NFC').toLowerCase().trim()` (คำนวณใน service) · เพดาน 50 tag/ร้าน, 20 tag ที่มีคำ, คำละ 2-50 ตรวจใน service ใต้ lock `Shop FOR NO KEY UPDATE` (ห้าม FOR UPDATE — ชน FK check) |
| `ShopTagEvent` (append-only) | `id` · `shopId` (FK, CASCADE) · `externalContactId` · `conversationId?` · `tagName` · `action` · `source` · `chatMessageId?` · `orderId?` · `matchedKeyword?` · `createdAt` | CHECK `action IN ('ADD','REMOVE')` · `source IN ('KEYWORD','ORDER_CREATED')` · id ที่ไม่ใช่ shopId เป็น String เปล่าโดยตั้งใจ (ประวัติอยู่รอดเมื่อห้อง/ข้อความ/ออเดอร์ถูกลบ) · เขียนเมื่อ tag เปลี่ยนจริงเท่านั้น · ไม่เก็บเนื้อข้อความ · ไม่มีหน้าดู/retention (OOS-7) · index `(shopId,createdAt)` `(externalContactId,createdAt)` `(chatMessageId)` `(orderId)` |

**กติกาเขียน `ExternalContact.tags`:** ติด = `updateMany … tags:{push}` + `NOT has` (อะตอมมิก) · ถอด/เปลี่ยนชื่อ/ลบ = `$executeRaw` (`array_remove` / unnest-dedupe) ผูกร้านผ่าน `ShopChannel.shopId` · **"tag เดียวกัน" = `tagNameKey` ที่เดียว** (variant `VIP`/`vip` ถือเป็นตัวเดียว) · Rollback: `DROP TABLE "ShopTagEvent"; DROP TABLE "ShopTag";` (Controller สั่งเท่านั้น; tag ในห้องไม่เสีย)

### 6.74 Flash Express ตรง — คอลัมน์ที่เพิ่มบนตารางของ 00022 (feature 00084)

> สถานะ: อยู่ใน `prisma/schema.prisma` แล้ว · migration `20261023120000_00084_flash_express` เขียนแล้ว (HR15: push `main` = `migrate deploy` บน prod, local ต้อง apply เอง, migrate ล้ม = deploy ไม่ขึ้น) · ต้นทาง `docs/20 - Features/00084 - Flash Express Direct Integration/DATABASE.md` · additive ล้วน ไม่มีตารางใหม่ ไม่ backfill · partial unique 3 ตัว (`ShopShippingAccount_flash_merchant_key`, `OrderShipment_returnedPno_key`, `OrderShipment_active_order_key` ของเดิม) เป็น unmanaged SQL → **ห้าม `prisma db pull` / `migrate dev` กับฐานแชร์ (HR13/14)** · คอลัมน์เดิมของ `ShopShippingAccount`/`OrderShipment`/`ShipmentPickup` อยู่ใน `docs/20 - Features/00022 - iShip Shipping Integration/DATABASE.md`

| ตาราง.คอลัมน์ | ชนิด | กติกา |
|---|---|---|
| `ShopShippingAccount` unique | `@@unique([shopId, provider])` แทน `shopId @unique` | 1 ร้านมี `ISHIP` 1 + `FLASH` 1 · **ทุก query ต้องระบุ provider** (`shopId_provider`) — tsc ไม่จับ `updateMany`/`findMany` ที่ไม่ใส่ provider จึงมีเทส blocker `iship-provider-scoping.test.ts` · relation `Shop.shippingAccount` → `Shop.shippingAccounts[]` |
| `ShopShippingAccount.merchantId` | `String?` | mchId ของ Flash (เห็นเต็มเฉพาะ OWNER) · partial UNIQUE `ShopShippingAccount_flash_merchant_key` WHERE `provider='FLASH' AND status<>'DISCONNECTED' AND merchantId IS NOT NULL` |
| `ShopShippingAccount.labelSize` | `String?` | `BIG`(100×180, ค่าเริ่มต้นเมื่อ null) \| `SMALL`(100×75) · CHECK `ShopShippingAccount_labelSize_check` |
| `ShopShippingAccount.webhookSecretHash` | `String? @unique` | sha256 (hex) ของ secret ใน path webhook ต่อร้าน (เก็บแต่ hash) |
| `ShopShippingAccount.webhookRegisteredAt` / `webhookStatus` | `DateTime?` / `String?` | `NOT_SET` · `REGISTERED` · `FAILED` · `EXTERNAL` |
| `ShopShippingAccount.auditLog` | `Json?` | `[{at,userId,action,kinds?,result?}]` เก็บล่าสุด 50 รายการ (เชื่อม/เปลี่ยน key/ถอน/ตั้ง-ทับ-ปิด webhook) · ไม่มีความลับ (BR-FLASH-79) |
| `ShopShippingAccount.accessTokenEnc` (แถว FLASH) | `String` | AES-256-GCM (`token-crypto`) ของ envelope JSON `{"v":1,"k":<secret key>,"w":<webhook secret>}` (`src/lib/flash/credential.ts`) · `tokenLast4` = 4 ตัวท้ายของ key · DISCONNECTED = `''` |
| `OrderShipment.returnedPno` | `String?` | เลขใหม่ที่ Flash ออกตอนตีกลับ (state 7) · INDEX `OrderShipment_returnedPno_idx` + partial UNIQUE `OrderShipment_returnedPno_key` WHERE NOT NULL |
| `OrderShipment.status` | String | **เพิ่มค่า `NEEDS_REVIEW`** (1003 โดยไม่มี pno) — ไม่มี CHECK/ไม่ต้อง migration · ยังจองช่อง `OrderShipment_active_order_key` · ไม่ใช่ `CREATED` จึงไม่เข้ากองงาน/กำไร |
| `OrderShipment` (ใบ FLASH) | — | `provider='FLASH'` · `trackingNo`=pno · `idempotencyKey`=outTradeNo (`F<uuid ไม่มีขีด>A<n>`) · `courierCode='FLASH'` · `courierName='Flash Express'` · `optionsSnapshot.flash` = `{sortCode, sortingLineCode, dstStoreName}` + `pricingTable` (เขียนเมื่อประเมินราคา) |
| `ShipmentEvent` (ใบ FLASH) | — | `source='WEBHOOK_RAW'`, `status='raw:<kind>'` เก็บ payload ดิบ (ไม่ใช่ไทม์ไลน์ — ฝั่งอ่านของ Flash กรองออก) |
| `ShipmentEvidence` (ใบ FLASH) | — | `reason='flash_pod'` · `parcel` = `{kind:'FLASH_POD', signer, signerTypeText, podUrl, photos[], lat, lng, stateDate}` · `error` ไม่ว่าง = ล้ม รอ poll ลองใหม่ |
| `ShipmentPickup.currentTicketPickupId` | `String?` | รหัสคำขอปัจจุบันของ Flash (เปลี่ยนได้เมื่อโอนงาน) · `ticketPickupId` เดิม = รหัสแรก |

### 6.75 ขนาดกล่องพัสดุเป็นทศนิยม (แก้บั๊ก 2026-10-23)

> migration `20261023150000_shipping_dims_decimal` (HR15: push `main` = `migrate deploy` บน prod · local ต้อง apply เอง · migrate ล้ม = deploy ไม่ขึ้น) · ขยายชนิดอย่างเดียว ค่าเดิมทุกแถวแปลงตรงตัว

| คอลัมน์ | ชนิด | กติกา |
|---|---|---|
| `ShopShippingAccount.defaultWidth` / `defaultLength` / `defaultHeight` | `Decimal(6,2)?` (เดิม `Int?`) | ซม. 1–300 ทศนิยม ≤2 ตำแหน่ง — กล่องที่ร้านสร้างบน iShip มีทศนิยมได้ (เช่น 20.8×42.2×15) เดิมด่าน `v.integer()` ของเราเองตีกลับ `INVALID_INPUT Invalid integer` |
| `OrderShipment.width` / `length` / `height` | `Decimal(6,2)?` (เดิม `Int?`) | เหมือนข้างบน · อ่านแล้วต้องแปลงเป็น number ก่อนส่งต่อ (`dec()` ใน `iship.service.ts` — ท่าเดียวกับ `weight`) |

**Validation:** `parcelDimCm` ใน `src/lib/validations.ts` ใช้ร่วมทุก schema ขนาด (iShip settings/create/price + Flash settings/create/price) · **payload:** iShip ส่งทศนิยมตามจริง (เอกสาร iShip ระบุชนิด `number`) · Flash ปัดขึ้นเป็นจำนวนเต็มใน `src/lib/flash/mapping.ts` (Flash รับ ซม. จำนวนเต็ม — ปัดลงจะได้ราคาต่ำกว่าจริง) · เทส `src/lib/__tests__/parcel-dim-decimal.test.ts`

**Rollback:** ย้อนได้เฉพาะเมื่อยังไม่มีแถว `provider='FLASH'` (ดูบล็อกท้าย migration.sql — DELETE/DROP COLUMN เป็น destructive ต้อง Controller สั่ง)

### 6.76 ร้านปิดพัสดุที่มีปัญหา — คอลัมน์บน `OrderShipment` (feature 00085)

> สถานะ: อยู่ใน `prisma/schema.prisma` แล้ว · migration 2 ตัว (HR15: push `main` = `migrate deploy` บน prod · local ต้อง apply เอง · migrate ล้ม = deploy ไม่ขึ้น) · additive ล้วน · **ไม่มี backfill** (ใบเก่า = null = ไม่ปิด) · ไม่มีตารางใหม่/relation ใหม่ · ต้นทาง `docs/20 - Features/00085 - Seller Closes Problem Parcel/DATABASE.md` · CHECK เป็น unmanaged SQL → **ห้าม `prisma db pull` / `migrate dev` กับฐานแชร์ (HR13/14)**

| คอลัมน์ (ทุกตัว nullable) | ชนิด | กติกา |
|---|---|---|
| `problemClosedAt` | `DateTime?` | เวลาปิด = **ตัวบอกว่าปิดแล้ว** · ผู้เรียกทุกจุดอ่านผ่าน `parcel-close.ts` |
| `problemClosedByUserId` | `String?` | ผู้ปิด · **ไม่ทำ FK** (ตามแบบ `doneByUserId`) · ไม่ออกหน้า guest |
| `problemCloseReason` | `String? @db.VarChar(16)` | `FIRE`\|`LOST`\|`DAMAGED`\|`OTHER` |
| `problemCloseNote` | `String? @db.VarChar(200)` | เฉพาะ `OTHER` (5-200) · ไม่ออกหน้า guest |
| `problemCloseOutcome` | `String? @db.VarChar(24)` | `DELIVERY_FAILED`\|`LOST_ON_RETURN` · ฉบับ SQL ของกอง (`order-stage-sql.ts`) ใช้คอลัมน์นี้เป็นตัวแทน "ปิดแล้ว" (CHECK coherent บังคับ null คู่กับ `problemClosedAt`) |
| `problemCloseBasis` | `String? @db.VarChar(24)` | `DELIVERED_AT`\|`EVENT`\|`ORDER_CONFIRMED`\|`NONE` |
| `problemCloseRefunded` | `Boolean?` | null = ไม่ได้ถาม (A หรือ COD) · true/false = ร้านตอบแล้ว (B+โอน) · ไม่ออกหน้า guest |
| `problemCloseExcludesRevenue` | `Boolean?` | **ผลตัดสินแช่แข็ง ณ ตอนปิด** ว่าตัดออกจากยอดขายไหม (§7.13) · ไม่ออกหน้า guest |

**CHECK บน `OrderShipment`** (migration `20261026100000_00085_parcel_problem_close_columns` — ADD COLUMN IF NOT EXISTS + เช็ค `pg_constraint` ก่อนสร้าง รันซ้ำได้ · `SET LOCAL lock_timeout='5s'`):

| ชื่อ | กติกา |
|---|---|
| `OrderShipment_problem_close_coherent` | `(problemClosedAt, problemCloseOutcome, problemCloseExcludesRevenue)` เป็น null ทั้งสามพร้อมกัน **หรือ** ไม่ null ทั้งสามพร้อมกัน |
| `OrderShipment_problem_close_outcome_check` | null หรือ ∈ {`DELIVERY_FAILED`,`LOST_ON_RETURN`} |
| `OrderShipment_problem_close_reason_check` | null หรือ ∈ {`FIRE`,`LOST`,`DAMAGED`,`OTHER`} |
| `OrderShipment_problem_close_basis_check` | null หรือ ∈ {`DELIVERED_AT`,`EVENT`,`ORDER_CONFIRMED`,`NONE`} |

**`OrderEvent_type_check`** ขยายเป็น **35 ค่า** (+`PARCEL_PROBLEM_CLOSED`, `PARCEL_PROBLEM_REOPENED`) ที่ migration `20261026100100_00085_order_event_parcel_close_types` — อ่านนิยามเดิมจาก `pg_get_constraintdef` แล้วต่อท้าย (ข้ามถ้ามีค่าใหม่แล้ว · ล้มเสียงดังถ้า regex จับค่าได้ไม่ครบ · ถ้าไม่มี constraint เลยสร้างใหม่ด้วย 35 ค่า)

**ข้อควรรู้:** query พัสดุที่นับยอดต้องผ่าน `ACTIVE_FORWARD_SHIPMENT` (`CREATED ∧ ¬isDryRun ∧ FORWARD`) — คอลัมน์ปิดบนพัสดุที่ถูกยกเลิกไม่ล้างแต่ไม่มีผู้อ่านเพราะทุก query กรอง ACTIVE · **Rollback:** `DROP CONSTRAINT` 4 ตัว แล้ว `DROP COLUMN` 8 ตัว (เฉพาะก่อนมีข้อมูลปิดจริง — หลังมีข้อมูลเป็น destructive ต้อง Controller สั่ง/ถาม user)

### 6.77 งานพนักงานร้านบริการ — ค่าติ๊กรายคน · แบบการมา · ผู้รับผิดชอบ · ทำเสร็จ · `ServiceJobRecord` · `Notification.shopId` (feature 00086)

> สถานะ: **implement ครบบน branch `feat/00086-service-staff-workflow` (ยังไม่ commit · ยังไม่ merge · sync 2026-10-29 · มติ UX 2026-10-30)** · migration **11 ตัว** additive (HR15) — ⚠️ `20261027100000` · `100100` · `100150` · `100200` **ขึ้น prod แล้วโดยไม่ตั้งใจ 2026-10-27** (incident · ห้ามแก้ไฟล์ 4 ตัวนี้) · `100210` · `100220` · `100300`..`100700` ยังไม่ขึ้น · ต้นทาง `docs/20 - Features/00086 - Service Staff Workflow/DATABASE.md` §5.0 · CHECK เป็น unmanaged SQL → **ห้าม `prisma db pull` / `migrate dev` กับฐานแชร์ (HR13/14)** · ร้าน `SERVICE_QUEUE` เท่านั้นที่อ่านค่าเหล่านี้

| ตาราง.คอลัมน์ | ชนิด | กติกา |
|---|---|---|
| `ShopMember/ShopInvite/ShopInviteLink.canCloseJob` | Boolean NOT NULL default false | "ปิดงานได้" รายคน · ไม่ใช่บทบาท (ไม่อยู่ใน `roles[]`) · CHECK `ShopMember_flags_admin_only_check`: `role='ADMIN' OR (NOT canCloseJob AND NOT canRecordExpense)` ⇒ เขียน `role='OWNER'` ต้องล้าง flag คู่กัน (`planMemberRoleChange` · `transferShopOwnership`) · backfill (100000): ADMIN ร้านบริการที่มี CHAT/TECHNICIAN = true (คำเชิญ/ลิงก์ค้างไม่ backfill) · `100210` ใส่ CHECK ซ้ำแบบ NOT VALID → ล้างธงค้างบนแถว OWNER → VALIDATE (ปลอดภัยทั้งกรณี CHECK บน prod ยังอยู่หรือถูกถอด · มติ user: ปล่อย CHECK บน prod ไว้ตามเดิม) |
| `…canRecordExpense` | Boolean NOT NULL default false | "บันทึกค่าใช้จ่ายได้" รายคน · รับคำเชิญ/ลิงก์คัดลอกทั้งสอง flag · (มติ 2026-10-30) default `canCloseJob` ใน DB ยัง false — แต่ UI เลือกบทบาทติ๊ก `canCloseJob` ให้เมื่อกด **เพิ่ม** `TECHNICIAN` (`flagsAfterRoleToggle` · ติ๊กออกได้ · แก้บทบาทอื่นไม่ติ๊กกลับ) |
| `Order.arrivalMode` | String? | `BOOKED`\|`WALK_IN` · NULL = ยังไม่ระบุเวลา / ร้านอื่น · CHECK `Order_arrivalMode_check` (ค่าในชุด ∧ `serviceStart IS NOT NULL`) · backfill 100200 + รอบซ้ำ 100220 (ใบที่ตกช่องระหว่างสอง deploy · เฉพาะ `arrivalMode IS NULL`) ตามสูตร `resolveArrivalMode` (นัด − สร้าง > 30 นาที = BOOKED) · อ่านผ่าน `arrivalModeOf()` เสมอ |
| `Order.assignedUserId` | String? FK `User` SetNull | ผู้รับผิดชอบ · index `Order_assignedUserId_serviceStart_idx` (🛑 `CREATE INDEX` ใน tx ของ migrate — **นับแถว Order บน prod ก่อน merge**) · ปลดของงานที่ยังเปิดเมื่อ ลบสมาชิก / ถอดบทบาทช่าง / เลื่อน-รับโอนเป็นเจ้าของ / ปิดบัญชี + event `SERVICE_UNASSIGNED` |
| `Order.serviceFinishedAt` | `DateTime? @db.Timestamptz(3)` | "ทำเสร็จ" เขียนครั้งเดียว · CHECK `Order_serviceFinished_requires_started` · ไม่แตะเงิน/สถานะ (ยอดยังนับที่ `serviceClosedAt`) · `reopenServiceJob` ไม่ล้าง |
| `Shop.serviceJobPhotoMode` | String NOT NULL default `'OPTIONAL'` | `REQUIRED`\|`OPTIONAL`\|`NONE` · CHECK `Shop_serviceJobPhoto_check` |
| `Shop.serviceJobPhotosBuyerVisible` | Boolean NOT NULL default false | `NONE` ⇒ false (CHECK เดียวกัน) |
| `Notification.shopId` | String? FK `Shop` Cascade (NOT VALID) | NULL = แจ้งเตือนระดับบัญชีแบบเดิม (ไม่ backfill) · (มติ 2026-10-30) แถวงานใหม่เขียนเฉพาะ `service_job_finished`/`service_job_closed` (รับงาน/เริ่มงานไม่แจ้งแล้ว · แถวเก่ายังอ่านได้) · index `(userId, shopId, createdAt)` · แถวร้านอ่านได้เฉพาะเจ้าของปัจจุบัน (`service_job_*` + ผู้ดูแลปัจจุบัน) · กระดิ่งโดเมนผู้ซื้อ/แอปผู้ซื้อเห็นเฉพาะ `shopId IS NULL` |
| `Expense` | — | + index `Expense_shopId_createdBy_expenseDate_idx` (`createdByUserId` มีอยู่แล้ว) |

**`ServiceJobRecord` (ตารางใหม่):** `id` · `orderId` (FK Cascade) · `shopId` (FK Cascade) · `phase` (`BEFORE`\|`AFTER` CHECK) · `note` (1..1000 CHECK) · `fileIds text[]` (≤10 CHECK · storage key) · `createdByUserId` (FK SetNull) · `createdAt timestamptz(3)` · `@@unique(orderId, phase)` · เขียนในทรานแซกชันเดียวกับ `serviceStartedAt`/`serviceFinishedAt` (ไม่มีรูปและบันทึก = ไม่มีแถว) · บันทึกไม่อยู่ใน `OrderEvent.meta` (กติกา PII)

**`OrderEvent_type_check`** ขยายเป็น **39 ค่า** (+`SERVICE_ASSIGNED`, `SERVICE_CLAIMED`, `SERVICE_UNASSIGNED`, `SERVICE_FINISHED`) ตามแบบแผน migration 00085 · **`AutoNotify{Switch,Template,Ledger}_kind_check`** + `SERVICE_FINISHED`

**Rollback:** additive · ห้ามหด CHECK ชนิดเหตุการณ์หลังมีแถว · ห้ามรัน backfill ค่าติ๊ก/arrivalMode ซ้ำด้วยมือหลังขึ้นระบบ · 4 ตัวที่ขึ้น prod แล้วมีข้อมูลจริง ถอย = destructive (ถาม user)

### 6.78 ส่งยอดขายให้ Meta — `MetaCapiPageSetting` · `MetaCapiDataset` · `MetaCapiEvent` (feature 00089)

> สถานะ: อยู่ใน `prisma/schema.prisma` + migration `20261111100000_00089_meta_capi` (ขึ้น `main` แล้ว #228 · 2026-11-14) · additive ล้วน · 3 ตาราง · FK `ON DELETE CASCADE` · **ไม่มี CHECK constraint** (ค่า `status`/`source`/`purchaseAt` บังคับที่ service) · ไม่มี backfill · HR15: push `main` = `migrate deploy` บน prod · local ต้อง apply เอง · ต้นทาง `docs/20 - Features/00089 - Meta Conversion API/DATABASE.md`

| ตาราง | คอลัมน์สำคัญ | กติกา |
|---|---|---|
| `MetaCapiPageSetting` (1:1 `ShopChannel`) | `shopId` FK · `shopChannelId` **UNIQUE** FK · `enabled` bool default false · `enabledAt` timestamptz? · `purchaseAt` text default `CREATE` · `countPromotedDraft` bool default true · `eventOptions` jsonb default `{}` | `enabledAt` ตั้งเฉพาะตอน false→true (ไม่ส่งเหตุการณ์ก่อนหน้านั้น) · `eventOptions` = `{[CapiEventKey]: {valueMode?, sendContents?, rules?: [{tagId, valueBaht?}]}}` ระดับเพจ ใช้ร่วมทุก dataset · แถวสร้างตอนบันทึกครั้งแรก (ไม่มีแถว = ปิด) |
| `MetaCapiDataset` | `shopId` · `shopChannelId` FK · `datasetId` · `source` (`PAGE`\|`MANUAL`) · `tokenEnc` text? · `label` text? · `events` text[] default `[]` · `status` default `ACTIVE` · `stoppedReason`/`stoppedAt` | **UNIQUE `(shopChannelId, datasetId)`** · ≤3 ต่อเพจ (บังคับที่ service) · 🛑 `tokenEnc` (MANUAL เท่านั้น · `token-crypto`) ห้ามออก client/log — ทางออกผ่าน `toPublic()` → `hasToken` · 🛑 **ไม่มีคอลัมน์ `testEventCode` โดยตั้งใจ** (เหตุการณ์จริงจะพกรหัสแล้ว Meta นับเป็นทดสอบ · Design-Spec D6) |
| `MetaCapiEvent` (คิว/outbox) | `shopId` FK · `datasetRowId` FK · `conversationId` text? (**ไม่มี FK**) · `eventKey` · `dedupeKey` · `eventTime` · `pageId`/`psid`/`payload` (ภาพนิ่งตอนเข้าคิว) · `status` default `PENDING` · `attempts` · `nextAttemptAt` · `lockedAt` · `reason` · `lastHttpStatus` · `lastRequest`/`lastResponse` jsonb (ตัด ≤4000 · ไม่มี token) · `sentAt` | **UNIQUE `(datasetRowId, dedupeKey)`** = ด่านกันส่งซ้ำ (BR-CAPI-01) · index `(status, nextAttemptAt)` · `(conversationId, eventKey, createdAt)` · `(shopId, createdAt)` · ลบแถวเก่ากว่า 180 วัน (ยกเลิกแล้ว 2026-11-14 — บันทึกการส่งเก็บถาวร ไม่ลบ)โดย cron |

**ความสัมพันธ์:** `Shop 1─N` ทั้ง 3 ตาราง · `ShopChannel 1─1 MetaCapiPageSetting` · `ShopChannel 1─N MetaCapiDataset` · `MetaCapiDataset 1─N MetaCapiEvent` (ลบ dataset = คิวหายตาม) · `Shop`/`ShopChannel` ได้เฉพาะฟิลด์ relation ฝั่ง Prisma (ไม่มีคอลัมน์ใหม่)

**PII:** `MetaCapiEvent.psid`/`pageId` = ตัวตนลูกค้าฝั่ง Meta (ไม่ใช่เบอร์/อีเมล/ชื่อ) · หน้า log/API log ไม่ select `psid`/`lastRequest`/`lastResponse` · **Rollback:** ก่อนมีข้อมูล `DROP TABLE` ตามลำดับ Event → Dataset → PageSetting · หลังมีข้อมูล = destructive (ถาม user) — ทางถอยที่ปลอดภัยคือไม่ตั้ง `OPEN_META_CAPI`

---

### 6.79 สวิตช์รายใบ "ส่งเลขพัสดุให้ลูกค้า" — `Order.notifyTracking` (feature 00090)

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `notifyTracking` | `boolean` NOT NULL DEFAULT `true` | ร้านเลือกต่อใบตอนสร้าง/ผูก/บันทึกเลขพัสดุ · `false` = `reserveTrackingNotice` คืน `null` ไม่แตะ ledger (เหมือนไม่มีห้อง) |

- migration `20261114100000_00090_order_notify_tracking` (additive · ใบเดิมทั้งหมด = `true` = พฤติกรรมเดิม)
- อยู่บน `Order` ไม่ใช่ `OrderShipment`: จุดที่แจ้งเลขจริงบางจุดเกิดทีหลังจากคนละแถว (ลองใหม่ iShip/Flash · กด "จัดส่งแล้ว" ON_DISPATCH · แก้เลข) — ตัวกั้นจุดเดียวใน `reserveTrackingNotice` ครอบทุกทาง
- เขียนผ่าน `setTrackingNotice(shopId, orderId, enabled)` (scope ร้านใน WHERE) ที่ route ก่อนเรียก service
- body คีย์ `notifyCustomer?: boolean` ใน `IShipCreateShipmentSchema` · `IShipLinkShipmentSchema` · `FlashCreateShipmentSchema` · `FlashLinkSchema` · `ShipOrderSchema` — ไม่ส่งคีย์: POST สร้าง/ผูก/บันทึก = `true` · PATCH แก้เลข = ไม่แตะค่าเดิม
- แผงพัสดุในแชท (`ShipmentDraftPanel`) ส่ง `false` เสมอ — แผงแจ้งเลขเองตามช่องติ๊กของแผง (กันลูกค้าได้ข้อความสองรอบ)
- สวิตช์ระดับร้าน (`AutoNotifySwitch` kind `TRACKING`) ยังเป็นด่านแรก — ปิดที่ร้าน = ไม่ส่งไม่ว่าใบจะตั้งอะไร

### 6.80 Custom Audience ลูกค้าที่ซื้อแล้ว — `MetaAudienceConnection` · `MetaAudienceMember` (feature 00092)

> สถานะ: `prisma/schema.prisma` + migration `20261114110000_00092_purchaser_audience` (additive · 2 ตาราง · FK `ON DELETE CASCADE` ไป `Shop` · ไม่มี CHECK/backfill) · HR15: push `main` = `migrate deploy` บน prod · local ต้อง apply เอง · ต้นทาง `docs/20 - Features/00092 - Purchaser Custom Audience Sync/DATABASE.md`

| ตาราง | คอลัมน์หลัก | หมายเหตุ |
|---|---|---|
| `MetaAudienceConnection` (1:1 `Shop`) | `shopId` **UNIQUE** · `adAccountId` · `adAccountName?` · `tokenEnc` · `tokenSource` (`OAUTH`\|`MANUAL`) · `tokenExpiresAt?` · `expiryWarnedAt?` · `audienceId?` · `audienceName?` · `enabled` default false · `enabledAt?` · `backfilledAt?` · `status` (`ACTIVE`\|`STOPPED`) · `stoppedReason?` (`TOKEN_OR_PERMISSION`\|`TERMS_NOT_ACCEPTED`) · `stoppedAt?` · `lastSyncedAt?` · `lockedAt?` | 🛑 `tokenEnc` (`token-crypto`) ห้ามออก client/log · `lockedAt` = จองตัวส่ง (stale 5 นาที) |
| `MetaAudienceMember` | `shopId` FK · `identityType` (`PSID`\|`PHONE`) · `identityKey` (PSID หรือ SHA-256 ของ `66XXXXXXXXX`) · `pageId?` (เฉพาะ PSID) · `desired` (`IN`\|`OUT`) · `syncedState` default `OUT` · `attempts` · `nextAttemptAt` · `lastError?` | **UNIQUE `(shopId, identityType, identityKey)`** · index `(shopId, desired, syncedState, nextAttemptAt)` · ค้างส่ง = `desired ≠ syncedState` · ไม่เก็บเบอร์ดิบ |

**ความสัมพันธ์:** `Shop 1─1 MetaAudienceConnection` · `Shop 1─N MetaAudienceMember` · **Rollback:** ก่อนมีข้อมูล `DROP TABLE` Member → Connection · หลังมีข้อมูล = ถามผู้ใช้ก่อน

### 6.81 แอดที่มาของคำสั่งซื้อ — `Order.adId` · `adTitle` · `adClickedAt` · `adPhotoFileId` (feature 00091)

| คอลัมน์ | ชนิด | หมายเหตุ |
|---|---|---|
| `adId` | `text` NULL | รหัสแอดจาก `ConversationAdReferral.adId` |
| `adTitle` | `text` NULL | ชื่อแอดใน Ads Manager ณ ตอนบันทึก (ไม่ใช่ข้อความโฆษณา) |
| `adClickedAt` | `timestamptz(3)` NULL | `ConversationAdReferral.receivedAt` ของการคลิกที่ถูกเลือก |
| `adPhotoFileId` | `text` NULL | สำเนา `ConversationAdReferral.photoFileId` (รูปแอด · ไม่มี = tile ไอคอน) — ขอรูปย่อผ่าน `/api/files/{id}?variant=thumb` |

- migration `20261114120000_00091_order_ad_attribution` (additive · ใบเดิม = NULL) · index `Order_shopId_adId_idx (shopId, adId)` ให้รายงาน
- กฎเลือก (BR-ATT-01 · `pickAdAttribution` ใน `src/lib/ad-attribution.ts`): `source='ADS'` ที่ `receivedAt ≤ เวลาอ้างอิง` ล่าสุด · ไม่จำกัดระยะเวลา · SHORTLINK ไม่นับ · คลิกหลังเวลาอ้างอิงไม่นับ
- เวลาอ้างอิง: `createOrder` = `createdAt` ของใบ (รองรับลงย้อนหลัง 00033) · ยืนยันร่าง (00061) = ตอนยืนยัน (`keyedInAt`)
- เขียนหลัง commit นอก tx ผ่าน `stampOrderAdAttribution` (ไม่ throw — BR-ATT-03) · `UPDATE … WHERE id AND shopId AND adId IS NULL` = เขียนครั้งเดียว ไม่เขียนทับ · ใบทดสอบ (`isDryRun`)/ไม่ผูกห้อง = ว่าง
- เติมย้อนหลัง: `scripts/backfill-00091-order-ad-attribution.ts` (`--dry-run` ค่าตั้งต้น · `--apply` · ปฏิเสธถ้า host ไม่ใช่ localhost เว้นแต่ `--i-know-this-is-prod`) — เฉพาะใบที่ `adId IS NULL` + ผูกห้อง + ไม่ใช่ DRAFTED/ทดสอบ · รันซ้ำได้
- แสดงผล: `/orders` (ชิป/แถวมือถือ) · `/orders/[token]` (แถว "มาจากโฆษณา" + เวลาคลิก · ช่างเห็นด้วย) · การ์ดคำสั่งซื้อในแชท (แถบเหนือหัวน้ำเงิน · `side='seller'` เท่านั้น) · ไฟล์ส่งออก 00086 คอลัมน์ "โฆษณา"/"รหัสโฆษณา" (CSV: รหัสยาว ≥12 หลักห่อ `="…"` กัน Excel แปลงเป็น 1.2E+17 — `ExportColumn.forceText`)
- 🛑 ผู้ซื้อ: `chat-thread-messages.service` ประกอบ orderMap ผ่าน `orderAdFieldsForViewer(o, viewerIsBuyer)` — ผู้ซื้อไม่ได้คีย์ `adId/adTitle/adPhotoFileId` เลย · `/o/[token]` ไม่ส่ง prop แอด
- HR18: `OrderCardView.tsx` + `chat-thread-messages.service.ts` ถูกเฝ้า → ต้องแก้แชท Native ใน `deep-seller-app` ตาม (parse `adId/adTitle/adPhotoFileId` + แถบ "จากโฆษณา" เหนือหัวการ์ด)

### 6.83 แจ้งเตือนแพ็กเกจ — `ShopPackageReminder` · `Notification.kind` (feature 00098 ช่วง A)

> สถานะ: implement แล้ว · migration `20261204120000_00098_shop_package_reminder` (additive · ตารางใหม่ตารางเดียว) · สเปกเต็ม `docs/20 - Features/00098 - Per-Shop Package Billing/SRS.md`

| ตาราง / ค่า | รายละเอียด |
|---|---|
| `ShopPackageReminder` | ledger ส่งแล้ว · `shopId` FK Shop cascade · `userId` FK User cascade · `kind` · `cycleEndsAt` · `notificationId?` FK Notification set null · `pushAttemptedAt?` · `createdAt` · unique `(shopId,userId,kind,cycleEndsAt)` (ใช้เป็นเป้า `ON CONFLICT DO NOTHING`) · index `cycleEndsAt` · CHECK `ShopPackageReminder_kind_check` (`kind IN ('D7','D3','D1','EXPIRED','DELETE_D7','DELETE_D1')`) เป็น SQL ใน migration |
| `cycleEndsAt` | `D7/D3/D1/EXPIRED` = `BusinessPackageSubscription.nextRenewalAt` · `DELETE_*` = `Shop.packageLockedAt` |
| `Notification.kind` (เพิ่ม) | `package_expiry` (D7/D3/D1 · กระดิ่ง `text-warning`) · `package_expired` (EXPIRED/DELETE_* · `text-danger`) · `refId = shopId` · `Notification.shopId = ร้าน` · ลิงก์ `/business` |
| push `data` | `{ type: 'package-expiry', url: '/business' }` |
| cron | `business-package-lifecycle` phase 4 `sendPackageReminders` (หลัง renewal · ก่อน auto-soft-delete) · response เพิ่ม `reminders` |

### 6.82 บอทติดตามยอดขาย — `SalesFollowBot` · `SalesFollowBotChannel` · `SalesFollowBotTestRoom` · `SalesFollowRun` · `SalesFollowSend` (feature 00095)

> สถานะ: implement แล้ว · `prisma/schema.prisma` (model `SalesFollow*`) · migration **4 ตัว** (+ต่อขยาย 2026-11-16: `20261117100200_00095_ext_final_action` · `20261117100300_00095_ext_reclaim_control`): `20261117100000_00095_sales_follow_bot` (5 ตารางใหม่ + CHECK + partial unique/index เป็น SQL) · `20261117100100_00095_follow_bot_note_realtime` (แทนที่ฟังก์ชัน `chat_message_realtime_broadcast()` ให้ `type='FOLLOW_BOT_NOTE'` ไม่ยิง `shop_reply` — ไม่แตะ trigger/ข้อมูล) · ตารางใหม่ล้วน ไม่ backfill · ทุกค่าเก็บเป็น String + CHECK (ไม่ใช่ Prisma enum) · 🛑 CHECK/partial index ประกาศใน Prisma ไม่ได้ → ห้าม `db pull`/`migrate dev` (HR13/14) · HR15: push `main` = `migrate deploy` บน prod · local ต้อง apply เอง · ต้นทาง `docs/20 - Features/00095 - Sales Follow Bot/`

| ตาราง | คอลัมน์หลัก | CHECK / unique / index |
|---|---|---|
| `SalesFollowBot` (บอท 1 ตัวของร้าน) | `shopId` FK cascade · `name` · `status` default `CLOSED` · `salesStatuses String[]` · `tagKeys String[]` (= `tagNameKey` ของแท็ก) · `tagMatch` default `ANY` · `steps Json` · `structureRev` default 1 · **`finalAction`** default `NONE` · **`finalDelayMin`** default 1440 (ต่อขยาย 2026-11-16) · **`replyHandoff`** default `ADMIN` (FR-FA-7) · `createdByUserId?`/`updatedByUserId?` (SetNull) · `deletedAt?` (soft delete) | `name` 1..60 · `status` ∈ `CLOSED\|TESTING\|ACTIVE` · `tagMatch` ∈ `ANY\|ALL` · `salesStatuses` ⊆ 7 key · `finalAction` ∈ `NONE\|RESOLVE\|HIDE\|SPAM` · `finalDelayMin` 0..10080 · `replyHandoff` ∈ `ADMIN\|META_AI` · `cardinality(tagKeys) ≤ 20` · `steps` เป็น array ยาว 1..10 · **`salesStatuses` หรือ `tagKeys` ต้องไม่ว่างอย่างน้อยหนึ่งอย่าง** · `salesStatuses`/`tagKeys` NOT NULL · partial index `(shopId,status) WHERE deletedAt IS NULL` **⚠ 2026-11-17 (00095 FR-FA-8): salesStatuses/tags/tagMatch ถูกแทนที่ด้วย conditionMatch + conditionRules — ดูหัวข้อท้ายไฟล์ "00095 FR-FA-8"** |
| `SalesFollowBotChannel` (M:N) | `botId` · `shopChannelId` (cascade ทั้งคู่) | PK `(botId, shopChannelId)` · ≤50 ช่อง/บอทบังคับที่ service |
| `SalesFollowBotTestRoom` | `botId` · `conversationId` · `createdByUserId?` | PK `(botId, conversationId)` · ≤20 ห้อง/บอทบังคับที่ service |
| `SalesFollowRun` (บอทที่ติดกับห้อง 1 รอบ) | `shopId` · `botId` · `conversationId` · `stageKey` · `stageStamp` (เวลาเหตุการณ์ออเดอร์ที่ทำให้เข้าสถานะ) · `structureRev` · `nextStep` default 0 · `lastSentAt?` · `nextDueAt?` · `holdReason?` · `status` default `ACTIVE` · `stopReason?` · `stoppedByUserId?` · `finishedAt?` · **`finalActionAt?`** · **`finalActionTaken?`** (RESOLVE/HIDE/SPAM) | `stageKey` ∈ 7 key · `nextStep` 0..10 · `status` ∈ `ACTIVE\|DONE\|STOPPED` · `stopReason` ∈ 11 ค่า · `holdReason` ∈ 4 ค่า · รูปแบบ `status_shape` (ACTIVE ⇒ ไม่มี stopReason/finishedAt · DONE ⇒ ไม่มี stopReason มี finishedAt · STOPPED ⇒ มีทั้งคู่) · UNIQUE `(botId, conversationId, stageStamp)` · **partial UNIQUE `(conversationId) WHERE status='ACTIVE'`** = ห้องละ 1 ACTIVE (ตัดสินเมื่อหลายบอทแข่งกัน) · partial index `(updatedAt)` และ `(botId)` WHERE ACTIVE · เขียนด้วย `INSERT … ON CONFLICT DO NOTHING` (ห้าม create+catch P2002) |
| `SalesFollowSend` (ประวัติ + กุญแจกันส่งซ้ำ ต่อ (run, รอบ)) | `shopId` · `runId` FK cascade · `conversationId` · `botId` (**text ไม่มี FK** — ประวัติรอดหลังบอทถูกลบ) · `step` · **`stepCount`** (จำนวนรอบของบอท ณ ตอนจอง — ป้ายฟองคงเดิมแม้บอทถูกแก้/ลบ) · `status` · `reason?` · `chatMessageId?` (FK SetNull = **ฟองแรก**ของรอบ) · **`controlReclaimed`** bool default false (ดึงสิทธิ์คืนจาก Business Suite แล้วส่ง) · **`messageIds String[]`** (NOT NULL · ทุกฟองของรอบเรียงตามลำดับส่ง · ไม่มี FK) · `settledAt?` | UNIQUE `(runId, step)` = กุญแจกันส่งซ้ำ (🛑 ห้าม cron ลบแถวเก่า) · `step` 0..9 · `stepCount` 1..10 และ `step < stepCount` · `status` ∈ `SENDING\|SENT\|FAILED\|SKIPPED` · `reason` ∈ 9 ค่า (+`ROUTING_NOT_ENABLED`,`CHANNEL_TOKEN_INVALID`) · `reason_shape`: (`FAILED`/`SKIPPED`) ⇔ มี `reason` · `settled_shape`: `SENDING` ⇔ `settledAt IS NULL` · partial index `(createdAt) WHERE status='SENDING'` (sweeper) · index `(shopId, createdAt DESC, id DESC)` (ประวัติ keyset) |

**รูปของ `SalesFollowBot.steps` (jsonb · ตรวจที่ service ด้วย Valibot — §10.26):** array ของ "รอบ" `{ delayMin: int ≥1, parts: Part[1..5] }` โดย `Part` = `{kind:'TEXT', text}` \| `{kind:'IMAGES', fileIds:[1..5]}` \| `{kind:'QUICK_MESSAGE', quickMessageId}` (QUICK_MESSAGE เก็บแค่ id — เนื้อหาอ่านตอนส่ง) · **ไม่มี `imageMessageId`/`imageFileId`/`kind:'TEXT_IMAGE'`** (เลิกแล้ว — 1 รอบ = ชุดชิ้น ไม่ใช่ข้อความ+รูปหนึ่งคู่) · `adOnly` ต่อรอบเป็นผลคำนวณ ไม่เก็บ

**ความสัมพันธ์:** `Shop 1─N SalesFollowBot` · `SalesFollowBot N─M ShopChannel` · `SalesFollowBot 1─N SalesFollowBotTestRoom ─ Conversation` · `SalesFollowBot 1─N SalesFollowRun` · `SalesFollowRun 1─N SalesFollowSend` · `SalesFollowSend ─ ChatMessage` (relation `SalesFollowSendChatMessage`)

```mermaid
erDiagram
  Shop ||--o{ SalesFollowBot : has
  SalesFollowBot ||--o{ SalesFollowBotChannel : uses
  SalesFollowBot ||--o{ SalesFollowBotTestRoom : tests
  SalesFollowBot ||--o{ SalesFollowRun : attaches
  Conversation ||--o{ SalesFollowRun : "ห้องละ 1 ACTIVE"
  SalesFollowRun ||--o{ SalesFollowSend : "UNIQUE(runId,step)"
  SalesFollowSend }o--o| ChatMessage : "ฟองแรก"
```

**ไม่เก็บ:** สถานะการขาย (คำนวณจากออเดอร์ล่าสุดของห้องทุกครั้ง — `src/lib/sales-follow-bot/sales-stage.ts`) · เนื้อข้อความ/เบอร์/ชื่อลูกค้าใน `SalesFollowSend` (อยู่ใน `ChatMessage` แล้ว)

**ผลกระทบตารางเดิม (ไม่มีการแก้ schema/CHECK):** `ChatMessage.autoReplyKind` รับค่าใหม่ `'AUTO_FOLLOW'` และ `ChatMessage.type` รับ `'FOLLOW_BOT_NOTE'` (ทั้งคู่ไม่มี CHECK) — ดู §8.22 · อัปเดตเฉพาะฟังก์ชัน Realtime (migration ตัวที่ 2) · `/api/uploads/commit` กิ่ง `purpose=CHAT` ที่ **ไม่มีเธรด** ตอนนี้ลงทะเบียน `MediaAsset` ของร้านผ่าน `reconcileUploadedFile` (ใช้ `requireShopCapability(...,'H2')` อยู่เดิม) เพื่อให้ `sales-follow-images.service.ts::assertOwnedImages` ยืนยันว่า `fileId` ในชิ้น `IMAGES` เป็นของร้าน (กัน IDOR → `PART_IMAGE_NOT_FOUND`) — แหล่งที่นับว่าเป็นของร้านมี 4: `QuickMessage` · `CustomerFile` · `MediaAsset` · รูปที่ **ร้านเอง** ส่งในแชทของร้าน (`senderRole='SHOP'` — ห้ามนับรูปที่ลูกค้าส่ง) และ fileId ต้องมีรูปแบบคีย์ที่ระบบสร้าง (`isValidImageFileId`) · ล้มเหลว = ใช้ fileId เดิมต่อ ไม่ทำให้อัปโหลดล้ม

## §7 API Reference

> ทุก endpoint อยู่ใต้ `/api/` — ดู `src/app/api/**/route.ts`
> **CSRF guard:** POST/PUT/PATCH/DELETE ทุกตัว (ยกเว้น `/api/auth/*`) ต้องผ่าน Origin-check ใน `guardApi` (`src/proxy.ts:11`) — Origin ต้องอยู่ใน allowlist `*.deepthailand.app` / `*.deepth.local`
> **Rate-limit:** unauth 100 req/min, auth 30 req/min per-IP (in-memory globalThis; Vercel per-instance = known gap, Redis = Phase 2) — แยกจาก OTP rate-limit (3/10min/เบอร์)

> 🛑 **ตัวตนของผู้เรียก (เพิ่ม 2026-08-11):** ทุก route/page ที่ต้องรู้ว่า "ใครเป็นคนขอ" ต้องอ่าน id ผ่าน **`sessionUserId(session)` (`src/lib/session-user.ts`) เท่านั้น** — `session` callback เติม `user.id` ให้เฉพาะตอน `token.userId` มีค่า **และ** หาแถว `User` เจอจริง ⇒ **session ที่ไม่เป็น null แต่ไม่มี `id` เกิดได้** (โทเคนเก่า/ผู้ใช้ถูกลบ). แพตเทิร์นเดิม `if (!session?.user)` แล้ว `(session.user as { id: string }).id` เคยมี **58 จุด** และทำให้ `undefined` ไหลเข้า `prisma.…({ where: { id: undefined } })` ⇒ **500 ทั้งหน้า** (เกิดจริงบน prod ที่ `/o/[token]`, digest 3758181775). helper คืน `string | null` **ห้าม throw** และผู้เรียกตัดสินเองว่า 401 / redirect / **ตกไปจอ guest** · เทส `[blocker]` สแกน `src/app/` กันแพตเทิร์นเดิมกลับมา · `docs/conventions/session-exists-is-not-identity.md`

### 7.1 Auth / OTP

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| POST | `/api/auth/[...nextauth]` | — | NextAuth.js handler (FB OAuth + `seller-credentials` + `phone-otp` credentials) | `lib/auth.ts` |
| POST | `/api/login` | — | Phone-OTP login (custom endpoint) | `lib/auth.ts` |
| POST | `/api/otp/send` | Guest | ส่ง OTP SMS — rate-limit 3/10min/เบอร์; คืน `isNewUser` | `lib/otp.ts` |
| POST | `/api/otp/verify` | Guest | ตรวจ OTP 6-digit | `lib/otp.ts` |
| POST | `/api/account/link/start` | Seller | เริ่มผูก OAuth เพิ่ม — ออก link-intent cookie (HMAC, TTL 5 นาที; Apple = `SameSite=None` เพราะ `response_mode=form_post` เป็น cross-site POST) | `lib/link-intent.ts` |
| POST | `/api/account/link/send-otp` | Seller | ส่ง OTP ยืนยันก่อนถอดการเชื่อม — **400 ถ้าบัญชีไม่มีเบอร์** | `lib/otp.ts` |
| POST | `/api/account/link/remove` | Seller | ถอดการเชื่อม (ต้องมี OTP) | `lib/auth.ts` |
| POST | `/api/account/link/reclaim` | Seller | ย้ายการเชื่อมคืนจากบัญชีค้าง **หลังผู้ใช้กดยืนยัน** — รับ ticket เซ็นชื่อ (HMAC, TTL 10 นาที, ผูก `userId` ผู้ขอ) แล้ว **ตรวจสถานะซ้ำทั้งหมดอีกรอบ** ก่อนย้าย+ปิดบัญชีค้างในทรานแซกชันเดียว | `lib/link-conflict.ts` |
| POST | `/api/account/link/apple-native` | Seller | 🆕 ผูก Apple ด้วย identity token จาก **แผ่นของระบบ iOS** (Guideline 4) — อ่าน `userId` จาก session ตรง ๆ **ไม่ใช้ link-intent cookie** เพราะคำขอนี้มี session อยู่แล้ว · ใช้ `services/oauth-link.service` ตัวเดียวกับทางเว็บ | `lib/apple/identity-token.ts` |
| POST | `/api/login/apple-native/start` | สาธารณะ | 🆕 ออก `nonce` ของรอบล็อกอิน + ตั้งคุกกี้ httpOnly ชื่อเดียวกัน (อายุ 10 นาที) — **ห้ามให้ client เป็นคนสร้าง** ไม่งั้นด่านกันเล่นโทเคนซ้ำไม่กันอะไรเลย | `api/login/apple-native/start` |
| POST | `/api/login/apple-native` | สาธารณะ | 🆕 แลก identity token เป็น **ตั๋วใช้ครั้งเดียว** (`mobile-ticket`) — ตรวจลายเซ็น RS256 กับ JWKS ของ Apple + `iss`/`aud`/`exp` + `nonce` **จากคุกกี้** · 🛑 **ไม่สร้างบัญชีใหม่เด็ดขาด** (ต่างจากทางเว็บ): ไม่เจอ `AuthAccount` → `NO_ACCOUNT` เพราะ 3.1.1 ห้ามสมัครในแอปอยู่แล้ว และกันบัญชีซ้ำถ้า `sub` ไม่ตรง | `lib/apple/identity-token.ts` |
| POST | `/api/seller/app-ticket` | cookie session (ไม่มี = `{ ticket: null }`) | 🆕 2026-10-01 · ออก **ตั๋วใช้ครั้งเดียว** (`mobile-ticket` purpose `enter`, 60 วิ) ข้าม WebView ↔ Custom Tab ของแอปผู้ขาย Android — ขาไปไม่ส่ง `nonce` · ขากลับส่ง `nonce` แล้วตั๋วผูก `sha256(nonce)` ในส่วนที่เซ็น (`nh`) ⇒ แลกได้เฉพาะ WebView ที่ถือ nonce (URL `deepseller://` ดักได้) · `nonce` รูปไม่ผ่าน → 400 ห้ามออกตั๋วไม่ผูกแทน · 🛑 อยู่ใต้ `/api/seller` เพื่อได้ Origin-check (ยืนยันด้วย cookie) · สเปก `docs/superpowers/specs/2026-10-01-android-oauth-custom-tabs-design.md` | `lib/app-oauth.ts` · `lib/mobile-ticket.ts` |

### 7.2 Users

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/users/me` | Buyer/Seller | ดึง profile ตัวเอง (session-scoped) | `user.service` |
| PATCH | `/api/users/me` | Buyer/Seller | แก้ profile ตัวเอง — **allow-list `UpdateProfileSchema` เท่านั้น** (`displayName`/`username`/`avatar`/`chatScopeMode`) ห้ามเพิ่ม field ที่ผู้ใช้ไม่ควรตั้งเอง (เคยมีช่องยิง `{"isAdmin":true}`) | `user.service` |
| GET | `/api/users/check-username` | Guest | ตรวจว่า username ว่างหรือไม่ | `user.service` |
| GET | `/api/users/check-phone` | Guest | ตรวจว่าเบอร์มีบัญชีแล้วหรือไม่ → `{available:bool}` — rate-limit guardApi | `user.service` |

### 7.2b Account (Seller — authed)

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| POST | `/api/account/set-password` | Guest (OTP-verify flow) | verify OTP แล้ว set `passwordHash` — ใช้ใน signup + reset-password | `lib/auth.ts` |
| POST | `/api/account/set-phone` | Seller (authed) | ตั้งเบอร์โทร (OTP ยืนยันแล้ว) + สร้าง L1 PHONE_OTP verification — **immutable: ตั้งครั้งเดียว ถ้ามีเบอร์แล้ว → 409** | `user.service` |
| GET / PATCH | `/api/account/notification-sound` | Seller (authed) | **2026-10-09** อ่าน/ตั้งเสียงแจ้งเตือนแชทใหม่ของตัวเอง — body `{ chatPushSound: "chat" \| "default" }` · ผูก `session.user.id` (ไม่อ่าน activeShopId) · อยู่ใต้ `/api/account` จึงผ่านด่าน CSRF Origin | `notification-pref.service` |
| PATCH | `/api/seller/push-token` | Seller (authed · คุกกี้) | **2026-10-14** ตั้ง `chatSoundMuted` ของ token เครื่องนี้ — body `{ token, chatSoundMuted: boolean }` · `updateMany where { token, userId }` (แก้ได้เฉพาะ token ของตัวเอง · ไม่สร้างแถว · ไม่พบ = 200) · ใต้ `/api/seller/*` จึงผ่านด่าน CSRF Origin (POST/DELETE เดิมอยู่ path เดียวกัน) | route ตรง (prisma) |
| GET | `/api/seller/app-badge` | Seller (authed · คุกกี้) | **2026-11-11** เลขบนไอคอนแอปผู้ขาย → `{ count }` (0–99) = ห้องแชทที่ยังไม่อ่าน (เกณฑ์ `countUnreadConversations` · ไม่รวมสแปม) รวมทุกร้านที่ถือ H1 − ร้านที่ปิดแจ้งเตือนแชท (`ShopNotificationPref.chatEnabled=false`) · ไม่ยึดร้านที่ active · 401 = แอปตั้ง 0 · ล้ม = 503 (แอปคงเลขเดิม) · แจ้งเตือนแชทใหม่ (`pushNewChatMessage`) แนบเลขชุดเดียวกันใน Expo `badge` ต่อผู้รับ · แจ้งเตือนอื่นไม่แนบ (เครื่องคงเลขเดิม) | `app-badge.service` |
| POST | `/api/account/shop-info` | Seller (authed) | upsert displayName / username (dedupe) / category ของร้าน ตอน onboarding | `shop.service` |

### 7.3 Shops

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| POST | `/api/shops` | Buyer | สร้างร้าน (set `isShop=true`) | `shop.service` |
| GET | `/api/shops/[id]` | — | ดู shop detail | `shop.service` |
| PATCH | `/api/shops/[id]` | Seller-owner | แก้ข้อมูลร้าน (รวม `latitude`/`longitude` ตั้งแต่ 2026-08-14 — ดู FR-SHOP-GEO) | `shop.service` |
| GET | `/api/shops/check-slug` | Guest | ตรวจ slug ว่าง/ซ้ำ/reserved → `{available:bool}` | `shop.service` (isSlugAvailable) |
| POST | `/api/shops/slug` | Seller (authed) | ตั้ง `Shop.slug` (ครั้งแรกเท่านั้น; ถ้ามีแล้ว → 409 `SLUG_ALREADY_SET`) | `shop.service` (setShopSlug) |

**FR-SHOP-GEO — พิกัดร้าน (`Shop.latitude`/`Shop.longitude`)**

| กฎ | รายละเอียด |
|---|---|
| ทางเข้าที่เขียนคอลัมน์นี้ได้ | `POST /api/business/shops` (ตอนสร้างธุรกิจ) · `POST /api/shops/update` (onboarding ร้านส่วนตัว) · **`PATCH /api/shops/[id]`** (แก้ทีหลัง — เพิ่ม 2026-08-14) |
| ต้องมาเป็นคู่ | ส่ง `latitude` หรือ `longitude` มาตัวเดียว → `400 GEO_PAIR_REQUIRED` (หมุดที่มีแต่ละติจูดวางบนแผนที่ไม่ได้) |
| ขอบเขต | lat 5–21N · lng 97–106E — นอกกรอบ → `400 GEO_OUT_OF_RANGE`. ค่าคงที่อยู่ที่ `src/lib/geo-thailand.ts` **ที่เดียว** (HR16) — `ShopUpdateWithGeoSchema` และ `CreateBusinessShopSchema` import ไปใช้ ห้ามพิมพ์ตัวเลขซ้ำ |
| เจตนาของด่านขอบเขต | กัน `0,0` (ค่าตั้งต้นของตัวแปรที่ลืมเซ็ต ซึ่งผ่านด่าน `!= null` ได้) และกัน lat/lng สลับกัน — ไม่ใช่การตรวจว่าอยู่ในเขตแดนจริง |
| หน้าจอที่แก้ได้ | `/shop` → การ์ด "ตำแหน่งร้าน" (`ShopLocationField`) — โผล่เฉพาะร้าน `SERVICE_QUEUE`/`LODGING` ตาม `verticalRequiresStorefrontLocation()` เกณฑ์เดียวกับที่วิซาร์ดสร้างธุรกิจใช้บังคับขั้น "ที่ตั้งร้าน" |
| ที่ค่านี้ถูกใช้ | ปุ่มเปิด Google Maps บนโปรไฟล์สาธารณะ (`AboutOverview.tsx` เช็ค `hasPin`) · `channel-chat.service` / LINE webhook |

> 🛑 **บันทึกเหตุ 2026-08-14:** ก่อนวันนี้ **ไม่มีทางไหนแก้พิกัดร้านได้เลยหลังสร้าง** (`POST /api/shops/update` hardcode `kind:'PERSONAL'` และถูกเรียกจาก onboarding เท่านั้น) และวิซาร์ดสร้างธุรกิจ **ทิ้งพิกัดไปทั้งดุ้นตอนประกอบ payload** ⇒ ตรวจฐาน prod วันเดียวกันแล้ว **ไม่มีร้านไหนมีพิกัดสักร้าน (0 จาก 9)** ทั้งที่ขั้น "ปักหมุด" บังคับกรอกและกดผ่านไม่ได้ ⇒ ปุ่มดูแผนที่บนโปรไฟล์สาธารณะไม่เคยขึ้นให้ร้านไหนเลยตั้งแต่วันแรก

### 7.3b Shops — ตัวจัดหน้าร้าน (Page Builder, feature 00035)

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/shops/current/page-builder/library` | Seller (OWNER/ADMIN ของ active shop) | คลังบล็อกที่เพิ่มได้ — เหรียญ `ACHIEVEMENT` ที่ร้าน/ผู้ใช้นี้ได้รับจริง + โพสต์ Facebook ของเพจที่เชื่อมไว้ (ค้นหา `?q=`/แบ่งหน้า `?cursor=&take=`) — ไม่รู้จัก draft state (client คำนวณ "เพิ่มแล้ว" เอง) | `shop-page-layout.service` (`getBuilderLibrary`) |
| POST | `/api/shops/current/page-builder/facebook-posts/mirror` | Seller (OWNER/ADMIN) | mirror รูปปกโพสต์ 1 โพสต์ลง storage ของเรา — เรียกตอนกด "+" ในคลัง **ก่อน** Save, idempotent, ไม่ persist `ShopPageBlock` ใด ๆ | `shop-page-layout.service` (`mirrorFacebookPostForBuilder`), reuse `mirrorRemoteImage()` (feature 00018) |
| PUT | `/api/shops/current/page-builder` | Seller (OWNER/ADMIN) | บันทึกผัง — แทนที่ `tabOrder` + `ShopPageBlock` ทั้งชุดของร้านในทรานแซกชันเดียว (ไม่แตะ `isPublished`) | `shop-page-layout.service` (`saveShopPageLayout`) |
| PATCH | `/api/shops/current/page-builder/publish` | Seller (OWNER/ADMIN) | สลับสถานะเผยแพร่ทั้งหน้า — endpoint เดียวใช้ร่วมทั้ง desktop builder toolbar และ `/public-profile` มือถือ | `shop-page-layout.service` (`setShopPagePublished`) |

> **Auth:** session → `requireActiveShop()` (ไม่มี active shop → `404 NOT_FOUND`) → `canAccessShop()` เป็น defense-in-depth ชั้นสอง (`403 FORBIDDEN`) — ไม่มีเช็ค `role` แยกอีกชั้น เพราะ `ShopMember.role` มีแค่ `OWNER`/`ADMIN` สองค่าเท่านั้นที่มีอยู่จริงในระบบ (ไม่มี STAFF) — `canAccessShop` true ของทั้งคู่พอดีตรงกับ FR-9.12–9.14
> **Error response shape ต่างจาก endpoint อื่นในเอกสารนี้:** `{error:{code,message,details}}` (ไม่ใช่ flat `{error:"text",code}}`) — error code: `VALIDATION_ERROR`(400) `UNAUTHORIZED`(401) `NOT_FOUND`(404) `FORBIDDEN`(403) `NOT_OWNED`(403, resource ไม่ใช่ของร้านนี้จริง) `CONFLICT`(409, โพสต์ซ้ำในชุดเดียวกัน/ชนกับ partial unique index) — รายละเอียดเต็ม `docs/20 - Features/00035 - Shop Page Builder/API.md` §5

### 7.3c Shops — ปฏิทินคิวงาน (feature 00024)

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/shops/current/appointments` | Seller (member ของ active shop) | นัดของช่วงเวลา (ปฏิทินยิงครอบทั้งเดือน) — `?from&to` ISO บังคับ, `?resourceId` ไม่บังคับ · **ไม่มีข้อมูลติดต่อลูกค้า** | `appointment.service` (`listAppointments`) |
| GET | `/api/shops/current/appointments/day` | Seller (member ของ active shop) | นัดของ **หนึ่งวัน** พร้อมข้อมูลติดต่อ — `?date=YYYY-MM-DD` (ปฏิทินไทย) บังคับ, `?resourceId` ไม่บังคับ · คืน `buyerContact` · `customerAvatarUrl` · `source{channel,pageName,pageAvatarUrl}` · `conversationId` | `appointment.service` (`listAppointmentsForDay`) |

> 🛑 **สองตัวนี้ห้ามยุบเป็นตัวเดียว** (TFR-010 ฉบับแก้ 2026-08-11) — หน้า `/queues` อยู่ใต้ client layout
> ทุก field ถูก serialize เข้า flight payload. ตัวบนยิงครอบทั้งเดือน การเติมเบอร์ลงไปแปลว่าเบอร์ลูกค้า
> ทั้งเดือน (ร้านที่ยุ่ง 100–200 เบอร์) นอนอยู่ใน page source เพื่อแสดงผลวันเดียว
>
> 🛑 ตัวล่าง **รับ `date` ไม่รับ `from`/`to`** โดยตั้งใจ — เพดานถูกบังคับด้วย *รูปร่างของ input*
> ไม่ใช่ด้วยความตั้งใจของผู้เรียก · `400 VALIDATION_ERROR` เมื่อรูปแบบผิด **หรือเป็นวันที่ไม่มีอยู่จริง**
> (เช็ค roundtrip ไม่ใช่แค่ regex — `2569-02-31` ผ่าน regex แต่ `Date.UTC` จะม้วนไปวันอื่นเงียบ ๆ)
>
> **อีเมลไม่ส่งออกทั้งสองตัว** · รูปลูกค้าหาด้วยคู่ `(shopChannelId, customerId)` เท่านั้น (PSID เป็น page-scoped)
> · `customerAvatarUrl = null` เป็นค่าปกติ ไม่ใช่ error — Meta บล็อกรูปโปรไฟล์ Messenger ทั้งหมดอยู่
>
> รายละเอียดเต็ม: `docs/20 - Features/00024 - Service Appointment Booking/API.md` §4.5 / §4.5b

### 7.4 Products

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/products` | Seller | ดู product list ของร้านตัวเอง — รับ **`?shopId=`** optional (ร้านของเธรดในกล่องแชทรวม; ไม่ส่ง = ร้านที่ active · รูปแบบผิด → 400 · ไม่มีสิทธิ์ → รายการว่าง) | `product.service` |
| POST | `/api/products` | Seller | สร้าง product | `product.service` |
| GET | `/api/products/[id]` | Seller | ดู product detail | `product.service` |
| PATCH | `/api/products/[id]` | Seller-owner | แก้ product | `product.service` |
| DELETE | `/api/products/[id]` | Seller-owner | ลบ product | `product.service` |
| GET | `/api/tags` | Seller | autocomplete tag | — |

### 7.5 Orders

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/orders` | Buyer/Seller | ดู order list — `?role=buyer` สำหรับ buyer, default = seller | `order.service` |
| POST | `/api/orders` | Seller | สร้าง order → คืน `publicToken` — body: `CreateOrderSchema` (มี `createdAt` optional, feature 00033) + **`shopId` optional** (ดู 🛑 ใต้ตาราง) | `order.service` |
| GET | `/api/orders/[token]` | Seller | prefill ฟอร์มแก้ไข — รับ **`?shopId=`** optional (ความหมายเดียวกับ POST) · `items[].cost` = ต้นทุนที่บันทึกไว้ในใบ (2026-10-08) 🛑 ต้องส่งเสมอ ไม่งั้นบันทึกการแก้ไขแล้วทุนเดิมถูกแทนด้วยทุนล่าสุดของสินค้า / รายการพิมพ์เองทุนหาย · แคตตาล็อกของฟอร์มทุกทาง (หน้าเต็ม · แชท layout · `/api/chat/shop-context`) ใช้ `toCatalogProduct()` ตัวเดียว (มี `cost`) | — |
| PATCH | `/api/orders/[token]` | Seller-owner | แก้ไข order เต็มรูป — body เดียวกับ POST (`CreateOrderSchema`) + **`shopId` optional** | `order.service` |
| GET | `/api/orders/customers` | Seller | autocomplete ลูกค้าเดิม `?q=<term>` (≥2 chars) | — |
| POST | `/api/orders/export` | Seller-owner (P3) | feature 00086 ส่งออกออเดอร์ร้าน active เป็นไฟล์ — body `{scope:'all'|'filtered', format:'csv'|'xlsx', tokens?: uuid[]}` (`filtered` ต้องมี `tokens` = publicToken ตามลำดับบนจอ · กรองด้วย shopId ซ้ำ) · เพดาน 5,000 ใบ → 413 `TOO_MANY` · 0 ใบ → 404 `EMPTY` · header `X-Export-Count` · `Cache-Control: no-store` | `order-export.service` |
| GET | `/api/reports/ads/orders` | Seller-owner (F1) | feature 00091 คำสั่งซื้อของแอดหนึ่งตัว ≤50 ใบล่าสุดในช่วง — `?adId=` บังคับ + `from` `to` `shopChannelId` · คืน `{items[{id,publicToken,orderNo,buyerName,createdAtISO,status,totalAmount}], hasMore}` · ร้านมาจาก session ไม่รับ shopId · `Cache-Control: no-store` | `ad-sales-report.service` (`listOrdersForAd`) |
| GET | `/api/reports/ads/export` | Seller-owner (F1) | feature 00091 ส่งออกรายงานยอดขายตามโฆษณาเป็น xlsx (สิ่งที่เห็นบนจอ + 2 แถวสรุป) — `?from&to&shopChannelId` · `Cache-Control: no-store` | `ad-sales-report.service` (`getAdSalesReport`) |
| GET | `/api/reports/ads-summary/export` | Seller-owner (F1) | feature 00094 ส่งออกตารางแคมเปญเป็น CSV (UTF-8 BOM) — `?from&to&shopChannelId&level=campaign\|adset\|ad` · บรรทัดแรก = ช่วง + เพจ + เวลาสร้าง · `Cache-Control: no-store` | `ad-summary-report.service` (`getAdSummaryReport`) |
| GET | `/api/seller/customers/{key}/contact` | Seller-owner | **เปิดเผยข้อมูลติดต่อเต็ม (unmasked) ของลูกค้า 1 คน** — `key` = opaque row key เดียวกับ `/customers/[id]` · คืน `{ contact }` · `cache-control: private, no-store` · 🛑 `INVALID_KEY` กับ `NOT_FOUND` ตอบ **404 เหมือนกันโดยตั้งใจ** (กัน cross-shop enumeration) · authorization อยู่ที่ `where: { shopId }` ตั้งแต่ SELECT ไม่ใช่กรองทีหลัง (feature 00057) | `customer-directory.service` |
| POST | `/api/orders/[token]/unlock` | Guest | phone-unlock — ตรวจเบอร์ตรงกับ order | `order.service` |
| POST | `/api/orders/[token]/confirm` | Guest/Buyer | ยืนยัน order (Path A: SMS cookie; Path B: phone parity) · **00073:** งานร้านบริการที่ปิดแบบไม่มาตามนัด → 409 (`SERVICE_JOB_NO_SHOW_CONFIRM` — ทั้งเว็บและ `/api/app/orders/[id]/confirm`) | `order.service` |
| POST | `/api/orders/[token]/cancel` | Seller-owner / Buyer (phone parity) | ยกเลิก — derive `cancelInitiator` จาก session · **00073:** งานร้านบริการที่ปิดแล้ว → 409 (`SERVICE_JOB_CLOSED_LOCKED`) · ร้านบริการไม่รับเหตุผล `BUYER_NO_SHOW` แล้ว (ไม่มาตามนัด = ปิดงาน) | `order.service` |
| POST | `/api/orders/[token]/ship` | Seller **S1** | ใส่ tracking (เฉพาะ `fulfillmentMode=SHIPPED`) · **00080 (ออกแบบแล้ว):** ไม่เปลี่ยน `status` (คง PENDING = ขั้น "รอจัดส่ง") · ดู §7.30 · **00090:** `notifyCustomer` optional (default true) ดู §6.79 | `order.service` |
| PATCH | `/api/orders/[token]/ship` | Seller **S1** | แก้เลข/ขนส่ง/ต้นทุนส่งเอง · **00080:** รับ PENDING หรือ SHIPPED (เดิม SHIPPED อย่างเดียว) · ปฏิเสธเมื่อมี live iShip · **00090:** `notifyCustomer` optional (ไม่ส่ง = ไม่แตะ) | `order.service` |
| POST | `/api/orders/[token]/dispatch` | Seller **S1** | **feature 00080** — "จัดส่งแล้ว" PENDING→SHIPPED (ส่งเอง) · ดู §7.30 | `order.service` |
| POST | `/api/orders/[token]/delivered` | Seller **S1** | **feature 00080** — "ส่งสำเร็จ" SHIPPED→CONFIRMED (ส่งเอง) · ดู §7.30 | `order.service` |
| GET | `/api/orders/[token]/close` | Seller **O4** | **feature 00073** — สถานะเงินของงานสำหรับชีตปิดงาน (บอร์ดคิว/แชทไม่ถือยอดไว้) · คืน `{ money }` เฉพาะผู้มี O5 · ผู้อื่นได้ `{ money: null }` · `?shopId=` optional | `order-payment.service` |
| POST | `/api/orders/[token]/close` | Seller **O4** (+O5 เมื่อส่ง `payment` · +O6 เมื่อ `deposit=REFUND`) | **feature 00073** — ร้านบริการ "ปิดงาน" กดครั้งเดียว: body `CloseServiceJobSchema` `{ outcome: SERVED\|NO_SHOW, payment?: {amount, method, slipFileId?, note?} \| null, deposit?: KEEP\|REFUND }` → ตั้ง `serviceClosedAt` + `appointmentStatus` + บันทึกเงิน BALANCE + (คืนมัดจำ = void) + event `SERVICE_CLOSED` ในทรานแซกชันเดียว · 409 `SERVICE_JOB_ALREADY_CLOSED`/`NOT_CLOSABLE` · 400 `NO_SHOW_WITHOUT_APPOINTMENT` · 409 `APPOINTMENT_NOT_STARTED` · ร้านอื่น 403 `FEATURE_NOT_AVAILABLE` | `service-job.service` |
| DELETE | `/api/orders/[token]/close` | Seller **O6** | **feature 00073** — เปิดงานอีกครั้ง (ก่อนลูกค้ายืนยัน) · ล้าง `serviceClosedAt` · event `SERVICE_REOPENED` · ไม่ย้อน void มัดจำอัตโนมัติ · 409 `SERVICE_JOB_NOT_REOPENABLE` | `service-job.service` |
| POST | `/api/orders/[token]/appointment/outcome` | Seller O4 | **00073:** เท่ากับ "ปิดงาน" แบบไม่บันทึกเงิน (`COMPLETED`→SERVED · `NO_SHOW` เก็บมัดจำ) — ได้วันปิดงานเหมือนกัน (ปุ่มเดิมยังเรียกได้) | `service-job.service` |
| POST | `/api/orders/[token]/review` | Buyer (phone parity) | เขียน review 1-5 ดาว + รูปแนบ ≤4 | `review.service` |
| PATCH | `/api/orders/[token]/review` | Buyer เจ้าของรีวิว | **feature 00041** — แก้ไขรีวิวของตัวเองภายใน 24 ชม. นับจาก `createdAt` (BR-BOE-17) | `review.service` |
| DELETE | `/api/orders/[token]/review` | Buyer เจ้าของรีวิว | **feature 00041** — ลบรีวิว (soft) ภายในหน้าต่างเดียวกัน — ลบแล้วเขียนใหม่ไม่ได้ (BR-BOE-18) | `review.service` |
| POST | `/api/orders/[token]/review/reply` | Shop owner / `ShopMember(ADMIN)` | **feature 00041** — ตอบกลับรีวิว; ตอบซ้ำ = เขียนทับ **ไม่มีเงื่อนไขเวลา** | `review.service` |
| DELETE | `/api/orders/[token]/review/reply` | Shop owner / `ShopMember(ADMIN)` | **feature 00041** — ลบคำตอบ (ไม่กระทบรีวิวต้นทาง) | `review.service` |
| POST | `/api/orders/[token]/auth-flow/start` | สาธารณะ (ไม่ต้อง login) | **feature 00041** — บันทึกว่า guest เริ่มยืนยันตัวตน; คืน 204 เสมอ ไม่ว่าเกิดอะไรขึ้น (เป็น instrumentation ห้ามทำให้ผู้ใช้สะดุด) | `order-event.service` |
| POST | `/api/orders/[token]/slip` | Buyer (cookie/phone parity) | แนบสลิปโอนเงิน (PENDING only) — 🛑 **รับ JSON `{fileId}` เท่านั้น** ไฟล์ขึ้น storage ตรงผ่าน `@/lib/upload-client`; multipart ถูกถอดออกแล้วเพราะ body ของ function ตันที่ 4.5MB (`docs/conventions/upload-body-size-limit.md`) | `order.service` |
| POST | `/api/orders/[token]/send-sms` | Seller-owner | ส่ง SMS Order Link — atomic deduct+issue (฿1/SMS) | `wallet.service`, `sms-code.service`, `lib/sms.ts` |
| POST | `/api/orders/[token]/access-url` | Seller-owner | ตั้ง `accessUrl` สำหรับ digital delivery | `order.service` |
| GET | `/api/orders/[token]/buyer-phone` | Buyer (SMS cookie) | คืน phone+masked phone สำหรับ OTP pre-fill | — |
| GET | `/api/orders/[token]/conversations` | Seller (เข้าถึงร้านของออเดอร์ได้) | **ส่วนขยาย 00024 (2026-08-11)** — คืนห้องแชทของลูกค้ารายนี้ **ในร้านของออเดอร์ใบนี้** เรียงตาม `lastMessageAt` desc สำหรับปุ่ม "ส่งสรุปนัด" ที่อยู่นอกห้องแชท (`/orders/[token]`, `/queues`) · 🛑 `shopId` ต้องอยู่ใน `WHERE` เสมอ — `Customer` เป็นตารางระดับทั้งระบบ query ด้วย `customerId` เปล่าจะคืนห้องแชทของร้านอื่น · `order.customerId = null` → คืนรายการว่าง (ไม่ใช่ error) | — |

### 7.5a สร้างออเดอร์อัตโนมัติจากแชท (`/api/seller/auto-order/**`) — feature 00061

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/seller/auto-order` | Seller (ONLINE_SALES) | ชุดตั้งค่าเต็ม + จำนวนเพจที่มีผลจริง + จำนวนร่างค้าง |
| PATCH | `/api/seller/auto-order/status` | Seller (OWNER/ADMIN) | `OFFLINE` \| `TEST` \| `LIVE` — ด่าน 3 ชั้นที่ service |
| PUT | `/api/seller/auto-order/phrases` | Seller | แทนที่ชุดวลีจุดชนวนทั้งชุด (≥1 วลีเสมอ · ≤20 · ≤100 ตัวอักษร) |
| PUT | `/api/seller/auto-order/channels` | Seller | แทนที่ชุดเพจทั้งชุด (id ที่ไม่ใช่ของร้านถูกกรองทิ้งใน WHERE) |
| GET/POST | `/api/seller/auto-order/test-threads` | Seller | ห้องแชทสำหรับทดสอบ (สัญญาตรงกับ `TestThreadsCard`) |
| DELETE | `/api/seller/auto-order/test-threads/[conversationId]` | Seller | เอาห้องออก — คืน `remainingCount`+`status` |
| POST | `/api/seller/auto-order/health` | Seller | ตรวจ/ซ่อมสิทธิ์ `message_echoes` ของเพจ — **ยิง Graph จริง** |
| POST | `/api/seller/auto-order/dry-run` | Seller | "ลองพิมพ์ดู" — **อ่านอย่างเดียว ไม่เขียนอะไรลงฐานเลย** |
| POST | `/api/orders/[token]/auto-order/retry` | Seller-owner | ปุ่ม "อ่านใหม่" บนการ์ดร่าง — เส้นทาง **อัตโนมัติ** (ห้าม Quick-Create) |
| POST | `/api/orders/[token]/auto-order/discard` | Seller-owner | ปุ่ม "ทิ้งร่างนี้" — **ไม่เรียก `cancelOrder()`** (ร่างไม่เคยตัดสต๊อก/มีพัสดุ) |

🛑 **จุดเข้าของตัวดักจับมี 3 จุด ไม่ใช่ 2** (แก้ 2026-09-07 — SRS/SDS/PRD เดิมเขียนว่า 2 ซึ่งผิด)
`chat.service::sendMessage` (เธรด DEEP เท่านั้น) · **`chat-outbox.service::enqueueOutbound`
(Messenger/IG/LINE ทั้งหมด)** · webhook ของ Meta (echo จากที่ร้านพิมพ์นอกแอปเรา)
— `messages/route.ts` แตกสาขา `conv.channel !== 'DEEP'` แล้ว **return ก่อนถึง `sendMessage()`
เสมอ** ⇒ ถ้าไม่มีจุดที่ 2 ฟีเจอร์ทำงานไม่ได้เลยสำหรับข้อความที่พิมพ์จากกล่องแชทของเราเอง
· ด่าน "บอทเป็นผู้ส่ง" (`autoReplyKind`) อยู่ใน `detectAutoOrderTrigger` ที่เดียว

🛑 **ทุกเส้นใต้ `/api/seller/auto-order/**` ผ่านด่านร่วม `requireAutoOrderShop()` ตัวเดียว**
(ล็อกอิน → มีร้าน → `vertical === 'ONLINE_SALES'`) — ด่าน vertical อยู่ที่ **ทุก route**
ไม่ใช่แค่จุดเปิดใช้งาน (AC-ACO-09 พูดถึง "route" ไม่ใช่ "ปุ่ม") · `shopId` มาจาก active shop
เท่านั้น ห้ามรับจาก body/query · มีเทส `[blocker]` สแกนทุกไฟล์ `route.ts` ในโฟลเดอร์นั้น

🛑 **ปุ่มบนการ์ดร่างเป็นของฝั่งร้านเท่านั้น** — ไม่มีสาขา `buyerUserId` เลย (ร่างเป็นของภายใน
ที่ลูกค้าไม่เคยเห็น) และตอบ **404 แทน 403** เพื่อกัน enumeration

### 7.5b Cron

| Path | Schedule | Purpose |
|------|----------|---------|
| `/api/cron/auto-order-sweeper` | `*/2 * * * *` | **Watchdog** (จับข้อความที่เข้าตัวดักจับแล้วค้าง/ไม่เคยเริ่ม) + **Reaper** (ร่างค้างเกิน 7 วัน → `CANCELLED`) |

🛑 watchdog เว้น **2 นาทีสุดท้าย** ไว้เสมอ — ข้อความที่เพิ่งเข้ามาอาจกำลังถูกแกะอยู่ใน `after()`
ณ วินาทีนั้นพอดี ไม่เว้นแล้วจะเขียนร่างแข่งกับตัวดักจับที่กำลังจะสำเร็จ แล้วชน UNIQUE ของ
`Order.sourceChatMessageId`

🛑 **`shopId` ของ 3 เส้นข้างบน = "ร้านที่คำขอนี้ทำงานด้วย" ไม่ใช่ร้านที่ active** (feature 00037 AC-06-6 — ปิดบั๊ก prod 2026-08-11)

ก่อนหน้านี้ทั้งสามเส้น resolve ร้านด้วย `requireActiveShop()` ล้วน ๆ ซึ่งถูกต้องตราบใดที่ "ร้านที่ active" = "ร้านที่ผู้ใช้กำลังมองอยู่" — **กล่องแชทรวมหลายร้านตัดความเท่ากันนั้นทิ้งตั้งแต่ 2026-08-08** (BR-UNI-07: เปิดเธรดของร้าน B โดยไม่เปลี่ยนร้านที่ active โดยตั้งใจ) ผลคือฟอร์มโหลดคิวงาน/แคตตาล็อกของร้าน B มาแสดงแล้วบันทึกลงร้าน A:
- มีนัดติดไปด้วย → คิวงานของ B ไม่มีในร้าน A → `404 RESOURCE_NOT_FOUND` (อาการที่ผู้ใช้รายงาน)
- เลือกสินค้าจากแคตตาล็อก → `400 พบสินค้าที่ไม่ใช่ของร้านนี้`
- **รายการพิมพ์เอง ไม่มีนัด → `201` เข้าร้านผิดถาวร ไม่มีอะไรฟ้อง** (เคสที่อันตรายที่สุด)

กติกาที่บังคับที่ `requireShopForWrite()` (`src/lib/shop-context.ts`):
- ไม่ส่ง `shopId` → ร้านที่ active (พฤติกรรมเดิมทุกประการ)
- ส่งมาแล้วเข้าไม่ถึง → **403 `SHOP_FORBIDDEN` ห้าม fallback ไปร้านที่ active เด็ดขาด** (ต่างจาก `requireActiveShop` ที่ถอยไป Personal ได้ — ที่นั่นการถอยคือ "พาผู้ใช้ไปที่ที่ใช้งานได้" ที่นี่คือ "เขียนข้อมูลลงร้านที่ผู้ใช้ไม่ได้ตั้งใจ" ซึ่งย้อนไม่ได้)
- POST ที่แนบ `conversationId` มาด้วย: เธรดนั้นเป็นของอีกร้าน → **409 `DRAFT_SHOP_MISMATCH`** (AC-06-6); ไม่พบเธรดเลย (ถูกลบ/ไม่มีสิทธิ์) → สร้างต่อได้โดยไม่ผูกลูกค้า = พฤติกรรมเดิม

### 7.6 SMS Code (Public)

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/o/sms/[code]` | Guest | **ตรวจ (ไม่เผา)** โค้ด 12 ตัว → redirect `/o/{uuid}?sms={code}` (จอ guest โชว์ปุ่มยืนยันแบบไม่กรอกเบอร์); ใช้แล้ว/หมดอายุ → `/auth/sign-in?smsExpired=1` — rate-limit RC-1 10/15min/IP. การเผาเกิดที่ NextAuth provider `sms-link` (`POST /api/auth/callback/sms-link`) | `sms-code.service` (`peekSmsCode` / `consumeSmsCode`) |

### 7.7 Wallet (Seller)

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/wallet` | Seller | ดู balance + transactions (last 50) — shop derive จาก session | `wallet.service` |
| POST | `/api/wallet/topup` | Seller | สร้าง TopUpRequest + slip (฿100-฿100,000) | `topup.service` |
| GET | `/api/wallet/events` | Seller | poll TopUpRequest ที่ approved ยังไม่แจ้ง | — |
| POST | `/api/wallet/events` | Seller | ack `ids[]` ว่าแจ้ง seller แล้ว (mark `notifiedAt`) | — |

### 7.8 Verification

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/verification` | Buyer/Seller | ดู verification records ของตัวเอง | `verification.service` |
| POST | `/api/verification` | Buyer/Seller | ส่ง verification request + documents | `verification.service` |

### 7.9 Files

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| POST | `/api/uploads/ticket` | Buyer/Seller/Admin | ขอใบอนุญาตอัปโหลดตรงเข้า storage → `{ fileId, url, method, headers, ticket, maxSize }` (body: `purpose` CHAT\|IMAGE\|DOCUMENT, `name`, `size`, `mime?`, `conversationId?`) | `lib/storage` + `lib/upload-policy` |
| PUT | *(url จาก ticket)* | ลายเซ็น presigned ในลิงก์ | client ยิงไฟล์เข้า storage ตรง **ไม่ผ่าน function** (prod = Supabase S3; dev = `PUT /api/uploads/local/[...]` ที่ตรวจ HMAC claim) | — |
| POST | `/api/uploads/commit` | Buyer/Seller/Admin | ยืนยันไฟล์: อ่านขนาดจริงด้วย HEAD → ตรวจเพดาน/ชนิด/กฎช่องทาง → คืน `{ fileId, name, size, mime, kind }`; ไม่ผ่าน = **ลบไฟล์ทิ้ง** + 413/400 (body: `ticket`, `name`, `mime?`) | `lib/storage` + `lib/upload-ticket` |
| POST | `/api/upload` | Buyer/Seller/Admin | **legacy** อัปโหลดผ่าน body ของ function — เพดานจริง 4.5MB (Vercel) ไม่ใช่ 5MB ตามที่โค้ดเขียน; ไม่มีหน้าไหนในรีโปเรียกแล้ว (มีเทส `[blocker]` กัน) | `lib/storage.ts` |
| POST | `/api/chat/upload` | Buyer/Seller | **legacy** ไฟล์แนบแชทผ่าน body ของ function — เพดานจริง 4.5MB ไม่ใช่ 25MB | `lib/storage.ts` |
| GET | `/api/files/[fileId]` | ตามประเภทไฟล์ (ดูหมายเหตุ) | serve ไฟล์ — KYC/slip: auth-only; public image: ทุกคน | `lib/storage.ts` |

**หมายเหตุ `GET /api/files/[fileId]`:**
- Public image (product/avatar): ทุกคน เข้าถึงได้; `Cache-Control: public, max-age=86400`
- KYC document (`VerificationRecord.documents`): เจ้าของ หรือ admin เท่านั้น; `Cache-Control: private, no-cache`; ใช้ in-memory TTL cache (60s) แทน per-request scan
- TopUp slip (`TopUpRequest.slipFileId`): เจ้าของร้าน หรือ admin เท่านั้น
- Order payment slip (`Order.slipFileId`): เจ้าของร้าน หรือ admin เท่านั้น
- `?variant=thumb|lg` (00088 · 2026-10-31): รูปย่อ webp (ด้านยาว 480 / 1280 px จาก `IMAGE_VARIANTS`) **หลัง** ด่านสิทธิ์ของคีย์ต้นฉบับทุกชั้น · ใช้ variant ที่สร้างตอนอัปโหลดถ้ามี ไม่งั้นย่อสด **ไม่เก็บ** (`readImageVariant`) · Cache-Control เท่าต้นฉบับ · ค่าไม่รู้จัก/gif/pdf/ย่อแล้วใหญ่กว่า = ต้นฉบับ · ไม่ส่ง = พฤติกรรมเดิม

### 7.10 Public APIs

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/public/profile/[username]` | Guest | public profile summary สำหรับ `/u/{username}` | `user.service` |
| GET | `/api/public/reviews/[username]` | Guest | reviews ของ shop — `?take=10&skip=0` | `review.service` |

### 7.11 Badges (Buyer/Seller)

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/badges/[badgeId]/estimate` | Buyer/Seller | pace estimate วัน/rate เพื่อได้ badge | `badge.service` |
| GET | `/api/badges/[badgeId]/rarity` | Buyer/Seller | ความหายากของ badge (% ผู้ถือ) | `badge.service` |

### 7.12 Admin

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/admin/dashboard` | Admin | 8 metrics (ดู PRD §5) | — |
| GET | `/api/admin/users` | Admin | รายการ user + trust score + verification status | `user.service` |
| GET | `/api/admin/verifications` | Admin | คิว verification PENDING | `verification.service` |
| PATCH | `/api/admin/verifications/[id]` | Admin | approve/reject (self-review block ที่ service layer) | `verification.service` |
| GET | `/api/admin/orders` | Admin | รายการ order ทั้งหมด + filter status | `order.service` |
| GET | `/api/admin/badges` | Admin | รายการ badge ทั้งหมด + userCount | — |
| POST | `/api/admin/badges` | Admin | สร้าง badge (criteria validated) | — |
| PATCH | `/api/admin/badges` | Admin | แก้ badge (partial update) | — |
| POST | `/api/admin/badges/upload` | Admin | อัปโหลดรูป badge (PNG/WebP/JPEG ≤256 KB, ห้าม SVG) | — |
| GET | `/api/admin/topups` | Admin | คิว TopUpRequest PENDING | `topup.service` |
| POST | `/api/admin/topups/[id]/approve` | Admin | approve — RC-7 self-block ที่ route | `topup.service` |
| POST | `/api/admin/topups/[id]/reject` | Admin | reject + reason (≤500 chars) | `topup.service` |

### 7.13 Expenses & Cost — กำไรขาดทุน (feature 00016)

> 🛑 ทั้งหมวดนี้ **เปิดฟรีทุกร้านตั้งแต่ 2026-08-07** (D-EXT-1) — เดิมต้องมี Business Package ที่ ACTIVE
> gate ที่ยังเหลือคือ **สิทธิ์คน** เท่านั้น: **เจ้าของเท่านั้น (F1-F3) ตั้งแต่ 00071 P1** — ผู้ดูแล (ShopMember ADMIN) ได้ `403 { error: 'FORBIDDEN_ROLE' }` ทุก endpoint ในตารางนี้ (ยกเว้นแถว members/transfer ที่เป็นของ 00012) · ธง `Shop.staffCanViewFinance` **ไม่ถูกอ่านแล้ว** (ประวัติ: default `true` ตั้งแต่ 2026-08-08, migration `20260808220000`)
> จุดตัดสินสิทธิ์เดียวของทั้งหมวด = `resolveExpenseAccess()` (`src/services/expense-access.service.ts`) คืน `GRANTED` / `NO_SHOP` / `STAFF_NOT_ALLOWED` (ค่าหลังคือ "ไม่ใช่เจ้าของ" — ชื่อคงเดิม)

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| POST | `/api/expenses` | Seller (`GRANTED`) | บันทึกค่าใช้จ่าย | `expense.service` |
| GET | `/api/expenses` | Seller (`GRANTED`) | รายการค่าใช้จ่าย | `expense.service` |
| PATCH | `/api/expenses/[id]` | Seller (`GRANTED`) | แก้ค่าใช้จ่าย | `expense.service` |
| DELETE | `/api/expenses/[id]` | Seller (`GRANTED`) | ลบค่าใช้จ่าย | `expense.service` |
| GET | `/api/expenses/report` | Seller (`GRANTED`) | รายงาน P&L + `expenses[]` + `prevNetProfit` + **`coverage{soldItemCount,uncostedItemCount}`** (feature 00067 · additive) | `pnl.service` · `cost-coverage.service` |
| ~~PATCH~~ | ~~`/api/business/shops/[shopId]/finance-visibility`~~ | — | 🛑 **ลบแล้ว (00071 P1)** — ไม่มีไฟล์ route (ตอบ 404 ตามปกติของ Next ไม่ใช่ 410) · สวิตช์ในหน้าสมาชิกถอดแล้ว | — |
| PATCH | `/api/business/shops/[shopId]/members/[memberId]` | เจ้าของ (หลัก/ร่วม) | **ส่วนขยาย 00012 (2026-10-05)** — `{ role: 'OWNER'\|'ADMIN' }` แตะเจ้าของหลัก (`Shop.userId`) ไม่ได้ · **00071 P2 ✅:** body `{ role?, roles?: StaffRole[] }` → `200 { role, roles }` · ผู้ไม่ใช่เจ้าของ `403 NOT_OWNER` · `400 INVALID_INPUT`/`INVALID_ROLES`/`BILLING_NOT_AVAILABLE` — ดู §7.27 | `shop-member.service` |
| DELETE | `/api/business/shops/[shopId]/members/[memberId]` | เจ้าของ (หลัก/ร่วม) | ลบผู้ดูแล/เจ้าของร่วม — ห้ามลบเจ้าของหลักและตัวเอง (เดิม: เจ้าของหลักลบได้แค่ ADMIN) | `shop-member.service` |
| POST | `/api/business/shops/[shopId]/transfer` | **เจ้าของหลักเท่านั้น** | `{ memberId }` โอน `Shop.userId` · ผู้รับต้องมีแพ็กเกจ ACTIVE ที่ร้าน/สมาชิกไม่เกินโควตา · เจ้าของเดิมคง role OWNER | `shop-member.service` |

> 🛑 **ส่วนขยาย 00012 (2026-10-05): "OWNER" มีสองความหมายแล้ว** — `ShopMember.role='OWNER'` = เจ้าของ (หลายคนได้, สิทธิ์จัดการร้าน/ทีม) · `Shop.userId` = **เจ้าของหลัก** (คนเดียว, แพ็กเกจของเขากำหนดโควตา, L1 ของร้านตาม FR-2.7) — **เปลี่ยนได้ผ่านการโอน** ไม่ใช่ owner-at-creation อีกต่อไป. คำถามเรื่องเงิน ("ร้านที่ฉันจ่าย", โควตาจำนวนร้าน, ปุ่มจัดการแพ็กเกจ) ต้องใช้ `Shop.userId` ห้ามใช้ `role`. โควตาแอดมินนับ **ทุกคนยกเว้นเจ้าของหลัก** (`staffCountWhere()` ใน `src/lib/shop-member-rules.ts`). เอกสาร: `docs/20 - Features/00012 - Shop Staff Invite Links/EXTENSIONS-2026-10-05-member-roles.md`
| GET | `/api/seller/sales-series` | Seller | ยอดขายรายวัน + field การเงินเมื่อ `GRANTED` | `dashboard.service` |
| GET | `/api/seller/finance-chart` | F1 (เจ้าของ) · ร้านบริการ (อื่น 404) | **00073 เฟส B** กราฟการเงินรายช่อง `?range=MONTH\|M3\|M6\|M12\|YEAR&year&month[&advance=1]` → buckets {sales, received, outstanding, unrecorded, jobs, cost, expense} + totals (เท่า P&L) + มัดจำล่วงหน้า | `finance-chart.service` |
| GET/PATCH | `/api/shops/current/report-settings` | F1 (เจ้าของ) · ร้านบริการ (อื่น 403) | **00073 เฟส B** อ่าน/บันทึกตั้งค่ารายงาน (PATCH ส่งเฉพาะช่องที่เปลี่ยน · `UpdateReportSettingsSchema`) | `report-settings.service` |
| GET/PUT | `/api/shops/current/variable-costs` | F1 (เจ้าของ) · ทุกประเภทร้าน | **00096 P2** อ่าน/บันทึกต้นทุนต่อออเดอร์ (PUT ครบ 4 ช่อง · `VariableCostSchema`) | `variable-cost.service` |
| GET | `/api/seller/service-report` | F1 (เจ้าของ) · ร้านบริการ (อื่น 404) | **00078** ข้อมูลรายงานหนึ่งช่วง `?mode=daily\|monthly&year[&month]` → `ServiceReportData` (ปิดงานแล้ว/ยังไม่ปิดงาน/จำนวนงาน/ต้นทุน/ค่าใช้จ่ายรายช่อง + ยอดช่วงก่อนถึงวันเดียวกัน + 14 วันล่าสุด) — ดู §7.29 | `service-report.service` |
| GET | `/api/seller/service-report/day` | F1 (เจ้าของ) · ร้านบริการ (อื่น 404) | **00078** บิลของวัน `?date=YYYY-MM-DD` (ต้องเป็นวันที่มีจริง) → `{ bills[] }` ผลรวม = ยอดแถววันนั้น — ดู §7.29 | `service-report.service` |
| GET | `/api/seller/portfolio-series` | Seller (บริบท Personal) | **00069** ยอดรวมทุกร้าน BUSINESS ที่ผู้ใช้เป็น OWNER และจ่ายแล้ว + แท่งซ้อนตามร้าน + ตารางเทียบ (ยอดขาย = `getSalesSeries.total` · กำไร = `getPnlReport`) · 403 เมื่อร้านที่เลือกอยู่ไม่ใช่ Personal | `business-overview.service` |

**🛑 COGS ใน `sales-series` มี 2 ชุด และจะไม่มีวันเท่ากัน (HR16 — วางติดกันใน `dashboard.service.ts`):**

| field | นับต้นทุนของออเดอร์ชุดไหน | คู่กับ | ใครใช้ |
|---|---|---|---|
| `cogsValues` / `totalCogs` | **ทุกใบ** ใน bucket (รวมใบรอยืนยัน) | `values` (ยอดขาย) | ชีต "ยอดขายและกำไร" (`SalesChartSheet`) |
| `cogsConfirmedValues` | เฉพาะใบที่ผ่าน `revenueOrderWhere` | `confirmedValues` | `netProfitValues` — สูตรเดียวกับการ์ด P&L / `/expenses` |

หยิบผิดชุด = คอลัมน์บนหน้าจอลบกันแล้วไม่ลงตัว (ตัวตั้งกับตัวลบมาจากออเดอร์คนละชุด)

**สูตรกำไรบนชีต "ยอดขายและกำไร" (2026-08-08, user เคาะ):** `ยอดขาย − (ต้นทุนสินค้า + ค่าใช้จ่าย)`
— **ตั้งใจให้ต่างจาก `netProfit` ของ `pnl.service`** ซึ่งลบออกจาก "ยอดที่ยืนยันแล้ว" ไม่ใช่ "ยอดขายทั้งหมด"
สองหน้าจึงให้ตัวเลขไม่เท่ากันเมื่อร้านมีใบรอยืนยันค้างอยู่ · invariant ของชีต: ทุกแถวในตารางบวกกันต้องเท่ากับเลขใหญ่ด้านบนเป๊ะ

**สูตร P&L (`pnl.service.ts` — SSOT ห้ามคิดใหม่ที่อื่น):**
`Revenue − COGS = กำไรขั้นต้น` → `− ค่าใช้จ่าย = กำไรสุทธิ`
- Revenue/COGS นับเฉพาะออเดอร์ที่ผ่าน `revenueOrderWhere` (`src/lib/order-revenue.ts`) — **ห้ามเขียน `status: 'CONFIRMED'` เองซ้ำ**
- **feature 00085 — ใบที่ร้านปิดพัสดุแบบ "ไม่นับ" ไม่เป็นยอดขาย:** `revenueOrderWhere` ขึ้นต้นด้วย `parcelCloseNotExcludedWhere` = `NOT { shipments.some({...ACTIVE_FORWARD_SHIPMENT, problemCloseExcludesRevenue:true}) }` (ทับ `status='CONFIRMED'` ด้วย) ⇒ `revenueWindowWhere` · `soldItemsWindowWhere`/สินค้าขายดี · P&L · cost-coverage ได้ผลตาม · ฉบับในหน่วยความจำ `countsAsRevenue` ต้องให้ผลตรงกัน (ฟิลด์ `shipments[].problemCloseExcludesRevenue` **บังคับ** ใน type — ลืม select = tsc แดง) · `countsAsSoldFor` (ร้านไม่ใช่บริการ) = `CONFIRMED ∧ ¬excludedFromRevenueByParcelClose`
  - ไม่นับ (`excludes=true`): ผล A ทุกกรณี · ผล B + COD · ผล B + โอน + ร้านตอบ "คืนเงินแล้ว"
  - **นับ (`excludes=false`): ผล B + โอน + ไม่คืนเงิน** — `carrierStatus='issue'` ไม่อยู่ใน `REVENUE_CARRIER_STATUSES` จึงมีสาขา OR เพิ่มใน `revenueOrderWhere` / `countsAsRevenue`: `status='SHIPPED' ∧ shipments.some({ACTIVE_FORWARD, problemCloseExcludesRevenue:false})` (ใบ `CONFIRMED` นับอยู่แล้ว)
  - ใบ `excludes=null` (ไม่เคยปิด/เลิกปิด) = พฤติกรรมเดิมทุกประการ
  - ค่าส่งขาไปของใบ "ไม่นับ" **ยังเป็นต้นทุนร้าน** (ตัวอย่างบังคับ: COD 360 · ค่าส่ง 30 · codFee 7.70 · ผล A ⇒ ยอด 0 · ต้นทุนสินค้า 0 · ค่าส่ง 30 ⇒ ออเดอร์ −30) แต่ `resolveOutboundShippingCost` รับ `dropCodFee: boolean` **บังคับ** — ใบไม่นับส่ง `true` ⇒ ไม่บวก `codFee` · ไม่นับเป็นต้นทุนสินค้าสูญหายและไม่รวมเงินเคลมขนส่ง
- `OrderItem.cost == null` ถูก **ข้าม** ไม่ใช่นับเป็น 0 → COGS ต่ำกว่าจริง กำไรที่ได้เป็น**เพดานบน** จึงต้องมีธง `hasMissingCost` กำกับบนหน้าจอเสมอ

**กำไรรายออเดอร์ (2026-08-07):** คำนวณใน RSC ของ `/orders/[token]` **ไม่มี endpoint แยก** (จุดบังคับสิทธิ์จุดเดียว) — ต้องส่ง `null` ออกจาก server เมื่อไม่ `GRANTED` ห้ามคำนวณแล้วซ่อนที่ client

**CSV ต้นทุน (Inventory Add-on):** `POST /api/inventory/csv/import` + `GET /api/inventory/csv/export` รับ/คืนคอลัมน์ `cost` — cell ว่าง = ไม่แตะค่าเดิม, `0` = ตั้งศูนย์จริง. gate ของสองเส้นนี้คือ `isProActive` + `requireOnlineSalesVertical` (**คนละ subscription จาก Business Package — D-EXT-1 ไม่ถอด**) และครอบเฉพาะสินค้า `PHYSICAL` + `isActive`

### 7.14 Chat (`/api/chat/**`) — ขอบเขตร้าน

รายการ endpoint เต็มอยู่ที่ feature docs (00011/00018/00019/00023/00029/00037) — ที่นี่บันทึกเฉพาะ **กติกาขอบเขต** ที่ทุก endpoint ในกลุ่มนี้ต้องรักษา เพราะเป็นเรื่องความปลอดภัยข้ามฟีเจอร์:

| กติกา | รายละเอียด |
|-------|-----------|
| SSOT ของขอบเขต | `resolveChatScope()` (`src/lib/chat-scope.ts`) เท่านั้น — 🛑 **ห้ามไฟล์ใต้ `src/app/api/chat/**` และ `src/app/(paces)/seller/(chat)/**` เรียก `resolveActiveShopContext`/`requireActiveShop` ตรง ๆ** (ยกเว้น `api/channels/**` = ตั้งค่าเพจ ต้องอยู่ในบริบทร้านเดียวโดยตั้งใจ) |
| ขอบเขตมาจาก server | ห้ามรับรายชื่อร้านจาก client; `?shopId=` เป็น **ตัวกรองภายในขอบเขต** ต้องผ่าน `intersectScopedShopIds()` / `resolveScopedShopId()` เสมอ |
| นอกขอบเขต = ไม่มีอยู่ | คืนผลว่างหรือ 404 **ไม่ใช่ 403** (403 ยืนยันว่าทรัพยากรนั้นมีจริง) |
| งานที่ผูกกับเธรด | ใช้ `resolveConversationShopId()` แล้วอ่านทุกอย่างจาก `conversation.shopId` — ไม่ใช่ `activeShopId` (ตั้งแต่ feature 00037 สองค่านี้ไม่ใช่สิ่งเดียวกัน) |
| `DISTINCT ON` ที่เกี่ยวกับ `Customer` | ต้องมี `shopId` เป็นคีย์แรกเสมอ — `Customer` เป็นตารางระดับทั้งระบบ (`phone @unique`) ลูกค้าคนเดียวมีออเดอร์หลายร้านได้ |
| ฟิลด์นัด (feature 00024, เพิ่ม 2026-08-08) | `GET /api/chat/conversations/[id]/orders` (service `getOrdersByCustomer`) คืน `serviceStart`/`serviceEnd`/`appointmentStatus`/`depositAmount` เพิ่มเข้ามา — ต้อง sync กับ select ของ `inbox/[conversationId]/page.tsx` เสมอ (ดู §6.2 Order) |
| ไฟล์แนบขาออก (แก้ 2026-08-11) | `checkChannelSupport()` (`src/lib/chat-attachment.ts`) เป็น **SSOT เดียว** ที่ตอบว่า "ไฟล์นี้ส่งช่องทางนี้ได้ไหม" — ผู้เรียกทั้ง 4 จุด (`/api/uploads/ticket`, `/api/uploads/commit`, `/api/chat/upload` legacy, route ส่งข้อความ) ต้องผ่านตัวนี้ 🛑 บล็อกท้ายฟังก์ชันต้อง **fail-closed** ห้ามเป็น fall-through ของช่องทางใดช่องทางหนึ่ง (ของเดิมตกไปใช้กฎ Instagram เงียบ ๆ) · 🛑 `ATTACHMENT_CHANNELS` คือ deny-list ที่ **ไม่มีกลไกทวงคืน** — เคยปิด LINE ค้างไว้ 8 วันหลัง S-8 เสร็จ โดยมีเทสยืนยันสถานะที่ผิดให้เขียวตลอด |
| การ์ดในแชทขาออก (เพิ่ม 2026-08-11) | `type=PRODUCT`/`ORDER` ส่งออกช่องทางนอกได้แล้ว: **LINE = Flex** (`src/lib/line/flex-*.ts`) · **Messenger/IG = Generic Template** (`src/lib/meta/product-card.ts` → `sendTemplateMessage()`). 🛑 **ด่าน cross-shop (FR-CTX-07) เดิมอยู่ใน `chat.service.sendMessage()` ซึ่งครอบเฉพาะ DEEP** — เส้นทางช่องทางนอกวิ่งผ่าน `sendOutboundMessage` ที่ไม่ผ่าน `sendMessage` ต้องมีด่านของตัวเองที่ route (ใช้ helper จาก `product.service` ตัวเดียวกัน) · 🛑 **idempotent-guard (BR-CTX-02) ก็เป็นด่านที่ขาดหายไปด้วยเหตุผลเดียวกัน** (เพิ่มที่ route 2026-08-11) — เกณฑ์อยู่ที่ `isDuplicateProductSend()` (`src/lib/chat-product-resend.ts`, pure): ข้อความที่ **ติดกันย้อนจากล่าสุด** เป็น `PRODUCT` ที่มีชุด `productRefIds` ตรงกัน **ตามลำดับ** ครบทุกชุด → คืนแถวเดิม ไม่ยิงออกซ้ำ. ต้องไม่บล็อกเมื่อครั้งก่อน `deliveryStatus='FAILED'` (ยังไม่ถึงลูกค้า = ต้องกดใหม่ได้) และต้องไม่นับข้อความชนิดอื่น. เหตุผลที่ช่องทางนอกต้องการด่านนี้ *มากกว่า* DEEP: reply token ของ LINE ใช้ได้ครั้งเดียว (`replyTokenUsedAt`) การกดซ้ำจึงตกไปใช้ **push ที่นับโควตา = เงินร้านจริง** ขณะที่บน DEEP เสียแค่แถวซ้ำ · 🛑 `altText` (LINE) / `title`+`subtitle` (Meta) คือสิ่งเดียวที่ลูกค้าเห็นในรายการแชทและ notification — ห้ามว่าง และเพดาน Meta คือ title/subtitle 80 ตัวอักษร เกินแล้ว Meta ตัดเองแบบไม่บอก · รูปต้องแปลงเป็น **JPEG** ก่อนเสมอ (ทั้งสองแพลตฟอร์มรับแค่ JPEG/PNG แต่รูปสินค้าในระบบเป็น webp/gif ได้) แปลงไม่ผ่าน = **ส่งการ์ดแบบไม่มีรูป** ห้ามส่ง URL ไฟล์ต้นฉบับ (ลูกค้าจะเห็นกรอบว่าง) · กรอบรูปของ Meta ต้องเป็น **จัตุรัสตรงกับการ์ดในแอปผู้ขาย** เสมอ |
| การ์ดสรุปนัดหมาย (ส่วนขยาย 00024, เพิ่ม 2026-08-11) | `POST /api/chat/conversations/[id]/messages` รับ **`type="APPOINTMENT"`** (`+ orderRefToken, hiddenKeys[], closing`) — 🛑 **ที่ระดับ API เท่านั้น ฝั่งฐานข้อมูลยังเก็บเป็น `ChatMessage.type='ORDER'` + `orderRefToken` ตัวเดิม ไม่มีค่า enum ใหม่ ไม่มี migration** (`type` ใน request = "อยากให้ประกอบอะไร" ส่วน `ChatMessage.type` = "ของที่เก็บคือชนิดไหน" — precedent เดียวกับ `IMAGE_GRID`) · เนื้อหาและ**คำ**ทั้งหมดมาจาก `buildAppointmentSummary()` (`src/lib/appointment-summary.ts`, pure) ซึ่งเป็น SSOT เดียวกับที่ `OrderProgressBar` ใช้แสดงช่วงเวลานัด — ห้ามเขียนสูตรวันเวลาหรือคำว่า "มัดจำที่ตกลงไว้" ซ้ำที่อื่น (HR16) · ปลายทาง: LINE = `flex-appointment-card.ts` · Messenger/IG = `meta/appointment-card.ts` · Deep = การ์ดในระบบ · **`text` ส่งเสมอทุกกรณี** (ทางถอยของช่องทางที่ไม่รองรับการ์ด + เก็บลง `body` ให้ร้านค้นหาเจอ) · 🛑 การเก็บ `body` และคำใน `lastMessagePreview` (`[สรุปนัดหมาย]`) ต้องส่ง **`isAppointmentCard: true`** เข้า service เสมอ — `type='ORDER'` เปล่า ๆ จะได้ `body=null` + คำของออเดอร์ ซึ่งเป็นบั๊กที่ขึ้น prod ไปแล้วรอบหนึ่ง (แก้ 2026-08-12; ดู `value-fate-decided-at-write-site.md`) · ปุ่มบนการ์ดชี้ `/o/{token}` ซึ่งลูกค้ากด "ยืนยันนัด"/"ขอเลื่อนนัด" ได้ (เขียน `appointmentStatus`) · ด่าน fail-closed 6 ข้อ ดู `docs/20 - Features/00024 …/EXTENSIONS-2026-08-11.md` FR-APS-05 — ที่สำคัญคือ **`hiddenKeys` ห้ามมี `'when'`** และ **นัดที่ `COMPLETED`/`NO_SHOW` ส่งไม่ได้** |
| การ์ดคำขอชำระเงินของ Meta (feature 00018, สัญญาแก้ 2026-08-09) | `parseMetaOrderCard(body)` (`src/lib/meta-order-card.ts`, pure module) แปลงข้อความ `ChatMessage.body` ที่ Meta ส่งมา (`"[การ์ดจาก Facebook] ฿N order — <status>"` หรือรูปเก่าไม่มีคำนำหน้า/สถานะ) เป็น `{ amount, status: string \| null }` — `status` เป็นคำอังกฤษดิบของ Meta ห้ามแปลไทย/จำแนกสี, `null` = ไม่รู้สถานะ. ผู้เรียก: `ChatThread.tsx` (render `MetaOrderCardBubble`, ต้องเช็คก่อน `parseMetaSystemNotice` เสมอ — ทั้งสองจับคำนำหน้าเดียวกันได้), `channel-chat.service.ts` (preview รายการแชท ทั้งเส้น webhook และ backfill) — รายละเอียดเต็มดู `docs/20 - Features/00018 - Facebook Chat Integration/EXTENSIONS-2026-08-09.md` |
| คิวส่งข้อความขาออก (CR ของ 00018, ส่วนขยาย 2026-08-23) | `POST /api/chat/conversations/[id]/messages` **เฉพาะจากช่องพิมพ์ผู้ขาย** เปลี่ยนจากตอบ `200`+แถวที่ส่งแล้ว (`deliveryStatus='SENT'`+`externalMessageId`) → ตอบ **`202 Accepted`**+แถวที่เข้าคิว (`deliveryStatus='QUEUED'`, `externalMessageId=null`) ทันที (~50ms) — แถวถูก `INSERT` ลง DB **ก่อน**ตอบ client เสมอ (FR-OQ-01) แล้วยิงออกช่องทางเบื้องหลัง**ครั้งเดียว ไม่มี auto-retry** (FR-OQ-02) ผ่าน 3 ชั้น (`after()` → opportunistic sweep ตอน webhook/เปิดเธรด → cron ทุก 1 นาทีเป็นตัวการันตี) 🛑 **แถวที่ถูก claim แล้ว (`sendLockedAt` ไม่ null) ห้าม claim ซ้ำเด็ดขาด** (FR-OQ-03) — claim ค้างเกิน 3 นาทีปิดเป็น `FAILED` พร้อม `failureReason`="ไม่แน่ใจว่าส่งออกไปหรือยัง — เปิดดูในแชทก่อนกดส่งใหม่" (FR-OQ-04) · ล้มแล้วต้องกด "ลองใหม่" เอง = POST ใบใหม่ ไม่ใช่ปลุกแถวเดิม · `partialError` ของ `IMAGE_GRID` **หายไปจาก response** — สถานะย้ายไปอยู่รายแถวแทน (FR-OQ-05, FR-OQ-06) · ผู้เรียก `sendOutboundMessage` ที่เหลือ (`auto-reply-send.service.ts`, `line-rich-menu-reply.service.ts` — ยืนยันด้วย `grep -rn "sendOutboundMessage(" src/` 2026-08-23 หลัง fix round 1 พบว่าเดิมนับผิดเป็น 8 ที่) **ไม่เปลี่ยน** ยัง synchronous เหมือนเดิมทุกประการ — รายละเอียดเต็ม+FR-OQ-01..06+edge case 20 ข้อ ดู `docs/20 - Features/00018 …/EXTENSIONS-2026-08-23-outbound-queue.md` |
| delta ของ `GET /api/chat/conversations/[id]/messages` (ส่วนขยาย 2026-09-14) | รับ `afterSeq` (int ≥0) และ/หรือ `afterUpdatedAt` (ISO timestamp) เพิ่มจากพารามิเตอร์เดิม (`cursor`/`take`) — มีอย่างน้อยหนึ่งตัว = โหมด delta: `WHERE` เป็น `OR` ของ `seq > afterSeq` กับ `updatedAt > afterUpdatedAt` (`src/lib/chat-delta-query.ts`), `take` ถูก cap ที่ `Math.min(take,100)` เสมอ, และ 🛑 **`nextCursor` เป็น `null` เสมอ** (delta ตอบ "มีอะไรเปลี่ยนตั้งแต่ watermark นี้" ไม่มีแนวคิดหน้าถัดไป ห้ามใช้ต่อเป็น cursor ของ pagination) · `afterSeq=0` เป็นค่าที่ถูกต้อง (ห้องยังไม่มีข้อความ) ต้องเช็คด้วย `!== undefined`. พารามิเตอร์ `sync=v.literal('1')` (ใหม่เช่นกัน) สั่งให้ backend ไล่เก็บข้อความที่ webhook ไม่ส่ง (`syncMissingMessagesFromMeta`) แม้คำขอเป็น delta — route trigger เมื่อ `!cursor && (!isDeltaRequest \|\| sync==='1')` เท่านั้น (ไม่ trigger ทุกรอบ poll) response ทุกโหมดมี `asOf` (ISO เวลาฝั่ง server ที่จับ **ก่อน** query ข้อความ — field เสริม) ให้ client ยก watermark แกน updatedAt ถึงค่านี้ ห้องที่เงียบจึง poll ได้ 0 แถว (`nextWatermarks()` ใน `src/lib/chat-message-store.ts`). ไม่ระบุพารามิเตอร์ใหม่ทั้งสามเลย = พฤติกรรมเดิมทุกประการ (ChatWidget ใช้ hook เดียวกันแต่ไม่แตะโค้ด delta) — รายละเอียด+rulings ที่เปลี่ยนพฤติกรรม (R1-R27) ดู `docs/20 - Features/00018 …/EXTENSIONS-2026-09-14.md` |

#### 7.14a คลังไฟล์ต่อลูกค้า (feature 00048)

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/chat/conversations/[id]/library` | Seller (`resolveConversationShopId`) | รายการไฟล์ในคลังของเธรดนี้ (keyset `?take=&cursorSentAt=&cursorId=`) + `total` จริง | `customer-file-library.service` |
| POST | `/api/chat/conversations/[id]/library` | เหมือนกัน | เก็บไฟล์เข้าคลัง — **รับแค่ `{ messageId }`** ค่าอื่นอ่านจากฐานฝั่ง server; idempotent (ชน `@@unique` → `created:false` ไม่ใช่ error) | เหมือนกัน |
| DELETE | `/api/chat/conversations/[id]/library?fileId=` | เหมือนกัน | เอาออกจากคลัง (hard delete, idempotent — ไม่มีแถวก็ตอบ 200 `removed:false`) | เหมือนกัน |
| PATCH | `/api/chat/conversations/[id]/library` | เหมือนกัน | แก้ `fileName`/`note` ของไฟล์ในคลัง | เหมือนกัน |
| POST | `/api/chat/conversations/[id]/thread-control` | Seller (`resolveOutboundContext` → `canAccessShop`) | ขอสิทธิ์คุมเธรดคืนจากเอเจนต์ AI ของ Meta (เฉพาะ `MESSENGER`/`INSTAGRAM`) — body ว่าง, คืน `{ outcome: 'TAKEN' \| 'REQUESTED' \| 'FAILED', reason?, message? }` | `channel-chat.service::claimConversationControl` → `facebook/graph::claimThreadControl` |

> 🛑 **`thread-control` ไม่รับ `pageId`/PSID จาก client** — resolve จาก `conversationId` ฝั่ง server
> ล้วน (รับจาก client = ช่องยิงคำสั่ง handover ใส่เพจร้านอื่น) · **`outcome` มีสามค่าและต้องเดินทาง
> ถึงหน้าจอครบ ห้ามยุบเป็น boolean**: `REQUESTED` แปลว่า "ส่งคำขอไปแล้ว ยังไม่รู้ว่าจะได้สิทธิ์ไหม"
> ซึ่งไม่ใช่ทั้งสำเร็จและล้มเหลว (Meta ตอบ `success:true` ให้ *คำขอ* ไม่ใช่ให้ *สิทธิ์*) — การยุบรวม
> คือการสร้างคำสัญญาที่ระบบทำตามไม่ได้ ซึ่งเป็นบั๊กที่ endpoint นี้ถูกเขียนขึ้นมาแก้พอดี
> (ดู `docs/20 - Features/00018 …/EXTENSIONS-2026-08-26-thread-control-api.md`)

| GET | `/api/channels/[channelId]/ice-breakers` | Seller (`canAccessShop`) | คำถามแนะนำก่อนเริ่มแชทของช่องทางนั้น เรียงตามที่ลูกค้าเห็น | `channel-chat.service::listIceBreakers` |
| PUT | `/api/channels/[channelId]/ice-breakers` | เหมือนกัน + เฉพาะ `MESSENGER`/`INSTAGRAM` ที่ `status='ACTIVE'` | แทนที่ทั้งชุด (≤4 ข้อ) แล้วยิงไปตั้งที่ Meta — **`items: []` = ลบทั้งชุด** | `channel-chat.service::saveIceBreakers` → `facebook/graph::setIceBreakers` |

> 🛑 **ไม่มี POST/DELETE รายข้อโดยตั้งใจ** — Meta ไม่มี partial update (ส่ง `ice_breakers` ไปคือ
> แทนที่ทั้งก้อน) ถ้าเปิด API รายข้อ สถานะสองฝั่งจะเพี้ยนกันทันทีที่ผู้ขายลบข้อกลาง ๆ ออก
> 🛑 **ยิง Meta ก่อน สำเร็จแล้วจึงเขียน DB** — Meta คือสิ่งที่ลูกค้าเห็นจริง ฐานเราเป็นแค่ที่เก็บ
> *คำตอบ* ⇒ ลำดับนี้ทำให้ "Meta ปฏิเสธ" = ไม่มีอะไรเปลี่ยนทั้งสองฝั่ง · ลำดับกลับด้านจะทำให้ฐาน
> มีชุดใหม่ทั้งที่ลูกค้ายังเห็นชุดเก่า แล้วหน้าจอรายงานว่า "ลูกค้าเห็นอยู่" ซึ่งไม่จริง (ย้อนไม่ได้
> เพราะทรานแซกชันปิดไปแล้ว) — ที่ทำได้เพราะ `payload` ประกอบจาก **(ช่องทาง, ลำดับ)** ไม่ใช่ id ของแถว
> 🛑 **`payload` ระบุช่องทางมาเอง และมาจากภายนอกล้วน** ⇒ `answerIceBreaker()` ต้องเทียบกับเพจที่
> webhook มาจากจริง **ก่อน** เอาไปค้นฐานเสมอ ไม่งั้นใครเดา payload ได้ก็สั่งให้เราส่งคำตอบของร้านอื่นได้
> (ดู `docs/20 - Features/00018 …/EXTENSIONS-2026-08-27-ice-breakers.md`)

> 🛑 **POST ห้ามรับ `fileId`/`kind`/`sentAt` จาก client** — ค่าที่ตัดสิน "เก็บอะไร" ต้องอ่านจาก
> `ChatMessage` ฝั่ง server เสมอ (รับจาก client = เปิดช่องยัดไฟล์ของร้านอื่นเข้าคลังตัวเอง
> และทำให้ลำดับในคลังเป็นค่าที่หน้าจอแต่งได้)
> 🛑 **`sentAt` = `ChatMessage.createdAt` ไม่ใช่ `now()`** — เป็นคีย์เรียงลำดับของคลัง (BR-CFL-12)
> 🛑 เกณฑ์ "เก็บได้ไหม" อยู่ที่ `isLibraryEligible()` (`src/lib/customer-file-library.ts`) ที่เดียว —
> สติกเกอร์ถูกเก็บเป็น `type='IMAGE'` เหมือนรูปทุกประการ แยกได้จาก `rawMessage.payload.kind`
> เท่านั้น และ `rawMessage` ถูก **omit เป็นค่าตั้งต้นของ Prisma client** ⇒ ต้องขอใน `select`
> ไม่งั้นสติกเกอร์หลุดเข้าคลังเงียบ ๆ โดย `tsc`/build ผ่านหมด

### 7.15 Comment Auto-Reply (feature 00038)

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| PATCH | `/api/shops/comment-reply/config` | Seller (canAccessShop) | บันทึกสวิตช์/ข้อความของเพจเดียว — เปิดสวิตช์โดยข้อความว่างไม่ได้; เพจ `TOKEN_INVALID` เปิดสวิตช์ไม่ได้ (409) | `comment-auto-reply.service` |
| GET | `/api/shops/comment-reply/logs` | Seller (canAccessShop) | ประวัติการตอบ/ข้าม แบ่งหน้า (`?shopChannelId=&cursor=&take=`) | `comment-auto-reply.service` |
| POST | `/api/chat/comments/[commentId]/private-reply` | Seller (canAccessShop ผ่าน comment→post→channel→shop) | ปุ่มแมนนวล "ทักแชท" — ใช้ได้เสมอไม่ขึ้นกับสวิตช์อัตโนมัติ; กันซ้ำด้วย partial unique index ระดับคอมเมนต์ (409 `ALREADY_SENT`/`WINDOW_EXPIRED`) | `comment-private-reply.service` |
| POST | `/api/chat/comments/resolve-expired` | Seller (canAccessShop ผ่าน `resolveChatScope`) | **ส่วนขยาย 2026-08-19** — "ทำเครื่องหมายทั้งหมด" ของแท็บ "หมดอายุ". 🛑 **ไม่มีพารามิเตอร์ `state`** เกณฑ์เขียนตายใน `resolveAllExpiredComments()` — เปิดให้ส่งได้เมื่อไหร่ คำขอเดียวจะล้างคิวงานจริงทั้งกอง (BR-CR-R10) · ขอบเขต `channelId`/`provider` ต้องตรงกับ `/list` เป๊ะ | `page-comment.service::resolveAllExpiredComments` |
| POST/DELETE | `/api/chat/comments/[commentId]/resolve` | Seller (canAccessShop ผ่าน comment→post→channel→shop) | **ส่วนขยาย 2026-08-19** — ทำเครื่องหมาย/เลิกทำเครื่องหมายว่า "จัดการแล้ว" เอาคอมเมนต์ที่ตอบไม่ได้แล้วออกจากคิว. 🛑 `reason` hardcode `MANUAL` **ไม่รับจาก body** — `ALREADY_REPLIED_EXTERNALLY` เป็นข้อเท็จจริงที่มาจาก Meta เท่านั้น (BR-CR-R7) · `DELETE` idempotent | `page-comment.service::setCommentResolved` |

> ไม่มี `GET /api/shops/comment-reply/config` — ค่าตั้งต้นของสวิตช์+ข้อความทุกเพจอ่านผ่าน RSC +
> prisma ตรงที่ `settings/comment-reply/page.tsx` (ไม่ self-fetch API ของตัวเอง) ถอด handler
> GET ออกแล้ว (YAGNI, Task 11 — ไม่มี client เรียกเลย)

> รายละเอียดเต็ม (error code ครบ, sequence diagram): `docs/20 - Features/00038 - Comment Auto-Reply/API.md`

> 🛑 หมวดนี้อยู่ใต้กติกาขอบเขตของ §7.14 ด้วย — `/api/chat/comments/[commentId]/private-reply`
> ต้อง resolve ร้านจาก `comment → post → channel → shop` ไม่ใช่จาก `activeShopId`
> (ตั้งแต่ feature 00037 สองค่านี้ไม่ใช่สิ่งเดียวกัน)

### 7.16 ความทนของการเชื่อมช่องทาง (`/api/channels/**`) — ส่วนขยาย 00025 2026-08-12

รายละเอียดอยู่ที่ `docs/20 - Features/00025 …/EXTENSIONS-2026-08-12-connection-health.md` — ที่นี่บันทึกเฉพาะกติกาที่ **ข้ามฟีเจอร์** และผิดแล้วไม่มี gate ไหนจับได้:

| กติกา | เหตุผล |
|---|---|
| webhook ต้องตอบ **HTTP 200 ทุกกรณี** รวมลายเซ็นไม่ผ่าน/หา `destination` ไม่เจอ | BR-LINE-05/06 · เปลี่ยนเป็น 4xx = LINE ไล่ retry คำขอที่ยังไงก็ไม่ผ่าน |
| ⇒ จึงต้อง **บันทึกความล้มเหลวลงแถว** (`lineInboundFailCount` ฯลฯ) ทั้ง **2 เส้นทาง** | จับแค่ลายเซ็นคือกั้น operand เดียวของกฎ OR — อีกเส้นเงียบเท่ากัน |
| ปุ่มตรวจสุขภาพ **ห้ามเชื่อ `success` ของ `webhook/test`** ต้องอ่านตัวนับของเราเองเป็นจังหวะที่สอง | `webhook/test` รายงาน HTTP status ที่เราตอบ ซึ่งเป็น 200 เสมอ ⇒ เขียวหลอก |
| `lineTokenExpiresAt` **ห้ามอ่านในเส้นทางส่งข้อความ** | เป็นภาพนิ่ง ณ เวลาที่เขียน — ร้าน revoke เมื่อไหร่ก็ได้ ตัวตัดสินจริงคือผลตอบจาก LINE ตอนยิง (`stored-flag-vs-owner-truth.md`) |
| สถานะการ์ดช่องทางคำนวณจากฟังก์ชันบริสุทธิ์ตัวเดียว **สีเขียว = ผ่านทุกด่าน** | เดิมขึ้นเขียว "เชื่อมแล้ว" ได้ทั้งที่ webhook ไม่เคยถูกตั้ง = ละเมิด Verified-Means-Green |
| บล็อกช่องพิมพ์ได้เฉพาะ `status='TOKEN_INVALID'` (ข้อเท็จจริงที่ LINE ปฏิเสธมาแล้ว) **ห้ามบล็อกจากการอนุมาน** | บทเรียน `viaStandby` 2026-08-09 — บล็อกผิด = พิมพ์ไม่ได้ทั้งที่กำลังคุยลูกค้า |
| ถอดช่องทาง LINE ต้องคืน rich menu ก่อน แต่ **คืนล้มก็ต้องถอดต่อจนจบ** | เมนูที่ตั้งผ่าน API ชนะเมนู OA Manager เงียบ ๆ ⇒ ไม่คืน = ร้านลบเองไม่ได้ตลอดกาล |
| push "ช่องทางหลุด" **ข้าม `ShopNotificationPref`** แต่ต้องกรองที่ชั้นที่แยกข่าวระบบออกจากข้อความลูกค้า | `pushToUsers()` เป็น primitive ที่ฝั่งผู้ซื้อใช้ร่วม — กรองผิดชั้นจะปิดของที่ไม่เกี่ยว |

> 🛑 **Known Gap (รับไว้โดยรู้ตัว 2026-08-12):** `POST /api/channels/line/connect` · `PATCH /api/channels/line/[channelId]` ·
> `POST /api/channels/facebook/confirm` · `DELETE /api/channels/[id]` **ไม่มีอันไหนอ่าน `role`/`locked`**
> จาก `resolveActiveShopContext()` ⇒ staff ระดับ ADMIN เปลี่ยน credential ได้เท่าเจ้าของ และร้านที่ถูก
> package lock ก็ยังจัดการช่องทางได้ · วันที่จะปิดต้องปิดทั้งกลุ่มพร้อมกัน ไม่ใช่เฉพาะ LINE

---

### 7.17 เงินที่ได้รับของออเดอร์ (`/api/orders/[token]/payments/**`) — feature 00050 2026-08-15

| Method | Path | หมายเหตุ |
|---|---|---|
| POST | `/api/orders/{token}/payments` | บันทึกรับเงิน 1 ก้อน · คืน `{ paymentId, money }` |
| GET | `/api/orders/{token}/payments` | ประวัติ (รวมแถวที่ยกเลิก — จอนี้เป็นของร้าน) |
| DELETE | `/api/orders/{token}/payments/{paymentId}` | soft void · บังคับส่ง `reason` |

🛑 **ไม่มี PATCH โดยเจตนา** — ดู §6.x

#### 7.17b `?shopId=` — กติกาที่ข้ามฟีเจอร์

endpoint ที่ถูกกดจาก **กล่องแชท** เชื่อ `activeShopId` ไม่ได้: เธรดของร้าน B เปิดได้ขณะ active
อยู่ร้าน A (BR-UNI-07) ⇒ query จะ scope ผิดร้านแล้ว "หาไม่เจอ" ⇒ ผู้ใช้ได้ปุ่มที่
**กดกี่ครั้งก็ไม่มีวันผ่าน** (คลาสเดียวกับบทเรียน iShip retry 2026-08-06)

`requireShopMember(opts?: { shopId?: string | null })` รับพารามิเตอร์นี้แล้ว (2026-08-15) —
**additive: ไม่ส่ง = พฤติกรรมเดิมทุกประการ** · ส่งมาแล้วไม่มีสิทธิ์ = **403 ห้ามถอยไปใช้ร้านที่ active**

route ที่รับ `?shopId=` แล้ว: `payments/**` (ใหม่) · `PATCH /api/orders/{token}/appointment` ·
`POST /api/orders/{token}/appointment/outcome` · `GET /api/shops/current/service-resources`

### 7.18 รายงานผลงานแอดมิน (`/api/seller/reports/agents/**`) — feature 00059 2026-08-26

| Method | Path | หมายเหตุ |
|---|---|---|
| GET | `/api/seller/reports/agents` | ภาพรวม + ตารางจัดอันดับ + ตัวเลือกของตัวกรอง |
| GET | `/api/seller/reports/agents/{agentId}` | ผลงานรายคน + แนวโน้มรายวัน |
| GET | `/api/seller/reports/agents/{agentId}/conversations` | บทสนทนาที่ประกอบเป็นตัวเลข (`agentId='all'` = ทุกเธรด) |

query ร่วม: `from` `to` (YYYY-MM-DD เวลาไทย) · `channel` · `source` (`ADS`/`SHORTLINK`/`DIRECT`) ·
`shopChannelId` · (เฉพาะ endpoint ที่สาม) `limit` `offset`

🛑 **อ่านอย่างเดียวทั้งหมด ไม่มี POST/PATCH/DELETE** และ **ไม่รับ `shopId` จาก query เด็ดขาด** —
ร้านมาจาก session เท่านั้น (ต่างจากกติกา `?shopId=` ใน §7.17b โดยตั้งใจ: รายงานไม่ได้ถูกกดจากกล่องแชท
และการเปิดช่องให้ระบุร้านในรายงาน = เปิดช่องอ่านตัวเลขข้ามร้านโดยไม่ได้อะไรกลับมา)

🛑 **สิทธิ์ตัดสินด้วย F1 (เจ้าของเท่านั้น) ตั้งแต่ 00071 P1 — ไม่อ่านธง `Shop.staffCanViewFinance` แล้ว** — `resolveAgentReportAccess()`
คืน `FULL` (เจ้าของ) / `SELF` (ผู้ที่ไม่ใช่เจ้าของทุกคน — เห็นเฉพาะของตัวเอง
และ **`revenue` เป็น `null` ทุกชั้นของ payload** (`redactAgentRevenue` ใน `src/lib/agent-revenue-redact.ts` เดิน response ทั้งก้อน) ไม่ใช่แค่ไม่ render) / `NO_SHOP`

ค่าตัวเลขทุกตัวเป็น `number | null` — **`null` = ไม่มีตัวอย่างให้คำนวณ ไม่ใช่ 0**
นิยามของทุกตัวชี้วัดอยู่ที่ `src/lib/agent-performance.ts` (SSOT) — ดู
`docs/20 - Features/00059 - Agent Performance Report/SRS.md` §3

### 7.19 แผนการตรวจสอบร้านค้า (`/api/seller/inspection/**`, `/api/inspector/**`, `/api/admin/inspection/**`) — feature 00060

> **สถานะ (อัปเดต 2026-09-05): route อยู่บนดิสก์จริงครบแล้ว 16 endpoint** (ร้าน 5 · ผู้ตรวจ 4 ·
> แอดมิน 7 — เอกสารต้นทางนับไว้ 15 เพราะรวม `/quota` ที่มีทั้ง GET และ PATCH เป็นรายการเดียว)
> · `src/proxy.ts` มี bucket rate-limit `inspector` เพดาน 120/นาที สำหรับ mutation ของ
> `/api/inspector/**` แล้ว
>
> **ไม่มี public endpoint โดยเจตนา** — หน้าโปรไฟล์สาธารณะ (`/u/[username]`, `/b/[slug]`) อ่านผ่าน
> RSC/service call ตรง ไม่ผ่าน HTTP endpoint (ลด attack surface + กัน scrape ทั้งไดเรกทอรี)
>
> **ทุก endpoint รับได้แค่ `fileId` ที่ commit แล้ว** ผ่าน `@/lib/upload-client` — ห้ามส่งไฟล์ผ่าน body
> (`docs/conventions/upload-body-size-limit.md`)

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/seller/inspection` | OWNER + ADMIN ร้าน (`vertical='LODGING'`) | สถานะแผน + ผลปัจจุบันรายข้อ + ไทม์ไลน์ + คิวรอผู้ตรวจ + สถานะโควตาเปิดรับ |
| POST | `/api/seller/inspection/subscribe` | OWNER | สมัครแผนครั้งแรก — จองโควตา + หักเครดิต + `InspectionTermsAcceptance` ในทรานแซกชันเดียว |
| POST | `/api/seller/inspection/upgrade` | OWNER | เลื่อนขึ้นขั้นที่สูงกว่า |
| POST | `/api/seller/inspection/cancel` | OWNER | แจ้งยกเลิก — มีผลสิ้นรอบบิล ไม่ใช่ทันที |
| POST | `/api/seller/inspection/documents` | OWNER | ผูก `fileId` เข้ากับข้อตรวจ (หลักฐานปิดที่ร้านส่งเองได้ 5 คีย์) |
| GET | `/api/inspector/rounds` | `isInspector=true` | คิวรอบตรวจที่ตนได้รับมอบหมาย — scope ด้วย `WHERE` |
| GET | `/api/inspector/rounds/[id]` | ผู้ตรวจเจ้าของรอบ | รายละเอียดรอบ + ข้อตรวจที่ต้องบันทึก |
| POST | `/api/inspector/rounds/[id]/results` | ผู้ตรวจเจ้าของรอบ | บันทึกผลรายข้อเป็นชุด (1-18 คีย์) + แนบหลักฐาน |
| POST | `/api/inspector/rounds/[id]/complete` | ผู้ตรวจเจ้าของรอบ | ปิดรอบ — ล็อกถาวร ต้องบันทึกผลครบทุกคีย์ก่อน |
| GET | `/api/admin/inspection/quota` | `isAdmin=true` | อ่านโควตารายเดือนต่อขั้น + ยอดที่ใช้ |
| PATCH | `/api/admin/inspection/quota` | `isAdmin=true` | ตั้ง/แก้เพดานโควตา |
| POST | `/api/admin/inspection/rounds` | `isAdmin=true` | สร้างรอบตรวจนอกกำหนด (ad-hoc) — ไม่ใช่เส้นทางหลัก (หลักคือ cron) |
| GET | `/api/admin/inspection/rounds` | `isAdmin=true` | คิวรอบตรวจทั้งระบบ เรียง/กรองด้วย `dueAt` + ตัวชี้วัดงานค้าง |
| POST | `/api/admin/inspection/rounds/[id]/assign` | `isAdmin=true` | มอบหมายผู้ตรวจให้รอบที่ cron สร้างไว้ — เส้นทางหลักของงานประจำวัน |
| POST | `/api/admin/inspection/fraud` | `isAdmin=true` | เส้นทางแยกเมื่อพบหลักฐานฉ้อโกง → ควบคู่ `scam-report.service` (`/check`) |

**ไม่มี `DELETE` สักตัวโดยตั้งใจ** — ประวัติรอบตรวจต้องอยู่ถาวรแม้ร้านลดขั้น/ยกเลิกแผน (ห้ามลบ)

**ผู้ตรวจ (`User.isInspector`) ห้ามเห็นข้อมูลการเงินทุกชนิดไม่ว่าร้านไหน** (ยอดเครดิต · ประวัติชำระ ·
`slipFileId` · ราคาแผน) — payload ของ `/api/inspector/**` ไม่มีฟิลด์การเงินสักตัว

**ไม่มี endpoint ตั้งค่า `User.isInspector`** ในสัญญาที่ล็อกแล้ว — ตั้งผ่าน DB โดยตรงเหมือน `isAdmin`
(เอกสาร `SRS.md` ต้นทางของ 00060 เคยระบุ `PATCH /api/admin/users/[id]/inspector` แต่ endpoint นั้น
ไม่อยู่ใน `API.md` ฉบับ 15-endpoint ที่ล็อกล่าสุด — ดูรายงานความไม่ตรงกันในสรุปการ sync รอบนี้)

**31 error code** — ดูฉบับเต็มที่ `API.md` §5 ของ 00060 (ยังไม่คัดลงที่นี่เพราะยาวเกินขอบเขต summary
ของไฟล์นี้ — ให้ dev เปิดเอกสารต้นทางตอน implement จริง)

### 7.20 Cron Jobs (Vercel Scheduled Functions — `vercel.json`)

> `docs/SRS.md` ไม่เคยมีหัวข้อรวมรายการ cron มาก่อน — สร้างขึ้นครั้งแรกพร้อมงาน 00060 กัน `vercel.json`
> เป็นที่เดียวที่รู้ว่าระบบมี cron อะไรบ้าง (ยืนยันด้วยการอ่าน `vercel.json` จริง 2026-08-29 — 10 ตัว)
> เวลาทั้งหมดเป็น **UTC** ตาม Vercel cron spec — เวลาไทย = UTC+7

| Path | Schedule (UTC) | เวลาไทย |
|---|---|---|
| `/api/cron/inventory-renewal` | `0 19 * * *` | 02:00 |
| `/api/cron/business-package-lifecycle` | `0 20 * * *` | 03:00 |
| `/api/cron/chat-response-metrics` | `0 21 * * *` | 04:00 |
| `/api/cron/auto-reply-sweeper` | `0 22 * * *` | 05:00 |
| `/api/cron/account-purge` | `0 23 * * *` | 06:00 |
| `/api/cron/auto-confirm-delivered` | `0 18 * * *` | 01:00 |
| `/api/cron/line-token-health` | `0 19 * * *` | 02:00 |
| `/api/cron/iship-status-sync` | `*/5 * * * *` | ทุก 5 นาที |
| `/api/cron/flash-status-sync` (feature 00084 — `vercel.json` ยืนยัน) | `*/5 * * * *` | ทุก 5 นาที · route แยกจาก iShip · throttle 15 นาที/ร้านด้วย `statusSyncedAt` ของแถว FLASH · `maxDuration` 120 · ร้านละ try/catch |
| `/api/cron/comment-attachment-repair` | `0 17 * * *` | 00:00 |
| `/api/cron/chat-outbox` | `* * * * *` | ทุกนาที |
| **`/api/cron/inspection-lifecycle`** (feature 00060 — **backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ**) | **`0 16 * * *`** | **23:00** |
| **`/api/cron/follow-up-reminders`** (feature 00066 — `vercel.json` ยืนยัน) | **`*/5 * * * *`** | **ทุก 5 นาที** |
| **`/api/cron/line-report-sweep`** (feature 00070 — `vercel.json` ยืนยัน) | **`*/30 * * * *`** | **ทุก 30 นาที** · cleanup รวมใน tick แรกหลัง 03:00 ไทย (= tick ที่ตกใน 03:00–03:29) ไม่เพิ่ม cron · **EXT-LINK:** ล้าง `LineReportSnapshot.payload` ที่หมดอายุ/กลุ่ม REMOVED ทุก tick (ไม่ผูก 03:00) — ผลคืน `snapshotsPurged` · ลบแถวโครงเก่า >30 วันใน cleanup 03:00 — ผลคืน `snapshotsDeleted` |
| **`/api/cron/meta-audience`** (feature 00092 — `vercel.json`) | **`*/5 * * * *`** | ทุก 5 นาที · `maxDuration` 60 · `sweepMetaAudience` (จองร้านด้วย `lockedAt` → เติมย้อนหลังถ้า `backfilledAt` ว่าง → สร้าง audience → ส่ง ADD/REMOVE ≤10,000/คำขอ) · ร้านหนึ่งล้มไม่บล็อกร้านอื่น · auth `Bearer ${CRON_SECRET}` (ว่าง = 401) · ผลคืน `{ok, connections, added, removed, stopped, retried}` |
| **`/api/cron/meta-capi`** (feature 00089 — `vercel.json` ยืนยัน) | **`* * * * *`** | **ทุกนาที** · route แยกจาก `chat-outbox` โดยตั้งใจ · `maxDuration` 60 · ลำดับ `sweepMetaCapi` (ส่งคิว ≤100 แถว) → `sweepCartAbandoned` (try/catch แยก) → `purgeOldMetaCapiEvents` (>180 วัน (ยกเลิกแล้ว 2026-11-14 — บันทึกการส่งเก็บถาวร ไม่ลบ)) · export เฉพาะ `GET` · auth `Bearer ${CRON_SECRET}` (ว่าง = 401) · ผลคืน `{ok, sent, failed, retried, stopped, skipped, cartAbandoned, purged}` |
| **`/api/cron/sales-follow-bot`** (feature 00095 — `vercel.json` ยืนยัน) | **`* * * * *`** | **ทุกนาที** · route แยกจาก `chat-outbox` โดยตั้งใจ (outbox คือตัวการันตีของแชททั้งระบบ ไม่ควรแบ่งงบ 60 วินาทีกับงานที่หนักกว่า) · `maxDuration` 60 · งบ tick 40 วินาที + sweep 5 วินาที (`TICK_BUDGET_MS`) · `runSalesFollowTick` ตามลำดับ: (0) กวาด `SalesFollowSend` ที่ค้าง `SENDING` >10 นาที (`SENDING_STALE_MS`) — ปิดตามฟองจริง หรือ `UNCERTAIN_SEND` (ไม่ยิงซ้ำ) → (1) ประเมิน+ส่ง run ที่ `ACTIVE` ≤50 run/รอบ (`EVALUATE_LIMIT`) → (2) แนบ run ใหม่ให้ห้องที่เข้าเงื่อนไข ≤200 ห้อง/รอบ (`ATTACH_ROOM_LIMIT` · ข้ามขั้นนี้ถ้างบหมดแล้ว) → (3) action ท้ายสุดของ run `DONE` ที่ลูกค้าไม่ตอบ ≤50/รอบ (`FINAL_ACTION_LIMIT` · ต่อขยาย 2026-11-16) · ส่งรอบแล้วเจอแอปอื่นคุมเธรด = ดึงสิทธิ์คืน `claimThreadControl` (ยกเว้น Meta AI) · ล้มทีละ run/ขั้น ไม่ throw · ผลคืน `{shops, swept, evaluated, stopped, held, sent, skipped, failed, attached, finalActed, finalSkipped, timedOut}` · auth `Bearer ${CRON_SECRET}` (ว่าง = 401) · export เฉพาะ `GET` |

**`/api/cron/inspection-lifecycle` (เมื่อ implement แล้ว) ทำ 4 งานในครั้งเดียว:** (1) ตัดเครดิตรอบ
30 วัน + จัดการ `canceledAt`/`graceUntil`/`status`/`lapsedReason` (2) รันข้อตรวจอัตโนมัติของขั้น 1
รายวัน (3) สร้างแถว `InspectionIntakeQuota` ของเดือนถัดไปแบบ upsert idempotent (4) สร้าง
`InspectionRound` ล่วงหน้าแบบยังไม่มอบหมายสำหรับข้อของขั้น 2-4 ที่ใกล้หมดอายุ — auth ต้องเทียบ
`Authorization: Bearer ${CRON_SECRET}` เต็มสตริง และ **reject ทันทีถ้า `CRON_SECRET` ว่าง**
(ห้ามปล่อยให้เทียบกับ `Bearer undefined` แล้วผ่าน) · ต้อง export ทั้ง `GET` (Vercel ยิง GET) และ
`POST` (manual trigger) ไม่งั้นได้ 405 และไม่เคยรันจริงโดยไม่มีอะไรฟ้อง

### 7.21 ใบเสร็จรับเงิน (feature 00065)

> เฉพาะร้าน `SERVICE_QUEUE` — เช็คซ้ำที่ server เสมอ (`NOT_SERVICE_SHOP`) ไม่ใช่แค่ซ่อน UI
> 🛑 **ไม่มี `GET /api/shops/receipt-profile`** — การ์ดตั้งค่าที่ `/shop` อ่าน `ShopReceiptProfile`
> ผ่าน RSC (`getReceiptProfile()` เรียกตรงจาก `shop/page.tsx`) ไม่ผ่าน HTTP

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| POST | `/api/orders/[token]/receipt` | `requireShopMember()` | ออกเลขใบเสร็จครั้งแรก หรือคืนเลขเดิมถ้าเคยออกแล้ว (idempotent) — ไม่มี body |
| POST | `/api/orders/[token]/receipt/buyer` | session ผู้ซื้อ + เจ้าของงาน (`buyerUserId` ใน WHERE) | **00073 FR-013** ลูกค้าเปิดใบเสร็จของงานตัวเอง — ได้เมื่อ `canBuyerViewReceipt` (ร้านบริการ · ปิดงานแล้ว · ไม่ใช่ `NO_SHOW` · ไม่ CANCELLED/RETURNED/DRAFTED · ค้าง 0) · ใบ/เลขเดียวกับฝั่งร้าน · ยังไม่เคยออก = ออกเลขให้ (`issuedByUserId` = ลูกค้า) · error `ORDER_NOT_FOUND`(404) `ORDER_NOT_ISSUABLE`(409) · หน้า `/o/[token]/receipt` (ต้นฉบับอย่างเดียว ไม่ออกเลขเอง) |
| PATCH | `/api/shops/receipt-profile` | `requireShopMember()` | บันทึกข้อมูลออกใบเสร็จของร้าน active — ช่องที่ไม่ส่งไม่เปลี่ยนค่าเดิม, ส่งค่าว่าง `""` = ล้างเป็น `null` |

error: `ORDER_NOT_FOUND`(404, scope `shopId` ใน `WHERE`) · `NOT_SERVICE_SHOP`(403) ·
`ORDER_NOT_ISSUABLE`(409, ออเดอร์ `CANCELLED`/`DRAFTED` ที่ไม่เคยออกใบมาก่อน) ·
`VALIDATION_ERROR`(400, เฉพาะ PATCH — envelope `{error, message}` **string เดี่ยว ไม่ใช่ `issues`
รายฟิลด์**) — ดู §8 `ReceiptErrorCode`

### 7.22 ติดตามลูกค้า (`/api/follow-ups/**`, `/api/chat/conversations/[id]/follow-ups`) — feature 00066

> เอกสารต้นทาง: `docs/20 - Features/00066 - Customer Follow-up Activities/` · ทุก response ตั้ง
> `Cache-Control: private, no-store` (`json()` ใน `src/app/api/follow-ups/_shared.ts`) · ตัวตนผ่าน `sessionUserId()` เท่านั้น (ไม่มี id = 401)
> · **ขอบเขตร้านมาจาก server เสมอ** — route ใต้ `/api/follow-ups/**` ใช้ `resolveChatScope()` (`requireScope`, resolve ไม่ได้ = 404
> ไม่ fallback ไป PERSONAL) · route ใต้ห้องใช้ `resolveConversationShopId()` (ร้านของห้อง ไม่ใช่ `activeShopId`) · ห้ามรับรายชื่อร้านจาก client

| Method | Path | Purpose | Body / Query | Response |
|---|---|---|---|---|
| GET | `/api/chat/conversations/[id]/follow-ups` | แผงห้อง — รายการของ cluster "ลูกค้าเดียวกัน" | — | `{ open[], recentDone[≤3], openCount, lateCount, expanded, truncated, assignees }` |
| POST | `/api/chat/conversations/[id]/follow-ups` | สร้างรายการ | `CreateFollowUpSchema` (§10.18) | **201** `{ item }` · ผู้รับผิดชอบไม่ส่ง = ผู้สร้าง |
| PATCH | `/api/follow-ups/[id]` | แก้ไข | `UpdateFollowUpSchema` | `{ item }` · แก้เวลา = re-arm การเตือน (ไม่แตะ `snoozeCount`) |
| DELETE | `/api/follow-ups/[id]` | ลบ (hard delete) | — | `{ ok: true }` · ไม่พบ = 404 (client ถือ 404 เป็นสำเร็จ) |
| POST | `/api/follow-ups/[id]/complete` | ปิดงาน | `CompleteFollowUpSchema` (body ว่างได้ = ข้าม `outcome`) | `{ item }` · ปิดซ้ำ = คืนแถวเดิม ไม่เขียนผู้ปิดทับ (idempotent) |
| POST | `/api/follow-ups/[id]/reopen` | เปิดกลับ | — | `{ item }` · ล้าง `doneAt`/`doneByUserId`/`outcome` · เปิดอยู่แล้ว = คืนเดิม |
| POST | `/api/follow-ups/[id]/outcome` | บันทึกผลลัพธ์ย้อนหลังให้รายการที่ปิดแล้ว (critique 2026-09-29: ทำแล้ว = ปิดทันที ผลเป็น optional) | `SetFollowUpOutcomeSchema` `{ outcome }` (ห้าม null) | `{ item }` · เขียนเฉพาะ `outcome` บนแถว DONE ไม่แตะ `doneAt`/`doneByUserId` · ยังเปิดอยู่ = 409 · ไม่พบ = 404 |
| POST | `/api/follow-ups/[id]/snooze` | เลื่อน | `SnoozeFollowUpSchema` (preset หรือ date+time) | `{ item }` · `snoozeCount +1` · เฉพาะ `OPEN` |
| GET | `/api/follow-ups/mine` | bubble "ของฉัน" — `OPEN` ที่เลยกำหนด/ครบสิ้นวันนี้ไทยของ `assigneeUserId=ฉัน` | `?shopId=` | `{ rows[≤8], total, lateCount, tone, href:'/follow-ups?mine=1' }` |
| GET | `/api/follow-ups/board` | หน้ารวม — `view=board` (default) หรือ `view=calendar` | `?view=&shopId=&mine=1&assignee=<uuid\|unassigned>&tags=a,b&q=&month=YYYY-MM` | board: `{ columns{late,today,week,later,done7d}, counts, truncated, assignees }` · calendar: รายการของเดือนนั้น ทุกสถานะ (`month` ไม่ส่ง/ผิดรูป = เดือนปัจจุบันไทย ไม่ 400) · `view` ผิด = 400 · ค่า filter ที่ parse ไม่ได้ = ไม่กรอง |
| GET | `/api/follow-ups/inbox-counts` | ตัวเลขต่อค่าของตัวกรอง "ติดตามลูกค้า" ในกล่องแชท (นับห้อง/cluster ทั้งขอบเขตร้านที่เห็น ไม่ขึ้นกับตัวกรองอื่น) | `?shopId=` | `{ late, upcoming, done }` |
| GET | `/api/cron/follow-up-reminders` | เตือนรายการที่ถึงกำหนด (§7.20) | `Authorization: Bearer ${CRON_SECRET}` | `{ ok, scanned, due, reserved, sent, noToken, failed, droppedNonMember }` |

**query ใหม่ของ `GET /api/chat/conversations`:** `followUp=late,upcoming,done` (CSV, OR ในหมวด) — `parseFollowUpQuery()`
(`src/lib/follow-up-inbox.ts`) ทิ้งค่าที่ไม่รู้จัก/ซ้ำ · ไม่เหลือเลย = **ไม่กรอง** (ไม่ใช่กรองแล้วว่าง) · Valibot รับ
`v.picklist(['late','upcoming','done'])` · แถวใน response แต่ละใบมี `followUp: { open, late }` (`enrichWithFollowUpCounts`) ให้ป้ายแถว ·
ตัวกรองใช้ **cluster** เป็นหน่วย (รายการของห้องอื่นในลูกค้าคนเดียวกันก็ทำให้ห้องนี้ผ่านตัวกรอง)

**กติกาเวลา (เวลาไทยล้วน — `src/lib/follow-up-time.ts`):** `date`+`time` เป็นเวลาไทย · `time=null` = ทั้งวัน (`dueAt` = เที่ยงคืนไทย) ·
ช่วงวันที่ที่ยอมรับ = วันนี้ไทย −365 … +730 วัน (`DUE_MIN_DAYS`/`DUE_MAX_DAYS`) วันที่ไม่มีจริง (`2026-02-30`)/นอกช่วง = `INVALID_DUE` ·
ปุ่มลัดเลื่อน: `TOMORROW_9` = พรุ่งนี้ 09:00 · `IN_3_DAYS` = +3 วันทั้งวัน · `NEXT_WEEK` = +7 วันทั้งวัน

**นิยาม "เลยกำหนด" ที่เดียว (`isOverdue`, `src/lib/follow-up-rules.ts`):** ต้อง `OPEN` ก่อนเสมอ · ทั้งวัน = เลยเมื่อขึ้นวันใหม่ไทย ·
มีเวลา = `dueAt < now` (เท่ากันพอดียังไม่เลย) — จอทุกจอ (แผง/ป้าย/bubble/กระดาน/ตัวกรอง) ต้องมาจาก symbol นี้ (HR16)

**การเตือน (cron ทุก 5 นาที — `follow-up-reminder.service`):** `fireAt` = `dueAt` (มีเวลา) หรือ 09:00 ไทยของวันนั้น (ทั้งวัน) ·
เตือนเมื่อ `fireAt ≤ now ≤ fireAt+6ชม.` (ทั้งวัน = ถึงสิ้นวันเดียวกัน) และ `remindedFor ≠ fireAt` · 🛑 **จอง (`updateMany` เงื่อนไข
`remindedFor` ต่างจาก `fireAt`, `count===1`) ก่อนส่งเสมอ** กัน 2 instance/ผู้ใช้เลื่อนระหว่างทาง · สร้าง/แก้เวลา/เปิดกลับ/เลื่อนด้วยเวลาที่ `fireAt`
ผ่านไปแล้ว = จองค่าไว้ทันที (`initialRemindedFor`) ไม่ยิงย้อนหลัง · ส่งเฉพาะ push (`pushToUsersWithStatus`) หาผู้รับผิดชอบที่ยังเป็นสมาชิกร้าน
ณ ตอนส่ง — ไม่ใช่สมาชิก = ทิ้ง (`droppedNonMember`) · `NO_TOKEN` คงจอง (ไม่วนซ้ำ) · `FAILED` ปล่อยจองให้รอบถัดไปลองใหม่ ·
1 push ต่อ (ร้าน, ผู้รับผิดชอบ) · payload อ่านเฉพาะ allow-list (ไม่มี `note`/เบอร์) · **ไม่ผ่านตัวส่งข้อความขาออก และไม่หัก `chatEnabled`** ·
ร้านที่ `deletedAt`/`purgedAt` ไม่ null ข้าม · scan ≤500 แถว/รอบ

**Error (`mapFollowUpError`):** `NOT_FOUND`(404 — รวมห้อง/รายการที่ไม่มีสิทธิ์ ไม่แยกจากไม่มีอยู่) · `ASSIGNEE_NOT_MEMBER`(400) ·
`INVALID_DUE`(400) · `INVALID_STATE`(409 — เช่น แก้ประเภท/เวลา/ผู้รับผิดชอบของรายการที่ `DONE`, เลื่อนรายการที่ปิดแล้ว, สถานะเปลี่ยนระหว่างทาง) ·
`VALIDATION`(400) · `UNAUTHORIZED`(401) · `INTERNAL`(500 ข้อความกลาง) · ทุก `*Error` ที่ service export ต้องมี branch ใน mapper (เทส `[blocker]`)

**เพดาน (`src/lib/follow-up-constants.ts`):** `LIST_MAX=200` (แผงห้อง/กระดานปิด 7 วัน) · `OPEN_SCAN_MAX=2000` (กระดาน/ตัวกรอง/bubble) ·
`CAL_MAX=1000` · `BUBBLE_MAX=8` · `DONE_IN_PANEL=3` — เกินเพดานคืน `truncated: true`

---

### 7.23 การเงินร้าน — แท็บ + ยอดที่ยังเก็บไม่ครบ (`/api/finance/**`) — feature 00067

> 🛑 **เฉพาะร้าน `Shop.vertical = 'SERVICE_QUEUE'`** — ร้าน `ONLINE_SALES`/`LODGING` เรียกได้แต่คืน `404 NOT_FOUND`
> (ไม่ใช่ 403 เพราะสำหรับร้านประเภทนั้น endpoint นี้ไม่มีอยู่) · สิทธิ์ใช้ `resolveExpenseAccess()` ตัวเดียวกับ §7.13 ทุกประการ

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/finance/receivables` | Seller (`GRANTED`) + `SERVICE_QUEUE` | บิลที่ยังเก็บเงินไม่ครบ + สรุป `รับจริง/ค้างรับ/ยอดขาย` | `receivable.service` |

**Query:** `range` (`today|7d|30d|month|custom`, default `month`) · `from`/`to` (เมื่อ `custom`) · `cursor` · `limit` (1–50, default 20) —
schema สืบทอดช่วงเวลามาจาก `PnlReportQuerySchema` ตัวเดิม **ห้ามเขียนกฎ range ชุดที่สอง** (Hard Rule 16)

**Response:** `summary{ salesTotal, receivedTotal, outstandingTotal, orderCount, outstandingCount }` · `items[]` · `nextCursor`

🛑 **นิยาม "ยอดขาย" ของ endpoint นี้ต่างจาก §7.13 โดยเจตนา** —
ที่นี่ `salesTotal` นับออเดอร์ที่ `status != 'CANCELLED'` (ต้องเห็นบิลที่ยังไม่ยืนยันเพื่อไปตามเก็บ)
ส่วน `/api/expenses/report` นับด้วย `revenueOrderWhere` (ยืนยันแล้ว/ขนส่งรับของแล้ว) ⇒ **สองตัวนี้ไม่มีวันเท่ากัน**
หน้าจอทั้งสองแท็บ **ต้อง** เขียนนิยามของตัวเองกำกับ ไม่ใช่เก็บไว้ในคอมเมนต์ (มิเรอร์เหตุผลเดียวกับ `SALES_BASIS_NOTE`)

**กฎของ payload:** `outstandingTotal = salesTotal − receivedTotal` เสมอ (client ห้ามคำนวณเอง) ·
`receivedTotal` นับเฉพาะ `OrderPayment.voidedAt IS NULL` ·
`items[]` มีเฉพาะ `outstandingAmount > 0` เรียง `createdAt` เก่าสุดก่อน ·
บิลที่รับเงินเกินยอด (`receivedAmount > totalAmount`) **ไม่อยู่ใน `items`** แต่ยังนับใน `summary` ตามจริง ·
`daysOutstanding` นับด้วยวันปฏิทินไทย (`thaiDayKey`) ไม่ใช่ผลต่าง timestamp ·
`conversationId` เป็น `null` ได้ ⇒ client ตกไปลิงก์หน้าบิล

**Error:** `INVALID_RANGE`(400) · `INVALID_CURSOR`(400) · `UNAUTHORIZED`(401) · `NO_SHOP`(403) · `STAFF_NOT_ALLOWED`(403) · `NOT_FOUND`(404) · `INTERNAL`(500)

**ไม่มี endpoint เขียน** — การบันทึก/แก้/ลบค่าใช้จ่ายยังผ่าน `/api/expenses*` ของ §7.13 เหมือนเดิมทุกช่อง

### 7.24 รายงานสรุปยอดเข้ากลุ่ม LINE (`/api/line-report/**`, `/api/cron/line-report-sweep`) — feature 00070

> เอกสารต้นทาง: `docs/20 - Features/00070 - LINE Group Summary Report/` (`API.md` มีตัวอย่าง body/response เต็ม) · เขียนจาก `src/app/api/line-report/**` จริง
> **L1** = session + เป็น `Shop.userId` ของร้านใดร้านหนึ่ง (อ่าน/ลบ/รับทราบ) · **L2** = L1 + `getSubscriptionStatus(ownerId).status === 'ACTIVE'` (สร้าง/แก้/ส่ง) · ตัวตนผ่าน `sessionUserId()` เท่านั้น
> ทุก owner route ห่อด้วย `handle()` จาก `src/app/api/line-report/_shared.ts` (จุดแปลง error→HTTP จุดเดียว) · ทุก response `Cache-Control: no-store` · error envelope `{ error: <code>, message: <ไทย>, details }` · กลุ่มที่ไม่ใช่ของตน/เป็น `REMOVED`/`id` เพี้ยน = **404 `GROUP_NOT_FOUND`** (ไม่แยกจากไม่มีอยู่)

| Method | Path | Auth | Purpose | Service |
|--------|------|------|---------|---------|
| GET | `/api/line-report/groups` | L1 | รายการกลุ่มของเจ้าของ | `line-report-group.service` |
| POST | `/api/line-report/bind-code` | L2 + bot พร้อม | สร้างกลุ่ม `PENDING` + โค้ดผูก (body `{shopIds, acknowledged:true}`) → **201** · โค้ดดิบคืนครั้งเดียว | `line-report-bind.service` |
| POST | `/api/line-report/groups/[id]/bind-code` | L2 + bot พร้อม | ออกโค้ดใหม่ (กลุ่ม `PENDING`) / ผูกใหม่ (กลุ่ม `INACTIVE`→`PENDING`) · ไม่ต้องรับทราบซ้ำ | `line-report-bind.service` |
| GET | `/api/line-report/groups/[id]` | L1 | รายละเอียด + ประวัติส่ง 10 ล่าสุด (UI poll ทุก 3 วิ ตอนรอผูก) · ไม่ select `pendingPayload` · **[EXT]** `group.template` (null ถ้าแบบมาตรฐาน/ข้อมูลเสีย) · `group.templateVersion` · `group.effectiveTemplate` · `deliveries[].summary` | `line-report-group.service` |
| PATCH | `/api/line-report/groups/[id]` | L2 | แก้ตั้งค่า (autosave รายฟิลด์) → `{group}` · **[EXT]** ขณะ `template ≠ null` ส่ง `show*`/`attachCycleToDaily` = 409 `FLAGS_DERIVED_FROM_TEMPLATE` | `line-report-group.service` |
| PUT | `/api/line-report/groups/[id]/template` | **L2** | **[EXT]** บันทึกเทมเพลตข้อความ — body `{template: TemplateV1, expectedVersion: int≥0, confirmProfit?: boolean, confirmExpense?: boolean, confirmDetailLink?: boolean}` (`strictObject`, body ≤64KB) · **[EXT-LINK]** `template.button.target?: 'DASHBOARD'\|'DETAIL'` · เปิด `DETAIL` (หรือ DETAIL เปิดอยู่แล้วแต่ค่าใช้จ่ายเพิ่งถูกเปิดเผย) ต้อง `confirmDetailLink:true` · ต้องมีบล็อกจำนวนรายการหรือยอดขาย → `{group, warnings: string[], size: {bytes, limit}}` · `expectedVersion` ไม่ตรง = 409 `TEMPLATE_STALE` | `line-report-group.service.updateTemplate` |
| DELETE | `/api/line-report/groups/[id]/template` | **L2** | **[EXT]** คืนแบบมาตรฐาน (`template=NULL`, flag กลับค่าตั้งต้น, `templateVersion+1`) → `{group}` | `line-report-group.service.resetTemplate` |
| PUT | `/api/line-report/groups/[id]/shops` | L2 | แทนที่ร้านที่รวม → `{shops}` | `line-report-shop.service` |
| POST | `/api/line-report/groups/[id]/test` | L2 + bot พร้อม | ส่งทดสอบ (≤5/วัน/กลุ่ม) → `{deliveryId, sentAt, remaining, summary, skipped}` · `maxDuration=60` · **[EXT]** ข้อความประกอบจากเทมเพลตของกลุ่ม · `skipped[]` = บล็อกที่ไม่ถูกส่ง | `line-report-send.service` |
| DELETE | `/api/line-report/groups/[id]` | **L1** | ยกเลิกการผูก → `{removed:true, botLeft}` · บอทออกจากกลุ่ม best-effort หลัง commit (ไม่สั่งออกถ้ามีแถว ACTIVE ใหม่ถือ `lineGroupId` เดิม) | `line-report-group.service` |
| POST | `/api/line-report/groups/[id]/ack` | L1 | รับทราบแจ้งเตือน (idempotent) | `line-report-group.service` |
| POST | `/api/line-report/webhook` | ลายเซ็น LINE | webhook ของบอทรายงาน (OA กลาง) — event `join`/`leave`/`message(text)` ใน **กลุ่ม** · 🛑 **ไม่ใช่** `/api/channels/line/webhook` (OA รายร้าน 00025) · `maxDuration=60` · ตอบ 200 ทันที ประมวลผลใน `after()` (≤100 event/ครั้ง) | `line-report-command.service` |
| GET | `/api/cron/line-report-sweep` | `Bearer CRON_SECRET` | ส่งรายงานตามเวลา + retry + ข้อความสุดท้ายตอนแพ็กเกจหยุด + cleanup · `maxDuration=300` · หยุดเริ่มกลุ่มใหม่ที่ 240s · 500 `sweep_failed` เฉพาะล้มทั้งรอบ | `line-report-sweep.service` |

**หน้าสาธารณะ [EXT 2026-10-14] — ไม่ใช่ JSON API (ไม่มี endpoint ใหม่ใต้ `/api`):**

| Method | Path | Auth | Purpose | Service |
|---|---|---|---|---|
| GET (หน้า RSC) | `seller.<โดเมน>/lr/{token}` (ไฟล์ `src/app/(public-report)/seller/lr/[token]/page.tsx`; proxy rewrite → `/seller/lr/{token}`) | **public — ไม่มี session** (token 22 ตัว = กุญแจ) | หน้า "สรุปรายละเอียด" (สำเนา ณ ตอนส่งรายงาน) · `OK` 200 · `EXPIRED` **200** หน้าสถานะไม่ส่ง payload (ไม่ใช่ 410) · `NOT_FOUND` 404 (ไม่มี/รูปแบบผิด/กลุ่ม REMOVED — ข้อความเดียวไม่แยกเหตุ) · เกิน 30 ครั้ง/15 นาที/IP = **429** HTML จาก proxy · ทุกสถานะที่ผ่านสาขา `/lr/` ของ proxy มี `Cache-Control: no-store` · `X-Robots-Tag: noindex, nofollow` · `Referrer-Policy: no-referrer` | `line-report-snapshot.service.getSnapshotView` |

`robots.txt` (`public/robots.txt`, มีผลทั้งโดเมน): `User-agent: *` + `Disallow: /lr/` · รูปสินค้าในหน้าโหลดจาก route เดิม `GET /api/line-report/product-image?k=…&s=…` (HMAC ลายเซ็น — route ของ 00070 เดิม ไม่ใช่ของใหม่)

**DELETE เป็น L1 โดยตั้งใจ** (มติ user 2026-10-05: แพ็กเกจหมดแล้วยกเลิกการผูกได้อย่างเดียว)

**คำสั่งในกลุ่ม (ผ่าน webhook ไม่ใช่ HTTP API):** `ผูก <โค้ด 8 ตัว>` · `สรุปวันนี้` · `สรุปเมื่อวาน` (ครบทั้งวันของเมื่อวาน) · `สรุปเดือนนี้` — เทียบ **ทั้งข้อความ** หลัง NFKC+trim (ข้อความอื่น/มีคำต่อท้ายไม่ใช่คำสั่ง) · ตอบด้วย reply token เท่านั้น (ไม่ push) · ถามเกิน 10 ครั้ง/10 นาที/กลุ่ม = ตอบ "ถามถี่เกินไป" ครั้งที่ 11 ครั้งเดียว แล้วเงียบ

**Error code (`src/lib/line-report/errors.ts` — `LINE_REPORT_ERROR_STATUS` เป็น `Record` exhaustive: เพิ่มโค้ดแล้วลืม map = `tsc` แดง):**

| code | HTTP | เกิดที่ |
|---|---|---|
| `UNAUTHORIZED` | 401 | ทุก owner route (ไม่มี session) |
| `NOT_OWNER` | 403 | ทุก owner route (ไม่มีร้านที่เป็น `Shop.userId`) |
| `PACKAGE_REQUIRED` | 403 | route L2 ทั้งหมด (แพ็กเกจไม่ ACTIVE) |
| `VALIDATION` | 400 | body ผิด/JSON เสีย — `details.fields` = ชื่อฟิลด์ที่ผิด |
| `SHOP_NOT_ALLOWED` | 400 | ร้านที่เลือกไม่ใช่ของเจ้าของ/ถูกลบ/ล็อก |
| `SHOP_COUNT_OUT_OF_RANGE` | 400 | ร้านไม่อยู่ใน 1–10 |
| `INVALID_SETTINGS` | 400 | `details.rule` = `NEEDS_TIME` (เปิดส่งแต่ไม่มีเวลา) · `METRIC_REQUIRED` (ปิดตัวเลขหมด · **[EXT]** เทมเพลตที่ไม่มีบล็อก/โทเคนตัวเลขเลย — กราฟหรือข้อความอย่างเดียวไม่นับ) |
| `PROFIT_CONFIRM_REQUIRED` | 400 | เปิด `showProfit` โดยไม่ส่ง `confirmProfit:true` (PATCH · **[EXT]** PUT template — ทุกทางเข้ากำไร: บล็อก/ตัวเลือกกำไรต่อร้าน/โทเคน `{กำไร}`) |
| `TEMPLATE_INVALID` **[EXT]** | 400 | เทมเพลตไม่ผ่าน `TemplateSchema` — `details.rule` (`SHAPE` · `EXTRA_FIELD` · `BLOCK_TYPE` · `TYPE_LIMIT` · `TOTAL_LIMIT` · `DUPLICATE_ID` · `STYLE` · `MEASURE` · `TOKEN` · `RUN_SHAPE` · `TEXT_TOO_LONG` · `TEXT_EMPTY` · `TEXT_NEWLINE` · `TITLE` · `BUTTON_LABEL` · `BUTTON_TARGET` **[EXT-LINK]**) + `details.blockId?` |
| `TEMPLATE_TOO_LARGE` **[EXT]** | 400 | ข้อความที่ประกอบจากเทมเพลต (ระดับ 3 กรณีเลวร้ายสุด) เกิน 30,000 ไบต์ · หรือ JSON เทมเพลต >16,384 ไบต์ · หรือ body >64KB (`details.reason='BODY'`) |
| `EXPENSE_CONFIRM_REQUIRED` **[EXT ค่าใช้จ่าย]** | 400 | เปิดบล็อก `expense`/`net_sales` ครั้งแรก (เทียบเทมเพลตที่บันทึกไว้) โดยไม่ส่ง `confirmExpense:true` |
| `DETAIL_LINK_CONFIRM_REQUIRED` **[EXT-LINK]** | 400 | เปิดปุ่มไปหน้าสรุปรายละเอียด (`button.target='DETAIL'`) ใหม่ — หรือ DETAIL เปิดอยู่แล้วแต่ค่าใช้จ่ายเพิ่งถูกเปิดเผย — โดยไม่ส่ง `confirmDetailLink:true` (เทียบเทมเพลตที่บันทึกไว้ใน tx เดียวกับล็อกกลุ่ม) |
| `INVALID_SETTINGS{rule:'DETAIL_NEEDS_METRIC'}` **[EXT-LINK]** | 400 | `button.target='DETAIL'` แต่เทมเพลตไม่มีบล็อก `orders`/`sales` (ชุด `details.rule` ของ `INVALID_SETTINGS` = `NEEDS_TIME` · `METRIC_REQUIRED` · `DETAIL_NEEDS_METRIC`) |
| `TEMPLATE_STALE` **[EXT]** | 409 | `expectedVersion` ≠ `templateVersion` (`details.currentVersion`) — แก้จากอีกแท็บ/เครื่อง |
| `FLAGS_DERIVED_FROM_TEMPLATE` **[EXT]** | 409 | PATCH ส่ง `show*`/`attachCycleToDaily` ขณะกลุ่มมีเทมเพลต |
| `GROUP_NOT_FOUND` | 404 | กลุ่มไม่มี/ไม่ใช่ของตน/`REMOVED`/id เพี้ยน |
| `GROUP_LIMIT_REACHED` | 409 | ครบ 10 กลุ่ม (`status<>'REMOVED'`) |
| `INVALID_STATE` | 409 | สถานะกลุ่มทำรายการนี้ไม่ได้ |
| `SHOPS_INVALID` | 409 | ร้านในกลุ่มบางร้านไม่พร้อม — ต้องแก้รายการร้านก่อนออกโค้ด |
| `GROUP_NOT_ACTIVE` / `NO_SENDABLE_SHOPS` / `BOT_NOT_IN_GROUP` | 409 | ส่งทดสอบ (กลุ่มไม่ ACTIVE / ทุกร้านล็อก-ลบ / LINE ตอบว่าบอทไม่อยู่ในกลุ่ม) |
| `TEST_QUOTA_EXCEEDED` | 429 | ส่งทดสอบครบ 5 ครั้งวันนี้ไทย |
| `LINE_UNAVAILABLE` / `BOT_UNAVAILABLE` | 502 | LINE ล่ม-timeout / token เสีย (แปลงจาก `LineApiError` — ไม่ปล่อยถึง route) |
| `BOT_NOT_CONFIGURED` | 503 | ไม่ได้ตั้ง `LINE_REPORT_BOT_*` (สร้างโค้ด/ส่งทดสอบเท่านั้น) |
| `INTERNAL` | 500 | error นอกชุด (log เฉพาะชื่อ error) |
| `INVALID_SIGNATURE` | 401 | webhook ลายเซ็นผิด/ไม่มี (body `{error:'INVALID_SIGNATURE'}`) |

webhook หลังลายเซ็นผ่านตอบ 200 เสมอ (แม้ภายในล้ม) · cron ที่ `CRON_SECRET` ว่าง/ไม่ตรง = 401 `{error:'unauthorized'}`

### 7.25 คำแนะนำตอบแชทอัตโนมัติ (`/api/chat/conversations/[id]/ai-suggest/auto`) — feature 00019-ext

> เอกสารต้นทาง: `EXTENSIONS-2026-10-09-typhoon-auto-suggest.md` §10 + ภาคผนวก ก + แผน `docs/superpowers/plans/2026-10-09-00019-ext-typhoon-auto-suggest-plan.md` §2 (contract) · types อยู่ `src/lib/ai-suggest-auto-types.ts`
> Auth: NextAuth session ผ่าน `sessionUserId()` · `shopId` มาจากเธรดผ่าน `resolveConversationShopId` เท่านั้น (ไม่รับจาก client) · เธรดของร้านที่เข้าถึงไม่ได้ = **404** (ไม่ใช่ 403) · ทุก response `Cache-Control: private, no-store, max-age=0, must-revalidate` · `maxDuration = 30`
> ความล้มเหลวอื่นทุกแบบ (Typhoon ล่ม/429/timeout, sanitize ล้ม, DB) คืน **200 `NONE`** ไม่ใช่ 5xx

| Method | Path | Purpose | Service |
|---|---|---|---|
| POST | `/api/chat/conversations/[id]/ai-suggest/auto` | ขอคำแนะนำ (claim แถว → sanitize → Typhoon → restorePii → ตัดความยาว) | `ai-suggest-auto.service.requestAutoSuggest` |
| GET | `…/ai-suggest/auto` | อ่านผลล่าสุดของห้อง (อ่าน DB อย่างเดียว ไม่เรียกโมเดล) | `getLatestAutoSuggest` |
| PATCH | `…/ai-suggest/auto` | ความเห็น UP/DOWN (ไม่เรียกโมเดล) | `submitAutoSuggestFeedback` |

**POST** body `{ anchorMessageId: string, manual: boolean, trigger?: 'AUTO_NEW_MESSAGE' | 'AUTO_OPEN' }` (Valibot · `manual:true` บันทึก trigger เป็น `MANUAL` เสมอ และ attempt+1)

| สถานะ | Body | เมื่อ |
|---|---|---|
| 200 | `{ status:'READY', anchorMessageId, attempt, suggestion, feedback: null\|'UP'\|'DOWN' }` | ได้ผล (ใหม่หรือของเดิม) |
| 200 | `{ status:'THINKING', anchorMessageId, attempt }` | คำขอเดียวกันกำลังทำอยู่ → client poll GET |
| 200 | `{ status:'NONE', anchorMessageId, attempt, reason }` | ข้าม/ทิ้งเงียบ · `reason` = `AutoSuggestReason` (§8.13) |
| 400 | `{ error }` | body ไม่ถูกต้อง หรือ anchor ไม่ใช่ข้อความของห้องนี้ (`INVALID_ANCHOR`) |
| 401 | `{ error }` | ไม่มี session |
| 404 | `{ error }` | ไม่ใช่ห้องของร้านที่เข้าถึงได้ |
| 429 | `{ error }` + `Retry-After: 60` | `manual:true` เกิน 15 ครั้ง/นาที/ผู้ใช้ (`checkApiRateLimit('ai-suggest:'+userId)` — key เดียวกับเส้นเดิม) |

**GET** → 200 `AutoSuggestState & { provider: 'typhoon'|'gemini'|'none' }` — ข้อความล่าสุดของห้องไม่ใช่ลูกค้า → `NONE` `anchorMessageId:null` `attempt:null` `reason:'STALE_ANCHOR'` · ยังไม่มีแถวของข้อความลูกค้าล่าสุด → `NONE` `reason:'NO_RUN'` (client POST ได้) · `provider !== 'typhoon'` → `NONE` `reason:'NOT_ENABLED'` · มีหลาย attempt → เอา attempt สูงสุด

**PATCH** body `{ anchorMessageId, attempt (int ≥1), feedback:'UP'|'DOWN', reason?: 'WRONG_INFO'|'OFF_TOPIC'|'BAD_TONE'|'LENGTH', note?: string (≤120) }` → 200 `{ ok:true }` · 400 ค่านอกรายการ/`note` 121 ตัวอักษร · 404 ไม่มีแถว `READY` ของ `(conversationId, shopId, anchorMessageId, attempt)` · `note` ผ่าน `redactPii` ก่อนบันทึก · `DOWN` ไม่มี `reason` ก็นับ · กดซ้ำเปลี่ยนค่าได้

**`POST …/ai-suggest` (เดิม) — เปลี่ยนเฉพาะที่ระบุ:**
- ร้านนอก allow-list (Gemini): ยังเป็น 3 ตัวเลือก + โควตา 10/วัน + 402 `QUOTA_EXCEEDED` เหมือนเดิม **ยกเว้น** ข้อความลูกค้า/ชื่อ/`customerNote` ผ่าน `sanitizeForExternalAi(...,'gemini')` ก่อนส่ง Gemini และ `restorePii` ก่อนส่งกลับ
- ร้านใน allow-list (Typhoon): ไม่เรียก provider เอง — ส่งต่อ `requestAutoSuggest` (anchor = ข้อความล่าสุดของห้อง, `manual:true`) → 200 `{ suggestions:[ข้อความเดียว], usedCredit:false, freeRemaining:null, cost:null }` ไม่นับโควตา/ไม่หักเครดิต/ไม่เขียน `AiSuggestUsageEvent` · ข้อความล่าสุดไม่ใช่ลูกค้า → 400 · ไม่มีกุญแจ 503 · Typhoon 429 → 429 + `Retry-After: 5` · Typhoon ล้ม 502 · sanitize/DB ล้ม 500

### 7.26 ความจำของแชท + สินค้าที่สนใจ (`/api/chat/conversations/[id]/memory`, `…/interested-products`) — feature 00019-ext-mem

> เอกสารต้นทาง: `EXTENSIONS-2026-10-09-chat-memory.md` §10 + แผน `docs/superpowers/plans/2026-10-09-00019-ext-mem-plan.md` §2.2 (contract), §6 (error mapping) · types `src/lib/chat-memory-types.ts` · สถานะ: **สเปก/contract** (โค้ดตามแผน — ตรวจ route จริงก่อนอ้างอิง)
> Auth/Cache: เหมือน §7.25 (`sessionUserId()`, `resolveConversationShopId`, 404 ไม่ leak, `Cache-Control: private, no-store, max-age=0, must-revalidate`, `force-dynamic`) · POST/PUT/DELETE ผ่าน CSRF guard · service ใช้ result code ล้วน ไม่ throw ข้ามไฟล์

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/chat/conversations/[id]/memory` | อ่านความจำ (แถวจริงของ cluster) + สินค้าที่สนใจ (union ของ cluster) — อ่าน DB อย่างเดียว ไม่เรียกโมเดล |
| PUT | `…/memory` | แอดมินแก้ความจำทั้งก้อน (CAS ด้วย `expectedVersion`) |
| POST | `…/memory/refresh` | กดอัปเดตความจำด้วยมือ (ข้ามเงื่อนไขจำนวนข้อความ/cooldown ไม่ข้าม sanitize/pacing/PII guard/CAS) |
| POST | `…/interested-products` | แปะสินค้า (เขียนที่ห้องปัจจุบัน) |
| DELETE | `…/interested-products/[rowId]` | ลบสินค้าที่แปะ |

**GET** → 200 `ChatMemoryGetResponse`
`{ memory: { text, source:'AI'|'ADMIN', version, updatedAt, aiUpdatedAt|null, shared, previousText|null } | null, products: [{ id, productId|null, name, optionLabel, state:'ACTIVE'|'INACTIVE'|'DELETED', imageFileId|null }], canUseProducts, ai: { provider:'typhoon'|'gemini'|'none', writes, readsMemory, readsProducts, updating, noteReadByAi } }`
- `shared` = แถวจริงมาจากห้องอื่นใน cluster · `canUseProducts=false` เมื่อร้านไม่มีสินค้า (UI ซ่อนส่วนสินค้า) · `ai.writes` = `provider==='typhoon'` · `readsMemory`/`readsProducts` = `includeCustomerContext`/`includeProductContext` หลัง `getEffectiveAiSetting` · `updating` = มีแถว `MEMORY_UPDATE` `THINKING` อายุ ≤ 30 วินาที · `noteReadByAi` = `provider==='gemini'` · `previousText` ส่งเฉพาะ GET/PUT (ไม่ลง log)
- 404 ห้องไม่ใช่ของร้านที่เข้าถึงได้

**PUT** body `{ text: string, expectedVersion: number | null }` (`null` = ยังไม่มีแถว · `text` normalize แล้ว ≤ 800 ตัวอักษร บรรทัดใหม่ยุบเป็นช่องว่าง · ว่าง = ล้าง ไม่ลบแถว)

| สถานะ | Body | เมื่อ |
|---|---|---|
| 200 | `{ memory: ChatMemoryDto }` | สำเร็จ → `source='ADMIN'`, `version+1`, `previousText`=ข้อความก่อนหน้า (ข้อความ normalize แล้วเท่าเดิม = ไม่เขียน ไม่ bump version) |
| 400 | `{ error }` | เกิน 800 / body ไม่ถูกต้อง (`INVALID_TEXT`) |
| 404 | `{ error }` | ห้องไม่ใช่ของร้าน |
| 409 | `{ error:'VERSION_CONFLICT', current: { text, version, source, updatedAt } \| null }` | `expectedVersion` ไม่ตรง · `current=null` = ไม่มีแถว (client ถือว่าว่าง) |

**POST `…/memory/refresh`** → 200 `{ status:'UPDATED'|'THINKING'|'NONE', reason?: MemoryUpdateOutcome }` (OK→`UPDATED` · claim แพ้/กำลังทำ→`THINKING` · outcome อื่น→`NONE`+`reason`) · 400 ร้านไม่ได้ใช้ Typhoon (`provider !== 'typhoon'` รวม `none`) · 429 + `Retry-After` เกิน `checkApiRateLimit` · 404

**POST `…/interested-products`** body `{ productId: uuid, selections?: [{ key, value }] }` (≤ `SELECTIONS_MAX`=10 หัวข้อ · `key/value` ต้องอยู่ใน `Product.attributes` ของสินค้านั้น หัวข้อละ 1 ค่า → ประกอบเป็น `optionLabel` เช่น `"สีครีม · L"` · เก็บแค่ id+ชื่อ snapshot+ป้ายตัวเลือก ไม่เก็บราคา/สต็อก)

| สถานะ | Body | เมื่อ |
|---|---|---|
| 201 | `{ item: InterestedProductDto }` | แปะสำเร็จ |
| 404 | `{ error }` | ห้องไม่ใช่ของร้าน (`NOT_FOUND`) หรือสินค้าไม่ใช่ `{id, shopId}` / ถูกลบระหว่างนั้น (`PRODUCT_NOT_FOUND`) |
| 409 | `{ error }` | ซ้ำ (สินค้า+ตัวเลือกเดียวกันในห้อง · `DUPLICATE`) |
| 422 | `{ error }` | ครบ 10 รายการ (`LIMIT_REACHED`) หรือตัวเลือกไม่อยู่ใน attributes (`INVALID_OPTION`) |

**DELETE `…/interested-products/[rowId]`** → 204 · 404 ไม่ใช่แถวของร้านนี้ (ตรวจ `{id, shopId}`)

ทุก route: Prisma error อื่น → 500 `{ error }` (log เฉพาะชนิด error ไม่ log เนื้อความจำ/ชื่อสินค้า)

### 7.27 บทบาทและสิทธิ์สมาชิกร้าน (feature 00071 — **P1, P2, P3 implement แล้ว**)

> เอกสารเต็ม: `docs/20 - Features/00071 - Shop Member Roles & Permissions/{BRD,SRS,SDS,API,DATABASE,TestCase}.md` · ตารางสิทธิ์ SSOT = **BRD §8.3**

| Phase | การเปลี่ยน |
|---|---|
| P1 ✅ | ลบ `PATCH /api/business/shops/[shopId]/finance-visibility` (ลบไฟล์ route · ไม่ใช่ 410) · ผิวการเงินเต็ม ตอบ `403 { error: 'FORBIDDEN_ROLE' }` (`forbiddenRoleResponse()` ใน `src/lib/forbidden-role.ts`) สำหรับผู้ที่ไม่ใช่เจ้าของ · ตัดฟิลด์เงินที่ต้นทาง — รายละเอียดสัญญาด้านล่าง |
| P1 helper | `src/lib/shop-permissions.ts` (`can` · `moneyLevel` · `rolesFromMembership` · `CAPABILITY_ROLES`) · `src/lib/forbidden-role.ts` · `src/lib/shop-owner.ts` (`isShopOwnerRole` · `isShopOwnerOfShop`) · `src/lib/dashboard-money.ts` (`dashboardMoney` · `redactCommandCenterData`) · `src/lib/order-cost-redact.ts` (`stripOrderItemCost`) · `src/lib/agent-revenue-redact.ts` (`redactAgentRevenue`) · ด่านกันลืม: `src/lib/__tests__/finance-surface-guard.test.ts` (page/layout/route ที่เรียกแหล่งเงินต้องเรียกตัวตัดสินในไฟล์เดียวกัน หรืออยู่ใน ALLOW พร้อมเหตุผล) |
| P2 ✅ | `PATCH …/members/[memberId]` รับ `{ role?: 'OWNER'\|'ADMIN', roles?: StaffRole[] }` → `200 { role, roles }` · `POST /api/business/shops/[shopId]/invites` (`{ contact, contactType, roles? }` → `201 { inviteId, status }`) และ `POST /api/shops/current/invite-links` (`{ expiryKey?, roles? }` → `201 { url, slug, expiresAt }`) รับ `roles` (ค่าตั้งต้น `['MANAGER']`) · เฉพาะเจ้าของ → ผู้อื่น `403 NOT_OWNER` (ไม่ใช่ `FORBIDDEN_ROLE`) · `GET` invites/invite-links และ `POST /api/invites/[inviteId]/accept` คืน `roles` เพิ่ม · error: `INVALID_ROLES` / `BILLING_NOT_AVAILABLE` → 400 (`BILLING` เฉพาะร้าน `canUseAppointments`) · helper: `src/lib/shop-role-assignment.ts` · `src/lib/shop-member-errors.ts` · `src/lib/shop-role-picker.ts` · `src/lib/session-active-shop.ts` (อ่านสมาชิกล้ม ⇒ ไม่เป็นเจ้าของ) |
| P3 ✅ | ทุก route/หน้าฝั่งร้านประกาศ capability ใน `src/lib/route-capabilities.ts` แล้วถามด่านกลาง `src/lib/shop-capability.ts` (ต่อ `can()` ของ `shop-permissions.ts` เข้ากับแถวสมาชิกสด) — รายละเอียดสัญญาด้านล่าง "สัญญา API ที่เพิ่มใน P3" |

**สัญญา API ที่เปลี่ยนใน P1 (จากโค้ด):**

| Endpoint | พฤติกรรมสำหรับผู้ที่ไม่ใช่เจ้าของ |
|---|---|
| `/api/expenses`, `/api/expenses/[id]`, `/api/expenses/report`, `/api/finance/receivables`, `/api/seller/sales-series` | `403 FORBIDDEN_ROLE` |
| `/api/wallet`, `/api/wallet/topup`, `/api/wallet/events` | `403 FORBIDDEN_ROLE` (F3) · เส้นหักเครดิตภายในของ ADMIN (เช่น ส่ง SMS) ไม่โดนด่านนี้ |
| `POST /api/products`, `PATCH /api/products/[id]` | `403 FORBIDDEN_ROLE` เมื่อ body มี `cost` |
| `POST /api/inventory/csv/import` | `403 FORBIDDEN_ROLE` ทั้งคำขอ เมื่อแถวใดมี `cost` (ไม่ตัดทิ้งเงียบ — D-7) |
| `GET /api/products` และ `SerializedProduct` | `cost` เป็น optional — **ไม่มีคีย์** สำหรับผู้ที่ไม่ใช่เจ้าของ (CSV export ก็ไม่มีคอลัมน์ต้นทุน) |
| `GET/POST /api/orders`, `GET/PATCH /api/orders/[token]` | ตัด `items[].cost` (ไม่มีคีย์) ผ่าน `stripOrderItemCost` · PATCH: `cost` ใน body จากผู้ไม่ใช่เจ้าของถูกทิ้งเงียบ และต้นทุนเดิมของบรรทัดที่มีอยู่ถูกคงไว้ (`updateOrder` `keepLineCosts`) |
| `GET /api/chat/ai-quota` | `balance: number \| null` — `null` สำหรับผู้ไม่ใช่เจ้าของ |
| `POST …/ai-suggest` | `402 INSUFFICIENT_CREDIT` ไม่มี field `balance` สำหรับผู้ไม่ใช่เจ้าของ |
| `GET /api/chat/shop-context` | คืน `canSeeCost` เพิ่ม (ฟอร์มออเดอร์ในแชทใช้ตัดสินว่าจะแสดง/ส่งต้นทุนไหม) |
| `GET /api/seller/reports/agents*` | โหมด `SELF` (ผู้ไม่ใช่เจ้าของทุกคน): `revenue` เป็น `null` |
| `PATCH …/finance-visibility` | **ลบแล้ว** |

หน้า RSC (`/sales` `/expenses` `/reports/*` `/wallet` และแดชบอร์ด): ด่านเจ้าของก่อน query + `dashboardMoney(moneyLevel)` ตัดบล็อกเงินรวม · เมนูการเงินซ่อนด้วย `applyOwnerOnlyFinanceMenu` (`src/lib/seller-menu.ts`) — การซ่อนเมนูไม่ใช่ตัวกั้น

**สัญญา API ที่เพิ่มใน P3 (จากโค้ด):**

| หัวข้อ | สัญญา |
|---|---|
| ทะเบียน capability | `ROUTE_CAPABILITIES` ใน `src/lib/route-capabilities.ts`: path ของไฟล์ → เมธอด → capability (หรือ `{class, reason}` ต่อเมธอด เช่น `api/chat/conversations` GET = H1 · POST = BUYER) · cap เป็นอาร์เรย์ = ต้องผ่านทุกตัว (AND เช่น `housekeeping` PATCH = Q1+O4) · หน้า RSC ใช้คีย์ `page` · คลาสที่ไม่ใช่ cap: `MEMBER` (ทุกบทบาทเข้าได้โดยตั้งใจ) `SELF` `BUYER` `PUBLIC` `PLATFORM_ADMIN` `CRON` `WEBHOOK` (ต้องมี `reason`) · คำนำหน้า `api/admin/` `api/app/` `api/cron/` `api/webhooks/` ฯลฯ จัดคลาสด้วย `PREFIX_CLASSES` · ไม่มีสถานะ `PENDING` เหลือ (เทสบังคับ) · ทะเบียนแยกจากไฟล์ route เพราะ Next 16 ไม่ให้ `route.ts` export นอกจาก handler |
| ตัวบังคับทะเบียน | `src/lib/__tests__/route-capability-inventory.test.ts` สแกนซอร์สจริง: ทุกไฟล์ที่ resolve ร้านต้องมีรายการ (ลืม = แดง) · key ต้องมีไฟล์จริง · handler ของเมธอดที่ประกาศ `DECLARED` ต้องเรียกด่านด้วย literal cap ตรงทะเบียน · คลาสที่ไม่ใช่ cap ห้ามเรียกตัวหาร้านดิบ · wrapper ใหม่ที่หาร้านต้องอยู่ allow-list |
| ด่านกลาง | `requireShopCapability(session, cap, {shopId?})` → `401 {error:'unauthorized'}` · `404 {error:'NO_SHOP'}` · `403 {error:'FORBIDDEN'}` (ไม่ใช่สมาชิกร้านที่ระบุ · `reason:'NOT_MEMBER'`) · `403 {error:'FORBIDDEN_ROLE'}` (เป็นสมาชิกแต่ไม่มี cap) · ทุกตัวส่ง `Cache-Control: private, no-store` · อ่านสมาชิกสดทุกคำขอ ไม่เชื่อ JWT · ร้าน PERSONAL = เจ้าของ · T4 = `Shop.userId === userId` (เจ้าของร่วมไม่ผ่าน) · `BILLING` ถูกตัดทิ้งเมื่อร้านไม่ใช่ `canUseAppointments` (สมาชิก `[BILLING]` ล้วนในร้านทั่วไป = ไม่มีสิทธิ์อะไร) · ตัวช่วย: `gatePage` (RSC) · `canAccessShopWith(shopId,userId,cap)` · `listAccessibleShopIds(userId,cap)` (cap บังคับ) · `ForbiddenRoleError` (service โยน → route แปลงเป็น 403 `FORBIDDEN_ROLE`) |
| ไม่ใช่สมาชิก = 404 | route ที่ระบุทรัพยากร (เช่น `orders/[token]`, `orders/[token]/cancel`, เธรดแชท) แปลง `reason:'NOT_MEMBER'` เป็น **404** ไม่เปิดเผยว่ามีอยู่ (สัญญา 00037 API ข้อ 3) · สมาชิกที่ไม่มีสิทธิ์ได้ **403 `FORBIDDEN_ROLE`** · route ที่ไม่ระบุทรัพยากรอาจได้ 403 `FORBIDDEN` จากด่านตรง ๆ |
| `session.user.activeShopRoles` | **แสดงผลเท่านั้น** (ป้ายบทบาทในตัวสลับบัญชี) — ห้ามใช้ตัดสินสิทธิ์ · มาจาก `resolveSessionActiveShop` (`src/lib/session-active-shop.ts`): ร้านที่ token ชี้ + สมาชิกตรงกัน → `rolesFromMembership`; อ่านสมาชิกล้ม/ไม่พบ → ถอยไปร้านส่วนตัว (`['OWNER']`) หรือ `null` ถ้าไม่มีร้านส่วนตัว (ไม่มี fallback เป็น OWNER ของร้าน BUSINESS — S-17) · สิทธิ์จริงอ่านจากแถวสดที่ด่านกลางเสมอ |
| `GET /api/business/context` | `businesses[]` มี `roles: ShopRole[]` ต่อร้านเพิ่ม (จาก `rolesFromMembership(role, roles)` · แสดงผลเท่านั้น) · class `SELF` ในทะเบียน |
| `POST /api/orders` | ด่าน `O2s` (BILLING ผ่านได้) · **ถ้าผู้เรียกมี O2s แต่ไม่มี O2 (`isBillingOnly` ใน `order-role-rules.ts` — คือ BILLING โดยไม่ถือ CHAT/MANAGER/OWNER) service บังคับ `type = SERVICE` เสมอ** และปฏิเสธบรรทัดที่อ้าง `productId` ของสินค้าที่ไม่ใช่ SERVICE → `403 FORBIDDEN_ROLE` (`OrderRoleRestrictedError`) · `conversationId` ใน body **ถูกทิ้งเงียบถ้าผู้เรียกไม่มี H1** (กันดึงข้อมูลติดต่อจากเธรดแชทเข้าออเดอร์) · `items[].cost` ทิ้งเงียบถ้าไม่มี P3 (เหมือน P1) |
| `PATCH /api/orders/[token]` | ด่าน `O3` · BILLING แก้ได้เฉพาะ SERVICE ที่ยังไม่ชำระ (`isOrderUnpaid` ใน `src/lib/order-payment-state.ts`: `computeOrderMoney(...).unpaid` — แถว `OrderPayment` ที่ยังไม่ void · ∧ `paymentConfirmedAt` null ∧ `codReceivedAt` null) · "BILLING เท่านั้น" = `isBillingOnlyEditor` (`src/lib/order-role-rules.ts`): ถือ BILLING แล้วถ้าตัด BILLING ออกจะไม่มี O3 — ถือ CHAT/MANAGER ร่วมด้วยแก้ได้ไม่มีเงื่อนไข มิฉะนั้น `403 FORBIDDEN_ROLE` (`OrderLockedForRoleError`) · body 403 ไม่มี field บอกเหตุ (ชำระแล้ว vs ไม่ใช่บริการ แยกไม่ได้ที่ฝั่ง client) |
| ออเดอร์ที่ช่าง (NONE) เห็น | `GET /api/orders` · `GET /api/orders/[token]` · นัดหมาย (`appointments`, `appointment-summary`) ผ่าน allow-list `toNoMoneyOrder` / `toNoMoneyAppointmentDay` / `filterOrderEventsForNoMoney` (`src/lib/order-view-by-level.ts`) — ไม่มีราคา ยอด การชำระ ต้นทุน |
| ตัวอย่างการจัดหมวด | แชท `H1` อ่าน / `H2` เขียน / `H3` ตั้งค่า (+ `X2` เครื่องมือเสริม) · `ship`/`handover`/`shipment-evidence` = `S1` · ตั้งค่า/เชื่อม iShip = `S2` (GET connection/settings = S1) · Flash ตรง (00084): ใช้งาน = `S1`, ตั้งค่า/เชื่อม/ถอน/ทับ webhook = `S2` **และต้องเป็น OWNER** (`requireFlashOwner`) · GET connection/settings = `S1` · ยกเลิก/คืนเงิน/ข้อพิพาท/void การชำระ = `O6` · บันทึกชำระ/COD = `O5` · ซื้อด้วยเครดิตกระเป๋า (`inventory/{subscribe,upgrade,reactivate}`, `seller/pin-slots/buy`) = `F4` · แพ็กเกจ/โอน/ลบร้าน/ตรวจสอบร้าน = `T4` · ดูตารางเต็มที่ทะเบียน (SSOT ของ "route ไหนใช้ cap อะไร") |
| หน้าแอดมินแพลตฟอร์ม | `src/app/(paces)/admin/**/page.tsx` ทุกหน้า (ยกเว้น `admin/auth/`) **เรียก `requireAdmin()` ในหน้าเองก่อนดึงข้อมูลแรก** (ไม่พึ่ง layout — layout ถูกข้ามได้ตอน client navigation) · `api/admin/**` ทุก handler เรียก `requireAdmin`/`requireAdminActor` · cron = `CRON_SECRET` · webhook = ลายเซ็น/secret — เทส `route-capability-inventory.test.ts` (PREFIX_GUARDS) บังคับ |
| การตัดต้นทุนระดับ Prisma | `OrderItem.cost` / `Product.cost` ถูกตัดโดยค่าตั้งต้น (global `omit`) · เจ้าของ opt-in เอง — ดู §6.71 |

**Error ใหม่:** `403 { error: 'FORBIDDEN_ROLE' }` = เป็นสมาชิกแต่บทบาทไม่มีสิทธิ์ใน capability นั้น (capability ที่ยังไม่จัดหมวด = เจ้าของเท่านั้น) · หน้า RSC แสดงหน้าแจ้งไม่มีสิทธิ์ ไม่ใช่ 404 · error เดิมของ 00012 (`NOT_OWNER`/`PRIMARY_OWNER_LOCKED`/…) คงเดิม

**เปลี่ยน endpoint เดิม:** `POST …/ai-suggest/auto` ต่อ `after()` เรียก `maybeUpdateMemory` หลัง READY (response ไม่เปลี่ยน · callback ต้อง `.catch(()=>{})`) · `POST …/ai-suggest` (Gemini) ต่อความจำ+สินค้าเข้า `contextBlock` · ความจำ/สินค้าเข้า prompt ทุก trigger ผ่าน `sanitizeForExternalAi` (ความจำ/สินค้าล้ม = ตัดหัวข้อนั้น ทำคำแนะนำต่อ)

### 7.28 โต๊ะแชท 3D (`/api/chat-desk/**`, `/api/chat/presence-keys`) — feature 00077

> เอกสารเต็ม: `docs/20 - Features/00077 - Chat Desk/{PRD,BRD,SRS,SDS,API,DATABASE,TestCase}.md` (สัญญาละเอียด = `API.md`) · **ทั้ง 3 endpoint เป็น `GET` อ่านอย่างเดียว ไม่มี schema/enum/migration ใหม่**
> Auth/Cache: `sessionUserId()` · `Cache-Control: private, no-store, max-age=0, must-revalidate` · `force-dynamic` · error body เป็น `{ error: '<CODE>' }` · สิทธิ์ตรวจสดทุกคำขอ ไม่พึ่ง layout/JWT · ลงทะเบียนใน `src/lib/route-capabilities.ts` (`DECLARED`)

| Method | Path | Capability | Purpose |
|---|---|---|---|
| GET | `/api/chat-desk/snapshot` | **X7** (เจ้าของ) | snapshot ห้องแชท/โต๊ะ/สมาชิก/ตัวเลขรายวันของร้านหนึ่งร้าน |
| GET | `/api/chat-desk/rooms/[id]/preview` | **X7** | 30 ข้อความล่าสุดของห้อง ไม่แตะ `shopLastReadAt` ไม่ส่ง seen/sender action |
| GET | `/api/chat/presence-keys` | H1 | คีย์ presence ทึบของ "ผู้เรียก" ในทุกร้านในขอบเขตแชท (tracker ใน layout `(chat)` ใช้) |

**`GET /api/chat-desk/snapshot`** — query (ทั้งหมด optional): `shopId` (uuid; ผิดรูป → 400 `INVALID_QUERY`) · `platforms` (CSV ย่อยของ `DEEP,MESSENGER,INSTAGRAM,LINE`) · `pages` (CSV `ShopChannel.id` ≤ 50) · `admins` (CSV `User.id` ≤ 50) — ค่าที่ไม่อยู่ในร้านถูกทิ้งเงียบ (`parseDeskFilters`) · ไม่ส่ง `shopId` = ร้าน active ถ้าเป็นเจ้าของ ไม่งั้นร้านแรกของชุดเจ้าของเรียงตามชื่อ (`pickDeskShop`)
- 200 `DeskSnapshot` v1: `{ v:1, serverNow, shop:{id,name,kind}, sla:{firstResponseSec,source}, filters, awaiting:{capped}, rooms[], members[], channels[], daily }` + header `Server-Timing: guard, directory, rooms, daily`
- `rooms[]`: `{ id, name, platform, pageId, state:'WAITING'|'AT_DESK', askedAt, lastInboundAt, repliedAt, desk }` · `desk` = `null` (WAITING) หรือ `{kind:'ADMIN',userId}|{kind:'EXTERNAL'}|{kind:'META_AI'}|{kind:'BOT'}` · รอคำตอบ ≤ 200 ห้อง/7 วัน (`awaiting.capped=true` เมื่อมี ≥ 201) · เพิ่งตอบ ≤ 180 วินาที
- `members[]`: `{ userId, name, role:'OWNER'|'ADMIN', canChat, presenceKey }` — `canChat` = ถือ H1 จริง · `presenceKey` ทึบ (HMAC)
- `daily`: `{ status:'OK'|'UNAVAILABLE', asOf, firstResponseAvgSec, responseAvgSec, responseSampleCount, unattributedReplyCount, answeredOutsideSystemConversations, resolvedToday }` — `null` = ไม่มีตัวอย่าง (UI แสดง "—" ไม่ใช่ 0) · เวลาไทยผ่าน `thaiTodayBounds` · ตัวเลขเวลาตอบมาจาก `getShopResponseSummary` (นิยามเดียวกับ `/reports/agents` 00059) · แคช 60 วินาที/ร้าน/อินสแตนซ์ · เป็นของ "ทั้งร้าน" ไม่ตามตัวกรอง
- ห้ามมีใน payload: เบอร์โทร · อีเมล · token · avatar · เนื้อข้อความ · บรรทัดระบบ (`INTERNAL_MESSAGE_TYPES` = `AUTO_ORDER_RESULT` + `META_NOTICE` + `FOLLOW_BOT_NOTE` (00095)) ไม่นับเป็นคนตอบ
- error: 400 `INVALID_QUERY` · 401 `unauthorized` · 403 `FORBIDDEN_ROLE` (ไม่ถือ X7 หรือ `shopId` ไม่อยู่ในชุดเจ้าของ — body ไม่มีข้อมูลร้าน) · 500 `INTERNAL`

**`GET /api/chat-desk/rooms/[id]/preview`** — path `id` = `Conversation.id` (uuid; ผิดรูป → 400 `INVALID_ID`)
- 200 `{ room:{id,name,platform,pageName}, messages[≤30 เก่า→ใหม่], truncated }` · `messages[]` = `{ id, senderRole:'BUYER'|'SHOP', by, type, body, isDeleted, createdAt }` · `by` (เฉพาะ SHOP) = `{kind:'ADMIN',name}|{kind:'EXTERNAL'}|{kind:'META_AI'}|{kind:'BOT'}` · `body` ตัดที่ 2000 ตัวอักษร, `null` เมื่อลบหรือไม่ใช่ข้อความตัวอักษร · กรอง `INTERNAL_MESSAGE_TYPES` ทิ้ง · ไม่มี URL ไฟล์/รูป
- 404 `NOT_FOUND` **ทุกกรณี** (ADMIN · ห้องร้านอื่น · ไม่มีห้อง) — ไม่ใช้ 403 เพราะจะยืนยันว่าห้องมีอยู่จริง · 401 · 500

**`GET /api/chat/presence-keys`** — ไม่มีพารามิเตอร์ · 200 `{ keys:[{ shopId, key }] }` ของผู้เรียกเองเท่านั้น ในทุกร้านใน `resolveChatScope(session,'H1').shopIds` · `key` = HMAC ทึบ (`presenceKeyFor(shopId,userId)`) ไม่มี userId · error: 401 · 403/404 ตาม `chatScopeOrDeny` เดิม · 500
- ช่อง Supabase Presence ของร้าน = `presence:chat:{shopId}` (anon key; payload `{at}` เท่านั้น) — ข้อจำกัดที่รู้ตัว: ช่องเป็น public คนนอกที่รู้ `shopId` เห็นจำนวนคีย์ออนไลน์ได้ ไม่เห็นตัวตน ปลอมสมาชิกไม่ได้ (เทียบเท่า `chat:shop:{shopId}` เดิม) ทางปิดจริง = Realtime private channel (รอบ 2)

### 7.29 ส่งอัตโนมัติถึงลูกค้า (`/api/shops/current/auto-notify/**` + ส่วนที่เปลี่ยน) — feature 00078

> สถานะ: **สัญญาออกแบบแล้ว อนุมัติ 2026-10-17 · ยังไม่ implement** · สัญญาละเอียด (schema, ตัวอย่าง JSON, sequence) = `docs/20 - Features/00078 - Chat Customer Signals & Auto Notify/API.md` · ทุก route: `requireShopCapability(session, CAP, {shopId})` → Valibot → service → `jsonNoStore()` · error shape `{ error: CODE, message?: ไทย }` · ไม่มี session = 401 · ไม่ถือ cap = 403 `FORBIDDEN_ROLE` · ต้องลง `src/lib/route-capabilities.ts` + `tests/integration/role-contract.test.ts` (GET ใหม่: `auto-notify`, `strip-context`) ในคอมมิตเดียวกับ route

| Method | Path | Cap | Purpose |
|---|---|---|---|
| GET | `/api/shops/current/auto-notify` | **H1** | snapshot หน้าตั้งค่า: `vertical`, `kinds[]` (เฉพาะ kind ที่ vertical นี้ใช้ได้ — `kindsForVertical`) แต่ละตัว `{kind, enabled, enabledAt, updatedBy, template:{body\|null, defaultBody, isCustom, updatedAt, updatedBy}}`, `dailyCapPerRoom`, `canEdit` (= `can(roles,'X8')`), `variables` |
| PATCH | `/api/shops/current/auto-notify/settings` | **X8** | ตั้งเพดานต่อห้องต่อวัน body `{dailyCapPerRoom: int 1..20}` · **00080 (ออกแบบแล้ว):** เพิ่ม `trackingNoticeTiming?: 'ON_SAVE'\|'ON_DISPATCH'` (ทั้งสองคีย์ optional, ต้องมีอย่างน้อย 1) → `{dailyCapPerRoom, trackingNoticeTiming}` · สิทธิ์เดิม X8 |
| PUT | `/api/shops/current/auto-notify/switches/[kind]` | **X8** | เปิด/ปิดจังหวะ body `{enabled}` → `{kind, enabled, enabledAt, firstEnable}` · ปิดไม่แตะ `enabledAt` · Swal ยืนยันครั้งแรกเป็น UX ไม่ใช่กฎ server (A-12) · 409 `KIND_NOT_AVAILABLE` |
| PUT | `/api/shops/current/auto-notify/templates/[kind]` | **X8** | บันทึกเทมเพลต body `{body, expectedUpdatedAt\|null}` · 400 `VALIDATION_ERROR` + `issues[]` (`UNKNOWN_VARIABLE` `WRONG_KIND_VARIABLE` `BLANK` `TOO_LONG`) · **409 `TEMPLATE_CONFLICT`** `{currentUpdatedAt}` · 409 `KIND_NOT_AVAILABLE` |
| DELETE | `/api/shops/current/auto-notify/templates/[kind]?expectedUpdatedAt=` | **X8** | คืนค่าตั้งต้น (ลบแถว) → 204 (ไม่มีแถว = 204) · `updatedAt` ไม่ตรง = 409 `TEMPLATE_CONFLICT` |
| GET | `/api/shops/current/auto-notify/strip-context` | **O1** (+ **H1** เมื่อส่ง `conversationId`) | ข้อมูลให้แถบแจ้ง: query `orderToken` หรือ `conversationId` (อย่างน้อยหนึ่ง) · `shopId?` `kind?` → `{switches, templates, canOpenSettings (= H1), conversation, order}` · ไม่มีเงิน/ที่อยู่/เบอร์ · ห้อง/ออเดอร์ไม่ใช่ของร้าน = 404 (ตอบเหมือนไม่มี) · ไม่ส่งทั้งสอง = 400 |
| POST | `/api/orders/[token]/start?shopId=` | **O4** | เริ่มงาน (service: `startServiceJob`) → 200 `{serviceStartedAt, alreadyStarted}` · กดซ้ำ = 200 ค่าเดิม `alreadyStarted:true` ไม่ส่งซ้ำ · ไม่คืนเงิน (ช่างเรียกได้) · 404 `SERVICE_JOB_NOT_FOUND` · 409 `SERVICE_JOB_ALREADY_CLOSED` / `SERVICE_JOB_NOT_STARTABLE` (ยกเลิก/ร่าง) / `APPOINTMENT_NOT_STARTED` · 403 `FEATURE_NOT_AVAILABLE` · เขียน `serviceStartedAt` + `OrderEvent SERVICE_STARTED` + (ถ้าเข้าเงื่อนไข) ledger INTENT ใน tx เดียว · ไม่แตะ `status`/`appointmentStatus` |
| PATCH | `/api/orders/[token]/shipping-cost` | **S1** (`canAccessShopWith(order.shopId,userId,'S1')` แบบเดียวกับ `/ship`) | แก้เฉพาะต้นทุนส่งเอง (D06) body `{outboundShippingCost: number\|null}` (null = ล้าง) → 200 · **ต้องมีแถว `ShipmentTracking` อยู่แล้ว ไม่สร้างแถวปลอม** (D-7/TD-010) → ไม่มี = 409 `NO_TRACKING_ROW` · 409 `SHIPPING_COST_NOT_ALLOWED` (CANCELLED/DRAFTED) · ไม่ผ่าน `updateShipmentTracking` (ซึ่งปฏิเสธใบ iShip active) |

**Route เดิมที่เปลี่ยน**
- `POST|PATCH /api/orders/[token]/ship` (**S1**) — body เพิ่ม `outboundShippingCost` (optional/nullable, ≥0, ≤99,999.99, ทศนิยม ≤2) · POST: ไม่ส่ง/null = เก็บ NULL · PATCH: **ไม่ส่งคีย์ = ไม่แตะ** / `null` = ล้าง / ตัวเลข = ตั้ง · response/error เดิมไม่เปลี่ยน · side effect: จอง INTENT `TRACKING`
- `POST /api/chat/conversations/[id]/messages` (**H2**) — `type:"TRACKING"` + `orderRefToken` ใหม่ (ประกอบจากฐาน: ใบ iShip active ก่อน ไม่ก็ `ShipmentTracking` ผ่าน `composeNotice('TRACKING')` · ไม่ติด `AUTO_NOTICE` · 202) · error ใหม่: 400 `ไม่พบคำสั่งซื้อนี้ในร้าน` · 409 `NO_TRACKING` · 409 `EMPTY_MESSAGE` (renderer ว่างทั้งข้อความ ใช้กับ `ORDER`/`APPOINTMENT`/`TRACKING`) · `ORDER`/`APPOINTMENT` ค่าตั้งต้นต้องเท่าเดิม ยกเว้น D-1 (`{รายการสินค้า}` มี "และอีก N รายการ" เมื่อหลายรายการ) และ D-2 (เงินใช้ `formatBaht`)
- `GET /api/chat/conversations` (**H1**) — item เพิ่ม `metaAiHoldUntilMs: number|null` (เฉพาะ MESSENGER/INSTAGRAM; server คืน primitive ไม่คืน boolean — client เทียบเวลา, TD-011) · `customerBehavior` = `{orders, counted, cancelledTotal, cancelledByBuyer, returnedParcels, problemOrders}` **เลิกฟิลด์ `completed`**
- `GET /api/chat/conversations/[id]/orders` (**H1**) — order เพิ่ม `autoNotify: [{kind, status, reason, createdAt, message:{deliveryStatus, failureReason}|null}]` (ไม่มี ledger = `[]` · สถานะส่งจริงมาจาก join `ChatMessage` สด)
- `GET /api/seller/iship/order-context` (**S1**) — เพิ่ม `manualShipment.outboundShippingCost`
- `GET /api/cron/chat-outbox` (`CRON_SECRET`) — sweeper ledger piggyback cron เดิม (ไม่เพิ่ม cron/`vercel.json` — TD-003) · response เพิ่ม `autoNotify:{…}` · **ห้ามยิงซ้ำ INTENT ที่ `claimedAt` มีค่า**

**Error code ใหม่:** `KIND_NOT_AVAILABLE` 409 · `TEMPLATE_CONFLICT` 409 · `SERVICE_JOB_NOT_STARTABLE` 409 · `NO_TRACKING_ROW` 409 · `SHIPPING_COST_NOT_ALLOWED` 409 · `NO_TRACKING` 409 · `EMPTY_MESSAGE` 409 (`SERVICE_JOB_ALREADY_CLOSED` / `APPOINTMENT_NOT_STARTED` ใช้รหัสเดิมของ 00073/00024)

**ตัวส่งอัตโนมัติ (ไม่ใช่ endpoint):** เริ่มจาก service ที่เปลี่ยนสถานะ (`order.service` / `iship.service.dispatchShipment` / `appointment.service` / `service-job.service`) จอง ledger INTENT ใน tx แล้วส่งด้วย `runAfterResponse` → `dispatchAutoNotify` · DEEP ผ่าน `chat.service.sendMessage` โหมด `system?: {shopId, autoReplyKind:'AUTO_NOTICE'}` + `senderUserId: string|null` (เช็ค `system.shopId === conversation.shopId` แทน authz ผู้ใช้ · ข้าม `pauseForHumanTakeover` และ `detectAutoOrderTrigger` — TD-005) · Meta/LINE ผ่านคิวขาออกเดิม (`enqueueOutbound`/`deliverRoom`; ไม่แก้ `chat-outbox.service.ts` — TD-004) · **นิยาม "ย้อนหลัง" (ไม่ส่ง) = `createdAt` กับเวลาบันทึกจริงต่างวันปฏิทินไทย (D-13) ไม่ใช่ต่างกันกี่ ms** · SERVICE_BOOKED ต้อง `serviceStart > now` (D-3: walk-in ไม่ส่ง) · เลขพัสดุใหม่ครั้งที่ 4+ ของใบเดียวกัน = `SKIPPED/RESEND_LIMIT` (D-4, TD-008) · ข้อความ IG ยาว: ย่อบรรทัดยาวสุดที่ไม่ใช่ลิงก์ (1000 bytes UTF-8, D-12)

---

### 7.29 หน้ายอดขายและกำไรร้านบริการ (`/api/seller/service-report/**`) — feature 00078

> เอกสารเต็ม: `docs/20 - Features/00078 - Service Report Redesign/{PRD,BRD,SRS,SDS,API,DATABASE,TestCase}.md` (สัญญาละเอียด = `API.md`) · ทั้ง 2 endpoint อ่านอย่างเดียว · `requireShopCapability('F1')` แล้ว `usesServiceFinanceRules(vertical)` ไม่ผ่าน → 404 · `Cache-Control: private, no-store`

| Method | Path | Capability | Purpose |
|---|---|---|---|
| GET | `/api/seller/service-report` | **F1** · ร้านบริการ | ข้อมูลหนึ่งช่วง (`getServiceReportData`) |
| GET | `/api/seller/service-report/day` | **F1** · ร้านบริการ | บิลของหนึ่งวัน (`getServiceReportDayBills`) |

**`GET /api/seller/service-report`** — `mode` (`daily`\|`monthly`) · `year` (2000–2100) · `month` (1–12 · บังคับเมื่อ daily) → 200 `{ mode, year, month?, labels[], closed[], closedCounts[], unclosed[], unclosedCounts[], cost[], expense[], futureFromIndex, prevSalesToDate, last14? }`
- ปิดงานแล้ว = ตามวันปิดงาน (ไม่มาตามนัด = เงินที่รับไว้ · หักคืนบางส่วน) · ยังไม่ปิดงาน = ตามวันเปิดบิล · ไม่นับ CANCELLED/RETURNED/DRAFTED · `expense` = ค่าใช้จ่าย + ค่าส่งขากลับของใบคืนที่รับแล้ว (นิยามเดียวกับ `finance-chart`)
- error: 400 query ผิด · 401 · 403 (ไม่ถือ F1) · 404 (ไม่ใช่ร้านบริการ)

**`GET /api/seller/service-report/day`** — `date=YYYY-MM-DD` (วันไทย · ต้องมีจริง เช่น `2026-02-31` → 400) → 200 `{ bills: [{ token, orderNo, buyerName, amount, closed }] }` — ปิดงานแล้วก่อน แล้วยังไม่ปิดงาน · ไม่คืนเบอร์/ข้อมูลติดต่อ

### 7.30 ขั้นตอนจัดส่งแบบส่งเอง (`/api/orders/[token]/{ship,dispatch,delivered}`) — feature 00080

> สถานะ: **สัญญาออกแบบแล้ว 2026-10-18 · ยังไม่ implement** (เขียนจาก SDS/API ของ 00080 + โค้ด `ship/route.ts` ปัจจุบัน) · สัญญาละเอียด = `docs/20 - Features/00080 - Manual Shipment Dispatch Steps/API.md` · ทุก route: session → `sessionUserId` → `canAccessShopWith(order.shopId, userId, 'S1')` · error body `{ error: string }` แบบ `/ship` เดิม · 401 / 403 / 404 `Order not found` · 409 ข้อความไทยเมื่อขั้นไม่ถูก (ไม่ใช่ 500) · ลง `src/lib/route-capabilities.ts` `{ POST: 'S1' }` ใน commit เดียวกับ route

| Method | Path | Cap | Purpose |
|---|---|---|---|
| POST | `/api/orders/[token]/ship` | **S1** | บันทึกเลขส่งเอง → 200 แถว Order ที่ **`status` ยัง `PENDING`** (ขั้น "รอจัดส่ง") · จอง notice TRACKING เฉพาะ timing `ON_SAVE` |
| PATCH | `/api/orders/[token]/ship` | **S1** | แก้เลข/ขนส่ง/ต้นทุน — รับ `PENDING` หรือ `SHIPPED` · ไม่แตะ `status` · 404 ไม่มีแถว tracking · 409 มี live iShip / สถานะอื่น |
| POST | `/api/orders/[token]/dispatch` | **S1** | "จัดส่งแล้ว" → 200 `{changed, order}` · `changed:false` = เป็น SHIPPED อยู่แล้ว (กดซ้ำ) · 409 ไม่ใช่ส่งเอง/ไม่ใช่ PENDING-SHIPPED · เขียน `dispatchedAt` + `OrderEvent MANUAL_DISPATCHED` · timing `ON_DISPATCH` ส่งเลขปัจจุบัน |
| POST | `/api/orders/[token]/delivered` | **S1** | "ส่งสำเร็จ" → 200 `{changed, alreadyClosed?, order}` · `alreadyClosed:true` = CONFIRMED อยู่แล้ว (ลูกค้า/ร้านปิดไปก่อน) · 409 PENDING / CANCELLED / iShip / ร้านบริการ · เขียน `OrderEvent SELLER_DELIVERED` + `runPostConfirmEffects` ครั้งเดียว |

body `/dispatch` `/delivered` = ไม่มี · `PATCH …/auto-notify/settings` เพิ่ม `trackingNoticeTiming` (ดู §7.29) · `GET …/auto-notify` และ `GET /api/seller/iship/order-context` ตอบค่า/ขั้น/ปุ่มที่กดได้เพิ่ม

### 7.31 จัดการ tag ของร้าน (`/api/shops/current/tags/**`) — feature 00083

> สถานะ: สัญญาออกแบบแล้ว 2026-10-21 · ยังไม่ implement · สัญญาละเอียด = `docs/20 - Features/00083 - Auto Tag By Keyword/API.md` · ทุก route: `requireShopCapability(session,'H3')` → Valibot `strictObject` → service → `jsonNoStore()` · error `{ error: CODE, message?, issues? }` · เขียนเมื่อร้านถูกล็อกแพ็กเกจ = 403 `SHOP_LOCKED` · ลง `route-capabilities.ts` + MATRIX ของ `role-contract.test.ts` ในคอมมิตเดียวกับ route

| Method | Path | Cap | Purpose |
|---|---|---|---|
| GET | `/api/shops/current/tags` | **H3** | `{tags[] (registered + unregistered, rooms), counts, limits}` |
| POST | `/api/shops/current/tags` | **H3** | `{name, keywords?, removeOnOrderCreate?}` → 201 `{tag}` · 409 `TAG_NAME_TAKEN` / `TAG_LIMIT_REACHED` (50) / `KEYWORD_TAG_LIMIT_REACHED` (20) · 400 `VALIDATION_ERROR` |
| PATCH | `/api/shops/current/tags/[tagId]` | **H3** | เปลี่ยนชื่อ (ไล่ทุกห้องของร้านใน tx) / แทนที่คำ / สวิตช์ → 200 `{tag, renamedRooms}` · 404 `TAG_NOT_FOUND` |
| DELETE | `/api/shops/current/tags/[tagId]` | **H3** | ถอดจากทุกห้อง + ลบกติกา → 200 `{ok, removedFromRooms}` |

**ตัวติด/ถอดอัตโนมัติ (ไม่ใช่ endpoint):** `applyKeywordTags(chatMessageId)` เรียกจาก 3 จุดเดียวกับ 00061 (`chat.service` · `chat-outbox.service` · webhook echo) ไม่ await · `removeTagsOnOrderCreated(order)` เรียกหลัง commit ใน `createOrder`/`promoteDraftCore` ไม่ throw · ไม่มี error ต้อง map ที่ route

### 7.32 Flash Express ตรง (`/api/seller/flash/**`, `/api/webhooks/flash/[secret]`, `/api/cron/flash-status-sync`) — feature 00084

> สถานะ: implement แล้ว (branch `integrate/flash-express` ยังไม่ merge) · สัญญาละเอียด = `docs/20 - Features/00084 - Flash Express Direct Integration/API.md` · ทุก route ฝั่งร้าน: `requireGeneralShop({cap, shopId: readIShipShopIdFromQuery})` (ร้านต้อง `ONLINE_SALES`) → Valibot → service → `flashJson()` (`private, no-store`) · error `{ error: { code, message, missing?, retryable? } }` แมปที่ `mapFlashError` (`src/lib/flash/route-helpers.ts`) ตัวเดียว (delegate `IShipServiceError` → `mapIShipError`) · ลง `route-capabilities.ts` คู่ไฟล์ route (OWNER-only ตัดสินในไฟล์ route ด้วย `requireFlashOwner` จาก `src/lib/flash/owner-guard.ts` → 403 `FORBIDDEN_ROLE`) · เมื่อ `OPEN_FLASH_EXPRESS` ไม่ใช่ `prod`/`uat` (หรือร้านไม่อยู่ใน `FLASH_PILOT_SHOP_IDS` ที่ตั้งไว้) service ที่ **เริ่มงานใหม่** โยน 404 `FEATURE_DISABLED`: `POST connection`, `price`, `pickups`, `shipments` (create) · `retry` · `resolve` · `preview` · `link` — ส่วน GET connection/settings, PUT settings, verify, webhook/sync, cancel, label, traces, unlink, pickups cancel, DELETE connection, webhook และ cron **ไม่ติด** gate (ร้านที่เชื่อมแล้วยังถอน/รับ webhook ได้)

| Method | Path | Cap | Purpose |
|---|---|---|---|
| GET | `/api/seller/flash/connection` | **S1** | `FlashConnectionView` (`available`, `connected`, `status`, `merchantIdMasked`, `merchantId` เต็มเฉพาะ OWNER, `keyLast4`, `labelSize`, `webhook`, `lastPickup`, …) |
| POST | `/api/seller/flash/connection` | **S2 + OWNER** | `{mchId, secretKey}` → พิสูจน์ `warehouses` ก่อนบันทึก → 201 (สร้างใหม่) / 200 `{connection, webhook}` · 422 `MERCHANT_NOT_FOUND`/`SIGN_INVALID` (บนเส้น `/connection*` เท่านั้น — เส้นอื่น 409) · 409 `MERCHANT_IN_USE`/`MERCHANT_CHANGE_NOT_ALLOWED` · **429 `RATE_LIMITED`** (key ผิด 1001/1002 ครบ 5 ครั้ง/15 นาที ต่อ user+ร้าน — `src/lib/flash/verify-rl.ts` นับใน process เดียว) |
| DELETE | `/api/seller/flash/connection` | **S2 + OWNER** | ปิด webhook ของเรา (best-effort) + ลบ key · ประวัติพัสดุอยู่ |
| POST | `/api/seller/flash/connection/verify` | **S2** (MANAGER ทำได้) | ทดสอบ · 1001/1002 → status `TOKEN_INVALID` ใน view (ไม่ใช่ error) · 429 `RATE_LIMITED` ใช้โควตาเดียวกับ connect |
| GET / PUT | `/api/seller/flash/settings` | **S1 / S2 + OWNER** | ค่าตั้งต้น (ที่อยู่ผู้ส่ง น้ำหนัก หมวด ตัวเลือก โหมด `createMode` `labelSize`) |
| POST | `/api/seller/flash/webhook/sync` | **S2 + OWNER** | อ่าน `infos` ก่อน → ตั้งเฉพาะชนิด `EMPTY` และ `OTHER_DEEP` (URL ของ Deep ที่ไม่ตรง secret ปัจจุบัน — ตั้งทับให้เองอัตโนมัติ) · `overrideKinds[]` (`status\|routes\|weight\|price\|courier`) ทับเฉพาะชนิด `EXTERNAL` ที่เจ้าของยืนยัน · `UNKNOWN` ไม่ทับเด็ดขาด · ตอบ `FlashWebhookReport` (host เท่านั้น) |
| GET | `/api/seller/flash/order-context` | **S1** | แผงสร้างพัสดุ Flash (+`activeElsewhere`) |
| POST | `/api/seller/flash/price` | **S1** | `{totalBaht, pricingTable: CONTRACT\|STANDARD}` |
| POST | `/api/seller/flash/shipments` | **S1** | 201 `ShipmentViewJson` ทุกผลที่แถวถูกสร้าง (FAILED/NEEDS_REVIEW อยู่ใน payload) · 409 `SHIPMENT_EXISTS`/`NEEDS_REVIEW` |
| GET | `/api/seller/flash/shipments/preview?pno=` | **S1** | สถานะปัจจุบันก่อนผูก · 422 `NOT_MERCHANT_PARCEL` |
| POST | `/api/seller/flash/shipments/link` | **S1** | ผูก pno → 201 `LINKED` · 409 `PNO_TAKEN` |
| POST | `/api/seller/flash/shipments/[id]/retry` | **S1** | FAILED เท่านั้น |
| POST | `/api/seller/flash/shipments/[id]/cancel` | **S1** | 409 `NOT_CANCELLABLE` (1015) สถานะคงเดิม |
| POST | `/api/seller/flash/shipments/[id]/resolve` | **S1** | `LINK_PNO {pno}` → 200 / `REOPEN {confirmNoExistingParcel:true}` → 201 |
| POST | `/api/seller/flash/shipments/[id]/unlink` | **S1** | LINKED เท่านั้น |
| GET | `/api/seller/flash/shipments/[id]/label` | **S1** | PDF (ตรวจ `%PDF`) ตาม `labelSize` |
| GET | `/api/seller/flash/shipments/[id]/traces` | **S1** | ไทม์ไลน์ (ไม่รวม raw) |
| POST | `/api/seller/flash/pickups` · `/pickups/[id]/cancel` | **S1** | เรียกรถ (201) / ยกเลิกด้วย `currentTicketPickupId` |
| POST | `/api/webhooks/flash/[secret]` | (class WEBHOOK) | secret→sha256→บัญชี FLASH · secret ไม่รู้จัก **404 body ว่าง** · body >256KB / อ่าน-parse ไม่ได้ **200 success โดยไม่เขียน** · `mchId` ไม่ตรงบัญชีหรือ sign ผิด **401** `{"errorCode":"0","state":"unauthorized"}` · สำเร็จ **200** `{"errorCode":"1","state":"success"}` · ล้มชั่วคราว **503** `{"errorCode":"0","state":"retry"}` · `?k=<kind>` เป็น hint ชนิด |
| GET | `/api/cron/flash-status-sync` | (class CRON) | `Bearer CRON_SECRET` เต็มสตริง (env ว่าง = 401) · `routesBatch` ≤500 ตัวอักษร/คำขอ · throttle 15 นาที/ร้าน · ≤40 ร้าน/รอบ · `maxDuration` 120 |

**ส่วนที่เปลี่ยนของ endpoint เดิม:** `POST /api/seller/iship/labels/bulk` — ใบ Flash เข้า `x-skipped-detail` (พิมพ์ทีละใบ) · `GET /api/orders/[token]/shipment-evidence` — แถว `flash_pod` + `pod` whitelist · `GET /api/chat/shop-context` — บล็อก `flash` · `PATCH /api/orders/[token]/ship` (§7.5/§7.30) — "ปฏิเสธเมื่อมี live iShip" ครอบใบ Flash ที่ live ด้วย (นิยามกลาง `CREATED ∧ !isDryRun`)

### 7.33 ปิด/เลิกปิดพัสดุที่มีปัญหา (`/api/seller/shipments/[id]/problem-close`) — feature 00085

> สถานะ: implement แล้ว (branch `feat/00085-close-problem-parcel` ยังไม่ merge) · สัญญาละเอียด = `docs/20 - Features/00085 - Seller Closes Problem Parcel/API.md` · ไฟล์ `src/app/api/seller/shipments/[id]/problem-close/route.ts` + `src/services/parcel-close.service.ts` + SSOT pure `src/lib/parcel-close.ts` · `dynamic = "force-dynamic"` · ตอบผ่าน `ishipJson` (`private, no-store`) · ใช้ได้กับพัสดุขาไปทั้ง iShip และ Flash (ไม่ผูก provider)

ทุกเมธอด: `requireGeneralShop({cap:'S1', shopId: readIShipShopIdFromQuery(request)})` → (POST) Valibot `ParcelCloseBodySchema` (§10.23) → service · `?shopId=` ที่ query · error body `{ error: { code, message }, preview? }` (`preview` เฉพาะ `OUTCOME_CHANGED`) · service โยน `ParcelCloseError` → `mapParcelCloseError()` ในไฟล์ route (`Record<ParcelCloseErrorCode, number>` — เพิ่ม code แล้วลืมแมป = tsc แดง) · error อื่น fallback `mapIShipError` (500 + `console.error`)

| Method | Path | Cap | Purpose |
|---|---|---|---|
| GET | `/api/seller/shipments/[id]/problem-close` | **S1** | preview ผลตัดสิน **ไม่เขียนอะไร** · ตอบ 200 เสมอแม้ปิดไม่ได้ (`eligible:false` + `blockedBy`) เพื่อให้ UI ซ่อนปุ่ม |
| POST | `…/problem-close` | **S1** | ปิด — body `{reason, note?, expectedOutcome, refunded?}` → 200 `{closed:true, outcome, basis, excludesRevenue, shipment: ShipmentViewJson}` |
| DELETE | `…/problem-close` | **S1** | เลิกปิด (ล้างทั้ง 8 คอลัมน์) → 200 `{reopened:true, shipment: ShipmentViewJson}` |

**GET 200 (`ParcelClosePreview`):** `{eligible, blockedBy: ParcelCloseBlockCode|null, outcome, basis, deliveredAt: ISO|null, eventCount, paymentIsCod, needsRefundAnswer, effect:{countsAsSale: boolean|null, outboundShippingCostKept:true}, shippingCost: OutboundShippingCost}` — `countsAsSale`: `needsRefundAnswer ? null : false` (A → false · B+COD → false · B+โอน → null ขึ้นกับคำตอบ) · `shippingCost` คำนวณด้วย `dropCodFee:true` (ใบไม่นับไม่รวม codFee)

**ลำดับใน `closeParcelProblem`:** โหลดแถว + เทียบ `shipment.shopId` → `canCloseParcelProblem` → คำนวณ preview (outcome/basis ใหม่ทุกครั้ง) → `expectedOutcome` ≠ outcome = `OUTCOME_CHANGED` → `needsRefundAnswer` ∧ ไม่มี `refunded` = `REFUND_ANSWER_REQUIRED` → `excludes = parcelCloseExcludesRevenue(...)` → `$transaction`: conditional `updateMany` + `recordOrderEvent('PARCEL_PROBLEM_CLOSED', meta {outcome, closeReason, closeNote?, basis, refunded})` · **ไม่แตะ `Order.status`/Trust Score/`OrderReturn`**

| code | HTTP | เมื่อ |
|---|---|---|
| `VALIDATION` | 400 | body ไม่ผ่าน Valibot (รวม `OTHER` ไม่มี `note` 5-200) |
| `REFUND_ANSWER_REQUIRED` | 400 | ผล B + ไม่ใช่ COD + ไม่ส่ง `refunded` |
| (guard) | 401 / 403 `FORBIDDEN` / 403 `NOT_ELIGIBLE` | ไม่ล็อกอิน / ไม่ใช่สมาชิกร้านหรือไม่มี S1 / ร้านไม่ใช่ `ONLINE_SALES` |
| `NOT_FOUND` | 404 | ไม่มีพัสดุ หรือ `shipment.shopId` ไม่ตรงร้านที่ guard ได้ |
| `ALREADY_CLOSED` | 409 | ปิดซ้ำ / แพ้ conditional update ให้คำขอที่มาก่อน |
| `NOT_IN_PROBLEM` | 409 | ไม่อยู่กองปัญหา (`holdsParcelProblem(...,false)` เป็น false — รวมสถานะเปลี่ยนระหว่างอ่านกับเขียน และเป็น fallback เมื่อแพ้ update แต่อ่านใหม่แล้วปิดได้) |
| `NOT_FORWARD` / `NOT_ACTIVE` | 409 | พัสดุขากลับ / `status≠CREATED` หรือ dry-run |
| `ORDER_FINISHED` | 409 | ออเดอร์ CANCELLED/RETURNED/DRAFTED (ทั้งปิดและเลิกปิด) |
| `NOT_SHIPPED_MODE` | 409 | `fulfillmentMode ≠ SHIPPED` |
| `SERVICE_SHOP_UNSUPPORTED` | 409 | ด่านสำรองที่ service (ปกติ guard ตอบ 403 ก่อน) |
| `OUTCOME_CHANGED` | 409 | `expectedOutcome` ≠ ผลที่ server คำนวณ — body มี `preview` ใหม่ให้ UI วาดกล่องผลใหม่ |
| `NOT_CLOSED` | 409 | `DELETE` ใบที่ไม่ได้ปิด (รวมแพ้ update) |
| อื่น ๆ | 500 | `console.error` ใน `mapIShipError` ข้อความทั่วไป ไม่รั่ว stack |

**ความพร้อมกัน:** POST = `updateMany` WHERE `id ∧ status='CREATED' ∧ isDryRun=false ∧ direction='FORWARD' ∧ problemClosedAt IS NULL ∧ carrierStatus=<ค่าที่อ่านมา> ∧ problemAt=<ค่าที่อ่านมา> ∧ order.status NOT IN (CANCELLED,RETURNED,DRAFTED)` — คำขอพร้อมกันได้ผู้ชนะ 1, `OrderEvent` 1 แถว (อยู่ใน tx เดียวกัน) · count=0 → อ่านซ้ำแล้วจัดประเภทด้วย `canCloseParcelProblem` · DELETE = `updateMany` WHERE `problemClosedAt IS NOT NULL ∧ status='CREATED' ∧ direction='FORWARD' ∧ order.status NOT IN (...)` + event `PARCEL_PROBLEM_REOPENED` (meta `{outcome, closeReason}`) ใน tx เดียว · ไม่มี rate limit เพิ่ม

**ตัวเขียน carrier ไม่แตะคอลัมน์ปิด:** `iship.service` / `flash-status.service` / `flash-shipment.service` / `flash-ops.service` เขียนเฉพาะคอลัมน์ carrier/วันที่ write-once — ปิดแล้วกองไม่ขยับแม้ขนส่งส่งสถานะมาต่อ (สาขา "ปิดแล้ว" ใน `deriveShippingStage` อยู่เหนือทุกสาขาพัสดุ)

### 7.34 งานพนักงานร้านบริการ (`/api/orders/[token]/{start,finish,assign,assign/claim,close}` · `/appointments/carry-over` · `/api/expenses/mine/**` · ส่วนที่เปลี่ยน) — feature 00086

> สถานะ: **implement ครบบน branch (ยังไม่ merge · sync 2026-10-29 · มติ UX 2026-10-30)** · สัญญาละเอียด = `docs/20 - Features/00086 - Service Staff Workflow/API.md` v1.1 · ร้าน `SERVICE_QUEUE` เท่านั้น · ด่านรายคน `memberCanCloseJob` / `memberCanRecordStaffExpense` (`src/lib/shop-permissions.ts`) อ่าน flag สดจาก `ShopMember` ทุกคำขอ · ช่างล้วน (`isTechnicianOnly`) จำกัด "งานของตัวเอง" ที่ service (ซ้ำใน `WHERE`) · 🛑 รับงาน = `assign/claim` (`[token]/claim` เป็น OTP claim ของผู้ซื้อ 00015)

| Method | Path | Cap / ด่าน | สรุป |
|---|---|---|---|
| PATCH · DELETE | `/api/business/shops/[shopId]/members/[memberId]` | T2 | + `canCloseJob`, `canRecordExpense` · 400 `STAFF_FLAGS_NOT_AVAILABLE` / `CLOSE_JOB_NEEDS_START_ROLE` · response + `unassignedJobCount` (งานเปิดที่ปลดเพราะไม่ใช่ช่างแล้ว/ถูกลบ) |
| POST | `/api/business/shops/[shopId]/transfer` | เดิม | ล้าง flag ผู้รับโอน + ปลดงาน · response + `unassignedJobCount` |
| POST/GET | `/api/shops/current/invite-links` · POST `/api/business/shops/[shopId]/invites` | T2 | + flag สองตัว (ผู้รับได้ตามนั้น) |
| POST | `/api/orders` | O2s | งานบริการที่ส่งนัด: `arrivalMode` บังคับ (`BOOKED` ต้องมีคิว/วัน/เวลา · `WALK_IN` ต้องมีคิว เวลา = server · ไม่เก็บมัดจำ · ไม่จองข้อความอัตโนมัติใด ๆ) · ไม่ส่งนัด = ยังไม่ระบุเวลา (null) · `assignedUserId?` (ต้องถือ TECHNICIAN · event `SERVICE_ASSIGNED` · ไม่แจ้งเตือน) |
| PATCH | `/api/orders/[token]/appointment` | O3 | + `arrivalMode?` · ใบยังไม่ระบุเวลา: `WALK_IN` ("เริ่มงานเลย") / ไม่ส่ง = BOOKED · เลื่อนนัดไม่เปลี่ยน |
| POST | `/api/orders/[token]/start` | O4 (+ ช่างล้วนต้องเป็นผู้รับผิดชอบ) | + `{photoFileIds?≤10, note?≤1000}` ตามโหมดรูปของร้าน · เริ่มแล้ว = `alreadyStarted` ก่อนตรวจรูป · ไม่แจ้งเจ้าของ/ผู้ดูแล (มติ 2026-10-30) |
| POST | `/api/orders/[token]/finish` | O4 (+ ช่างล้วน) | **ใหม่** · `serviceFinishedAt` + record AFTER + `SERVICE_FINISHED` · ไม่แตะเงิน · AutoNotify `SERVICE_FINISHED` เมื่อร้านเปิดให้ลูกค้าเห็นรูป |
| POST / DELETE | `/api/orders/[token]/assign` | O2s | **ใหม่** มอบ/เปลี่ยน/เอาออก (ผู้ถูกมอบต้องถือ TECHNICIAN · ล็อกแถวสมาชิก) |
| POST | `/api/orders/[token]/assign/claim` | O4 + ถือ TECHNICIAN | **ใหม่** รับงานที่ยังว่าง · ไม่แจ้งเจ้าของ/ผู้ดูแล (มติ 2026-10-30) · พร้อมกัน → 409 `SERVICE_JOB_ALREADY_ASSIGNED` + `assigneeName` · ไม่ถือช่าง → 403 `SERVICE_JOB_CLAIM_TECHNICIAN_ONLY` |
| POST | `/api/orders/[token]/close` · `/appointment/outcome` | O4 + `memberCanCloseJob` | ไม่ผ่าน = 403 `FORBIDDEN_ROLE` · ช่างล้วน: 403 `SERVICE_JOB_NOT_ASSIGNEE` / 409 `SERVICE_JOB_UNASSIGNED` / 409 `SERVICE_JOB_NOT_FINISHED` · `NO_SHOW` หลังเริ่มงาน → 409 `SERVICE_JOB_NO_SHOW_AFTER_START` (ทุกบทบาท) |
| GET | `/api/shops/current/service-staff` | O2s | **ใหม่** รายชื่อฝ่ายช่าง `{staff:[{userId, displayName}]}` · `?shopId=` · ร้านอื่น `[]` |
| PATCH | `/api/shops/current/service-job-photo-settings` | Q2 | **ใหม่** `{mode?, buyerVisible?}` (อย่างน้อย 1) · NONE ⇒ buyerVisible false |
| GET | `/api/shops/current/appointments/carry-over` | Q1 | **ใหม่** `{items, unscheduled}` ของผู้เรียก (ค้างจากวันก่อน · ยังไม่ระบุเวลา) · แถวทรงเดียวกับ `/appointments/day` (ตัวตัดเงิน `toAppointmentDayPayload` ร่วมกัน) |
| GET | `/api/shops/current/appointments/day` | Q1 | แถว + `assignee {userId, displayName}` · `serviceStartedAt/FinishedAt/ClosedAt` · `arrivalMode` |
| GET/POST · PATCH/DELETE | `/api/expenses/mine` · `/api/expenses/mine/[id]` | คลาส MEMBER + `resolveStaffExpenseAccess` | **ใหม่** เฉพาะ `createdByUserId = ฉัน` · ของคนอื่น = 404 · ไม่มีร้าน active = 409 `NO_SHOP` · เจ้าของ 403 · ไม่มียอดรวม · แจ้งเจ้าของ |
| GET | `/api/expenses` | F1 | + `createdByName` ("บันทึกโดย") |
| GET · POST | `/api/notifications` · `/api/notifications/read` · GET `/api/app/notifications` | SELF | โดเมน seller เห็นแถวส่วนตัว + แถวร้านที่ยังมีสิทธิ์ · โดเมน/แอปผู้ซื้อเห็นเฉพาะแถวส่วนตัว · read รับ `shopId?` |

ผลข้างเคียง: แจ้งเตือน `Notification` ผูก `shopId` — `service_job_finished|closed` → เจ้าของ ∪ ผู้ดูแล (MANAGER) − คนกด (มติ 2026-10-30: ด่าน `SERVICE_JOB_NOTIFY_EVENTS`/`shouldNotifyServiceJob` · รับงาน/เริ่มงานไม่แจ้งแล้ว ยังอยู่ในไทม์ไลน์ `OrderEvent` · kind `service_job_claimed|started` คงไว้อ่านแถวเก่า) · `staff_expense` → เจ้าของเท่านั้น − คนกด · push `{type, url, shopId}` หลัง commit · หน้า `/notifications` ร้านตัด activity "ปิดงาน" ที่ซ้ำแถว `service_job_closed` · `/o/[token]` ได้ `serviceJobPhotos {records, afterPending}` เฉพาะร้านเปิด `serviceJobPhotosBuyerVisible` ∧ mode ≠ NONE (ไม่มีชื่อพนักงาน) · ข้อจำกัดที่ยอมรับ: URL รูปเปิดตรงได้ · ไม่ตรวจผู้อัปโหลด fileId

### 7.35 ส่งยอดขายให้ Meta (`/api/shops/meta-capi/**`, `/api/cron/meta-capi`) — feature 00089

> สถานะ: ขึ้น `main` แล้ว (#228 `b1538b754` 2026-11-14 · ขยายใน #230/#231/#234 · 00097 เพิ่มตัวกรอง — §7.38) · สัญญาละเอียด = `docs/20 - Features/00089 - Meta Conversion API/API.md` · ไฟล์ `src/app/api/shops/meta-capi/**/route.ts` (6 ไฟล์ · 9 เมธอด) + `src/services/meta-capi-settings.service.ts` + `src/lib/meta-capi/route-helpers.ts` · `dynamic = "force-dynamic"` · ทุก response `Cache-Control: private, no-store, max-age=0, must-revalidate`

ทุกเมธอด: `requireShopCapability(session,'X9')` (ร้าน active ของ session · ไม่มี `?shopId=`) → Valibot (`Capi*Schema` · §10.24) → service (`gate()` = `isMetaCapiEnabled(shopId)` ไม่ผ่าน → `FEATURE_DISABLED` 404 · ตรวจเพจ/dataset ของร้านนี้เสมอ — ของร้านอื่น/ไม่ใช่ Messenger/เพจไม่ `ACTIVE` = `NOT_FOUND`) · error ฟีเจอร์ = `{ error, code }` · `capiRun` แปลง `CapiError`→HTTP (`Record<CapiErrorCode, number>` — เพิ่ม code ลืมแมป = tsc แดง) · error อื่น = 500 (`console.error` ไม่ log body/token)

| Method | Path | Cap | สรุป |
|---|---|---|---|
| GET | `/api/shops/meta-capi` | **X9** | `{pages:[{channelId, name, avatarUrl, setting, datasets: n, anyStopped, sent7d}]}` เพจ Messenger `ACTIVE` ของร้าน |
| GET | `/api/shops/meta-capi/[channelId]` | **X9** | `{channelId, name, avatarUrl, setting, eventOptions, datasets:[{id, datasetId, source, label, events, status, stoppedReason, stoppedAt, hasToken}]}` · ไม่มี token |
| PUT | `/api/shops/meta-capi/[channelId]` | **X9** | body `{enabled?, purchaseAt?, countPromotedDraft?, eventOptions?}` → `{setting}` · `eventOptions` แทนทั้งก้อน · เปิดจากปิดตั้ง `enabledAt` ใหม่ |
| POST | `…/[channelId]/datasets` | **X9** | body `{source:'PAGE'\|'MANUAL', datasetId?, token?, label?, events?}` → **201** `{dataset}` · PAGE = `POST {GRAPH_BASE}/{pageId}/dataset` ด้วย token เพจ |
| PATCH · DELETE | `…/datasets/[datasetRowId]` | **X9** | PATCH `{label?, events?, token?}` (token เฉพาะ MANUAL → ปลุก `ACTIVE`) · DELETE → `{ok:true}` (คิวหายตาม) |
| POST | `…/datasets/[datasetRowId]/test` | **X9** | body `{testEventCode?}` → `{ok, unverified?, eventsReceived?, message}` (200 เสมอ) · **ไม่เข้าคิว** · มี code = Purchase ฿1 ด้วย PSID ห้องล่าสุด · ไม่มี = ตรวจ token (`GET /{datasetId}?fields=id`) |
| POST | `…/datasets/[datasetRowId]/resume` | **X9** | ปลุก dataset `PAGE` ที่ `STOPPED` → `{dataset}` · ไม่เรียก Meta · (UI ปัจจุบันไม่เรียก — ทางที่ UI ใช้คือเชื่อมเพจใหม่) |
| GET | `…/[channelId]/log` | **X9** | `?status&eventKey&conversation&order&cursor&take` → `{rows:[{id, createdAt, eventKey, datasetLabel, datasetId, value, status, reason, attempts, sentAt, customer, order, ad}], nextCursor}` · `conversation`/`order` + `sentAt` เพิ่มโดย 00097 (§7.38) · ไม่มี `psid`/`lastRequest`/`lastResponse` |
| GET | `/api/cron/meta-capi` | CRON | ดู §7.20 |

| code | HTTP | เมื่อ |
|---|---|---|
| `INVALID_INPUT` | 400 | Valibot/ค่าผิด (รวมแท็กไม่ใช่ของร้าน · กฎเกิน 20 · มูลค่านอก 0–10,000,000 · token ผิดรูป) |
| `TOKEN_REQUIRED` | 400 | MANUAL ไม่มี token |
| `NO_CONVERSATION` | 400 | ทดสอบมี code แต่เพจไม่มีห้อง Messenger |
| `PAGE_EVENTS_PERMISSION` | 400 | ขอ dataset ด้วย token เพจแล้ว Meta ตอบกลุ่มไม่มีสิทธิ์ / ถอดรหัส token เพจไม่ได้ |
| `META_ERROR` | 400 | Meta error อื่น · id ผิดรูป · ถอดรหัส token ไม่ได้ |
| `NOT_FOUND` · `FEATURE_DISABLED` | 404 | เพจ/dataset ไม่ใช่ของร้าน-ไม่ใช่ Messenger-ไม่ ACTIVE · ฟีเจอร์ปิด |
| `DATASET_LIMIT` · `DATASET_DUPLICATE` | 409 | ครบ 3 ตัว · `(shopChannelId, datasetId)` ซ้ำ |
| (guard) | 401 / 404 `NO_SHOP` / 403 `FORBIDDEN` / 403 `FORBIDDEN_ROLE` | ไม่ล็อกอิน / ไม่มีร้าน / ไม่ใช่สมาชิก / ไม่ใช่เจ้าของ |

**ขาออกไป Meta:** `POST {GRAPH_BASE}/{datasetId}/events` (Bearer · body `action_source:'business_messaging'` · `messaging_channel:'messenger'` · `user_data:{page_id, page_scoped_user_id}` เท่านั้น · `event_id = dedupeKey` · THB) · `GRAPH_BASE = https://graph.facebook.com/v21.0` · `2xx ∧ events_received ≥ 1` = สำเร็จ

**ผลข้างเคียงบน endpoint เดิม:** ไม่เปลี่ยนสัญญาของ endpoint เดิมใด ๆ — เพิ่มการเรียก `enqueue*` (ไม่ throw) หลัง commit ในบริการเดิม 13 ไฟล์ (ดู SDS §3.2) · `upsertChannel` (`shop-channel.service.ts` ตอนเชื่อมเพจที่มีแถวอยู่แล้ว) ปลุก dataset PAGE ที่ `STOPPED` ในธุรกรรมเดียวกัน · `pushMetaCapiStopped` ส่ง push `{type:'channel-health', url:'/settings/capis'}` ให้ผู้ถือ `H3`

---

### 7.36 Custom Audience ลูกค้าที่ซื้อแล้ว (`/api/shops/meta-audience/**`, `/api/meta-audience/**`, `/api/cron/meta-audience`) — feature 00092

> สัญญาละเอียด = `docs/20 - Features/00092 - Purchaser Custom Audience Sync/API.md` · ทุกเมธอด `requireShopCapability(session,'X9')` · `force-dynamic` · `Cache-Control: private, no-store` · ฟีเจอร์ปิด = 404 `FEATURE_DISABLED` · error = `{error, code}` (`audienceRun` แปลง `AudienceError`) · ไม่มี token ในคำตอบ

| เมธอด | path | สิทธิ์ | สรุป |
|---|---|---|---|
| GET | `/api/shops/meta-audience` | **X9** | `{connection: null \| {adAccountId, adAccountName, tokenSource, tokenExpiresAt, audienceId, audienceName, enabled, enabledAt, backfilledAt, status, stoppedReason, lastSyncedAt, hasToken, counts:{synced,pending}, adsManagerUrl, termsUrl}}` |
| PUT | `/api/shops/meta-audience` | **X9** | body `{enabled}` → สถานะ · 409 `NOT_CONNECTED`/`CONNECTION_STOPPED` · ปิด = หยุดส่ง ไม่ลบ audience |
| DELETE | `/api/shops/meta-audience` | **X9** | ตัดการเชื่อม + ล้างแถวสมาชิก → `{ok}` |
| POST | `/api/shops/meta-audience/connect` | **X9** | body `{mode:'MANUAL', adAccountId, token}` หรือ `{mode:'OAUTH', adAccountId}` (ใช้ token ใน cookie พัก) → สถานะ · 400 `TOKEN_INVALID`/`AD_ACCOUNT_INVALID`/`PENDING_EXPIRED` |
| GET | `/api/shops/meta-audience/accounts` | **X9** | `{accounts:[{adAccountId,name,accountStatus}]}` จาก token ที่พัก |
| GET | `/api/meta-audience/connect` | **X9** | 302 ไป Facebook (`scope=ads_management`) · คนนอก `FB_CHAT_ROLE_USER_IDS` = 403 `NOT_ROLE_USER` |
| GET | `/api/meta-audience/callback` | **X9** | 302 → `/settings/capis?audience={choose_account\|cancelled\|state_mismatch\|no_code\|no_ad_account\|error}` |
| GET | `/api/cron/meta-audience` | CRON | ดู §7.20 |

**ผลข้างเคียงบน endpoint เดิม:** ไม่เปลี่ยนสัญญา — `enqueueOrderCapiAfterCommit` (`meta-capi.service.ts`) เรียก `markOrderPurchaserAfterCommit` (ไม่ throw) ท้ายฟังก์ชัน ⇒ ทุก call site ของ 00089 ครอบคลุมโดยอัตโนมัติ · เพิ่ม `ads_management`/`ads_read` ใน `PENDING_REVIEW_SCOPES` (เฉพาะบัญชี role) · push `pushMetaAudienceStopped`/`pushMetaAudienceTokenExpiring` ให้ผู้ถือ `X9`

### 7.37 บอทติดตามยอดขาย (`/api/shops/current/sales-follow-bot/**`, `/api/chat/conversations/[id]/follow-bot/**`, `/api/cron/sales-follow-bot`) — feature 00095

> implement แล้ว **9 route file · 11 เมธอด** (ไม่ใช่ 12 ตามร่างก่อนเขียนโค้ด) · สัญญาละเอียด `docs/20 - Features/00095 - Sales Follow Bot/API.md` · ทุก route `force-dynamic` + `Cache-Control: private, no-store` (`jsonNoStore`) · กลุ่ม `/shops/current/**` = `requireShopCapability(session,'H2')` แล้ว `featureGate(shopId, vertical)` · กลุ่ม `/chat/conversations/[id]/**` ใช้ **ร้านเจ้าของห้อง** (`resolveConversationShopId`) ไม่ใช่ร้านที่ active (กล่องแชทรวม 00037 · permission-gate-follows-the-row) · ทุก query กรอง `shopId` · error รูปแบนราบ `{ error, ... }`

| เมธอด | path | สิทธิ์ | สรุป |
|---|---|---|---|
| GET | `/api/shops/current/sales-follow-bot/bots` | **H2** | `{ bots: BotDto[] }` (ไม่รวมที่ลบ · ใหม่สุดก่อน) |
| POST | `…/bots` | **H2** | body `{name, salesStatuses?, tags?, tagMatch?, channelIds, steps, finalAction?, finalDelayMin?, replyHandoff?}` → **201** `BotDto` · บอทใหม่ `CLOSED` เสมอ (ไม่รับ `status`) · ตรวจชนช่องทางกับบอทที่ไม่ปิดแม้ตัวเองปิด **⚠ 2026-11-17 (00095 FR-FA-8): salesStatuses/tags/tagMatch ถูกแทนที่ด้วย conditionMatch + conditionRules — ดูหัวข้อท้ายไฟล์ "00095 FR-FA-8"** |
| GET | `…/bots/[id]` | **H2** | `BotDto` · ไม่พบ/ของร้านอื่น/ลบแล้ว = 404 |
| PATCH | `…/bots/[id]` | **H2** | ส่งเฉพาะที่แก้ (`steps` ส่งทั้งชุด) + `expectedUpdatedAt` (ISO) → `BotDto & {stoppedRuns}` · **โครงรอบเปลี่ยน** (`stepStructureKey` = จำนวนรอบ + ลำดับชนิดชิ้น) → `structureRev+1` + หยุด run ที่ตามอยู่ `BOT_EDITED` + บรรทัดระบบ ในธุรกรรมเดียว · แก้ถ้อยคำ/รูป/`delayMin`/ชื่อ/`finalAction`/`finalDelayMin`/`replyHandoff` = ไม่หยุด **⚠ 2026-11-17 (00095 FR-FA-8): salesStatuses/tags/tagMatch ถูกแทนที่ด้วย conditionMatch + conditionRules — ดูหัวข้อท้ายไฟล์ "00095 FR-FA-8"** |
| DELETE | `…/bots/[id]?expectedUpdatedAt=` | **H2** | soft delete (`deletedAt`) + หยุด run ทั้งหมด `BOT_DELETED` → `{deleted:true, stoppedRuns}` · ประวัติ `SalesFollowSend` ยังอยู่ |
| PUT | `…/bots/[id]/status` | **H2** | body `{status:'CLOSED'\|'TESTING'\|'ACTIVE', testRoomIds?, expectedUpdatedAt}` → `BotDto` · `TESTING` ต้องมี `testRoomIds` 1..20 (แทนที่ชุดเดิม · ต้องเป็นห้องของร้านบนช่องทางของบอท) · `TESTING`/`ACTIVE` ตรวจชนช่องทางซ้ำ · run ที่อยู่ก่อนถูกประเมินรอบ tick ถัดไป (ไม่หยุดทันที) |
| GET | `…/options` | **H2** | `{ channels[] (MESSENGER/INSTAGRAM/LINE · ไม่มี DEEP), tags[{key,name}], stages[{key,label}], limits (= SALES_FOLLOW_LIMITS), variables, quickMessages[{id,title,bodyPreview,thumbUrl,imageCount}] }` |
| GET | `…/test-rooms?channelIds=a,b&q=` | **H2** | `{ rooms[≤20] }` เรียง `lastInboundAt` ล่าสุดก่อน · `channelIds` 1..50 uuid (ผิด = 400 `VALIDATION_ERROR` `CHANNELS_REQUIRED`) · `q` ตัด 60 ตัวอักษร escape `% _ \` · ห้อง spam/ซ่อนไม่ขึ้น |
| GET | `…/sends?cursor=&limit=` | **H2** | `{ items: SendHistoryItem[], nextCursor }` keyset `(createdAt DESC, id DESC)` · `limit` ค่าตั้งต้น 50 clamp 1..50 (ไม่ใช่ตัวเลข = 50) · **cursor ปลอม/พัง = 200 `{items:[],nextCursor:null}` ไม่ใช่ 400/500** · `step` เริ่ม 1 · `botName` = "บอทที่ถูกลบแล้ว" เมื่อบอทหาย |
| GET | `/api/chat/conversations/[id]/follow-bot` | **H1** | แผงในห้อง: `{available:false}` (ห้อง `DEEP` · ร้านนอกรายชื่อ · ไม่ใช่ ONLINE_SALES) หรือ `{available:true, run: null \| {runId, botName, stageLabel, holdReason, holdText, awaitingShop, canStop, steps[{index,state,delayMin,sentAt,dueAt,reasonText}]}}` · ซ่อน run ที่ `decideRun` (ตัวเดียวกับ engine) บอกว่าจะหยุดด้วย `CUSTOMER_REPLIED`/`TAG_REMOVED` ทันทีโดยไม่รอ tick |
| POST | `/api/chat/conversations/[id]/follow-bot/stop` | **H2** | หยุดบอทห้องนี้ (`ADMIN_STOPPED` + `stoppedByUserId`) → `{stopped:boolean}` · idempotent (ไม่มี run/กดซ้ำ = `false` ไม่ error ไม่เขียนบรรทัดซ้ำ) · **ไม่ผ่าน `featureGate` โดยตั้งใจ** (ร้านที่ถูกถอดยังหยุดบอทค้างได้) |
| GET | `/api/cron/sales-follow-bot` | CRON | `Bearer ${CRON_SECRET}` (ว่าง = 401) · `maxDuration` 60 · `runSalesFollowTick` ไม่ throw (ผลคืนเป็น JSON สรุป) · แยกจาก `chat-outbox` โดยตั้งใจ — ดู §7.20 |

**`BotDto`:** `{id, name, status, salesStatuses[], tags[{key,name,missing}], tagMatch, channelIds[], channels[], testRoomIds[], steps[{delayMin, parts[], adOnly}], totalDelayMin, structureRev, updatedAt, warnings[{code:'TAG_MISSING',keys[]}], activeRunCount}` · `adOnly`/`totalDelayMin` คำนวณ ไม่เก็บ · `expectedUpdatedAt` ต้องเทียบเท่า `updatedAt` (ms) — ไม่ตรง = 409 `BOT_STALE` **⚠ 2026-11-17 (00095 FR-FA-8): salesStatuses/tags/tagMatch ถูกแทนที่ด้วย conditionMatch + conditionRules — ดูหัวข้อท้ายไฟล์ "00095 FR-FA-8"**

**error (`route-errors.ts::salesFollowErrorResponse`):** 400 `VALIDATION_ERROR` `{issues:[{code,path,stepIndex?,partIndex?,name?}]}` (รหัสดู §10.26) · 400 `CHANNEL_NOT_FOUND` (ไม่มี/ของร้านอื่น/DEEP ตอบเหมือนกัน) · 400 `TAG_NOT_FOUND` `{names[]}` · 400 `TEST_ROOMS_REQUIRED` / `TEST_ROOMS_TOO_MANY` / `TEST_ROOM_NOT_FOUND` · 403 `FEATURE_NOT_ENABLED` (ร้านนอก `SALES_FOLLOW_BOT_SHOP_IDS`) · 403 `FORBIDDEN_ROLE` (บทบาทไม่ถือ H1/H2) · 404 `NOT_FOUND` · 409 `NOT_AVAILABLE_FOR_SHOP` (ไม่ใช่ `ONLINE_SALES`) · 409 `BOT_STALE` `{currentUpdatedAt}` · 409 `CHANNEL_CONFLICT` `{conflicts:[{channelId,botId,botName}]}` · 500 `INTERNAL_ERROR` (log เฉพาะชื่อชนิด error — ไม่ log ข้อความ/ข้อมูลลูกค้า)

**กฎ `CHANNEL_CONFLICT` ("1 ช่องทาง 1 บอทต่อสถานะ" · `conflicts.ts::findChannelConflicts` ฟังก์ชันเดียวทั้ง client/server):** ชนเมื่อมีบอทอื่นที่ยังไม่ลบ+ไม่ `CLOSED` ใช้ช่องทางร่วมกัน และ `salesStatuses` ซ้อนกัน (ฝ่ายใดว่าง = ทุกสถานะ ซ้อนกับทุกอย่าง) · บอทที่ไม่เหลือเงื่อนไข (ไม่มีสถานะและแท็กหายหมด) ไม่ชนใคร · บันทึก/เปลี่ยนสถานะ/ลบของบอททุกตัวในร้านเรียงคิวด้วย `pg_advisory_xact_lock` ต่อร้าน

**ฟิลด์ใหม่ใน payload ข้อความแชทฝั่งร้าน (ไม่เปลี่ยนสัญญา endpoint เดิม — เพิ่มคีย์ใน `chat.service.ts` · ยังไม่ได้ตรวจว่าต้องตามฝั่งแชท Native ตาม HR18 หรือไม่):** แถว `autoReplyKind='AUTO_FOLLOW'` เติม `followStep` (1-based) · `followStepCount` (ค่า ณ ตอนจองส่ง — คงเดิมแม้บอทถูกแก้/ลบ) · `followIsFirst` (ฟองแรกของรอบ — ป้าย "บอทติดตาม n/N" ให้ขึ้นเฉพาะฟองแรก) · ไม่พบแถว `SalesFollowSend` = `null`/`null`/`false` · **ผู้ซื้อไม่ได้ค่านี้**

### 7.38 เหตุการณ์ CAPI ต่อห้องแชทและคำสั่งซื้อ (`/api/chat/conversations/[id]/capi-events`) — feature 00097

> สถานะ: backend implement แล้ว 2026-11-16 (route · service · `chat-lines.ts` · ตัวกรอง log · คำ "Meta รับแล้ว") · UI/Native ยังไม่ทำ · สัญญาละเอียด = `docs/20 - Features/00097 - CAPI Event Log per Chat and Order/API.md` · อ่านอย่างเดียว · ไม่มี migration · `force-dynamic` · `Cache-Control: private, no-store, max-age=0, must-revalidate`

| เมธอด | path | สิทธิ์ | สรุป |
|---|---|---|---|
| GET | `/api/chat/conversations/[id]/capi-events` | **X9** ของร้านเจ้าของห้อง (`resolveConversationShopId(session,id,'X9')` — `ChatCap` เพิ่ม `"X9"`) | `{visible, channelId, pageStopped, truncated, groups:[{id, eventKey, at, value, datasets:[{label, datasetId, status, reasonKey, attempts, sentAt}]}]}` · กลุ่มตาม `dedupeKey` เรียงเก่า→ใหม่ · เพดาน 300 แถว · ห้องไม่ใช่ Messenger = 200 `visible:false` · ไม่มี `psid`/`payload`/`reason` ดิบ/`dedupeKey` |
| GET | `/api/shops/meta-capi/[channelId]/log` (ขยาย) | **X9** (เดิม) | `?conversation=<uuid>` · `?order=<publicToken ≤64>` (แถวที่ `payload.orderId` ตรง ใน `conversationId IN convSet`) · แถวเพิ่ม `sentAt` |

- error: 400 รหัสห้องผิดรูป · 401 · 403 `FORBIDDEN_ROLE` (สมาชิกไม่มี X9) · 404 คนนอก/ไม่มีห้อง · 404 `FEATURE_DISABLED` (`isMetaCapiEnabled`) — ทุก error ไม่มี key `groups`
- ทะเบียน `route-capabilities.ts`: `'src/app/api/chat/conversations/[id]/capi-events/route.ts': { GET: 'X9', status: 'DECLARED' }`
- การ์ดคำสั่งซื้อไม่มี API (RSC `orders/[token]/page.tsx` เรียก `listOrderCapiEvents` เมื่อ `can(viewerRoles,'X9') && isMetaCapiEnabled && !isDryRun`)
- 🛑 HR18: route ใหม่อยู่ใต้ `src/app/api/chat/**` ⇒ ด่าน native-chat-sync แดงจนกว่าจะทำแอป + ปักหมุด + `Native:` ใน PR

---

## §8 Enums & Constants

> enum ทั้งหมดเป็น String ใน Prisma (ไม่ใช่ PostgreSQL enum type) — convention ของ project

### 8.0c Order Payment Kind / Method (`src/lib/order-payment.ts`)

| `kind` | ความหมาย |
|---|---|
| `DEPOSIT` | มัดจำ |
| `BALANCE` | ยอดที่เหลือ / เต็มจำนวน |

| `method` | ความหมาย |
|---|---|
| `TRANSFER` | โอนเงิน (default) |
| `CASH` | เงินสด — **ต้องบันทึกได้โดยไม่มีสลิป** (BR-SQ-13) |
| `OTHER` | อื่น ๆ |

> คำไทยอยู่ที่ `ORDER_PAYMENT_KIND_LABEL` / `ORDER_PAYMENT_METHOD_LABEL` — ห้ามพิมพ์ซ้ำที่จออื่น (HR16)

### 8.1 Order Status

| ค่า | ความหมาย | Terminal? |
|-----|---------|---------|
| `DRAFTED` | **ร่างจากแชท** (feature 00061) — ระบบแกะข้อความที่ร้านพิมพ์เองแล้วข้อมูลไม่ครบพอสร้างจริง | ไม่ |
| `PENDING` | สร้าง order แล้ว รอ buyer | ไม่ |
| `SHIPPED` | seller ใส่ tracking แล้ว (SHIPPED เท่านั้น) | ไม่ |
| `CONFIRMED` | buyer ยืนยัน — นับ trust/badge | ✅ |
| `CANCELLED` | ยกเลิกก่อน CONFIRMED | ✅ |

🛑 **`DRAFTED` = "ยังไม่ใช่ออเดอร์" ไม่ใช่ "ออเดอร์สถานะหนึ่ง"** (feature 00061 · BR-ACO-20e)
- `totalAmount = 0` เสมอ · `orderNo = NULL` เสมอ · **`OrderItem` = 0 แถวเสมอ** (รายการดิบอยู่ที่
  `Order.draftRawItems`) · ไม่ตัดสต๊อก · ลูกค้าไม่เคยเห็น
- ⇒ **ทุก query ที่นับเงิน/นับจำนวนต้องตัดมันออกเอง 100%** ผ่าน `src/lib/order-visibility.ts`
  (`withoutDrafted()` / `excludeDraftedWhere`) — ไม่มีชนิดข้อมูล ไม่มี FK ไม่มี CHECK ตัวไหน
  แยกมันออกให้ และการลืมกรอง **ไม่ทำให้อะไรพัง** มันแค่ทำให้ตัวเลขบนจอโตอย่างสมเหตุสมผล
  ⇒ ด่านคือเทส `[blocker]` `src/lib/__tests__/order-drafted-visibility.test.ts`
- ทางเข้าเดียวคือ INSERT ตอนสร้างร่างครั้งแรก (ไม่มี transition ไหนเข้า `DRAFTED` ได้)
- ทางออก 2 ทาง: `PENDING` (เลื่อนขั้นเมื่อข้อมูลครบ) · `CANCELLED` (ทิ้ง/หมดอายุ 7 วัน)
  🛑 `DRAFTED → CONFIRMED` ตรง ๆ ถูกปฏิเสธ — ลูกค้ายืนยันออเดอร์ที่ยังไม่ครบไม่ได้
- 🛑 พอถูกทิ้ง/หมดอายุแล้วมันกลายเป็น `CANCELLED` ⇒ **หลุดจาก `excludeDraftedWhere` ทันที**
  และไปเพิ่มตัวหารของอัตราความสำเร็จ — กันด้วย `isDraftLifecycleCancelReason()` ที่
  `getShopProfileStats()` (ไม่งั้นร้านที่เปิดฟีเจอร์นี้จะมี % ต่ำกว่าร้านที่ไม่เปิด ทั้งที่ขายได้เท่ากัน)

### 8.1a Order Created Via (`Order.createdVia` — feature 00061)

| ค่า | ความหมาย |
|-----|---------|
| `NULL` | **แถวที่มีอยู่ก่อนคอลัมน์นี้** — ไม่ใช่ `MANUAL` (จงใจไม่ backfill: เดาแล้วเขียนลงฐานถาวรจะแยกไม่ออกอีกต่อไปว่าแถวไหนเป็นข้อเท็จจริง แถวไหนเป็นการเดา) |
| `MANUAL` | ผู้ขายกรอกฟอร์มเอง |
| `CHAT_AUTO_ORDER` | ระบบแกะจากข้อความที่ร้านพิมพ์ในแชท (feature 00061) |
| `ISHIP_LINKED` | ผูกมาจากพัสดุที่เปิดไว้แล้วบน iShip |

มี CHECK `Order_created_via_check` บังคับที่ระดับ DB

### 8.1b Cancel Reason ที่ระบบเป็นผู้ตั้ง (`src/lib/cancel-reasons.ts::SYSTEM_CANCEL_REASONS`)

| ค่า | ใครตั้ง | หมายเหตุ |
|-----|--------|---------|
| `DUPLICATE_ORDER` | ผู้ขาย (ดรอปดาวน์ ONLINE_SALES) | กดยกเลิกใบเก่าจากการ์ด "มาแทนใบก่อนหน้า" |
| `DRAFT_DISCARDED` | **ระบบ** | ผู้ขายกดปุ่ม "ทิ้งร่างนี้" |
| `DRAFT_EXPIRED` | **ระบบ** | ร่างค้างเกิน 7 วัน ถูก cron เก็บกวาด |

🛑 2 ค่าหลัง **ไม่อยู่ในดรอปดาวน์ของ vertical ใดเลย** และ `isValidCancelReason()` ปฏิเสธทั้งคู่
⇒ ไม่มี API เส้นไหนรับค่านี้จาก client ได้ · ทั้งสามค่า **ไม่อยู่ใน `BUYER_FAULT_CANCEL_REASONS`**
(ระบบสร้างซ้ำ/ร่างหมดอายุไม่ใช่ความผิดลูกค้า) — มีเทส `[blocker]` ยืนยัน

### 8.1c Draft Reason (`src/lib/auto-order-reasons.ts::DraftReasonCode` — feature 00061)

`NO_PHONE` · `INVALID_PHONE` · `ADDRESS_INCOMPLETE` · `DATE_OUT_OF_WINDOW` · `NO_ITEMS` ·
`ITEM_PRICE_MISSING` · `ITEM_NOT_MATCHED` · `TOTAL_MISMATCH` · `PROCESSING_FAILED`

🛑 `PROCESSING_FAILED` เป็น **เหตุผลระดับระบบ** ที่ต้องอยู่เดี่ยวเสมอ (CHECK
`Order_draft_reasons_system_exclusive`) — 8 ข้อแรกแปลว่า *"ระบบอ่านสำเร็จแต่ข้อมูลไม่ครบ"*
ส่วนข้อนี้แปลว่า *"ระบบไม่ได้อ่านจบเลย"* ปนกันแล้วผู้ขายจะไปแก้ข้อมูลที่ถูกอยู่แล้ววนไปเรื่อย ๆ
· กันด้วยสถาปัตยกรรม: มี **2 ฟังก์ชันในระบบ** ที่เขียนคอลัมน์นี้ และตัวที่เขียน `PROCESSING_FAILED`
**ไม่มีช่องรับ `reasons` จากใครเลย**

### 8.0b Account Delete Reason (`src/lib/account-deletion.ts::ACCOUNT_DELETE_REASON`)

| ค่า | ปิดโดยใคร | เมื่อไหร่ |
|-----|---------|---------|
| `USER_DELETED` | ผู้ใช้เอง | กดปุ่ม "ลบบัญชี" ที่ `/account` (พิมพ์ข้อความยืนยัน) |
| `ABANDONED_RECLAIMED` | **ระบบ** | บัญชีค้างถูกปิดตอนเจ้าของตัวตน OAuth ขอย้ายการเชื่อมกลับบัญชีจริง (`/api/account/link/reclaim`) — **ผู้ใช้ไม่ได้กดลบบัญชีนั้นเอง** จึงต้องแยกจาก `USER_DELETED` ไม่งั้นประวัติบอกเหตุผลที่ไม่ตรงกับสิ่งที่เกิดจริง |

> `deletedReason` เป็น **audit ล้วน** ไม่มี logic ไหนอ่านค่านี้ไปตัดสินใจ (ยืนยันด้วย grep 2026-08-15)

### 8.1b OrderEvent Type (`src/lib/order-event.ts::ORDER_EVENT_TYPES`)

> **27 ค่า** (ณ 00073 — เดิมเขียน 17 ซึ่งค้าง: ขาด RETURN_* 4 ค่าของ 00056 และ HANDED_OVER/PAYMENT_CONFIRM* 4 ค่าของ 00062 ที่ตารางนี้ไม่เคยเติม) — CHECK constraint `OrderEvent_type_check` (unmanaged SQL) ต้องตรงกับรายการนี้เป๊ะ ดู §6.2 OrderEvent

| ค่า | ความหมาย |
|-----|---------|
| `ORDER_CREATED` | สร้างคำสั่งซื้อ |
| `ORDER_EDITED` | แก้ไขคำสั่งซื้อ |
| `ORDER_CANCELLED` | ยกเลิกคำสั่งซื้อ |
| `TRACKING_ADDED` | แจ้งเลขพัสดุ (manual) |
| `SHIPMENT_CREATED` | เปิดพัสดุกับขนส่ง (iShip หรือ Flash ตรง — แยกด้วย `meta.courierName`) |
| `SHIPMENT_CANCELLED` | ยกเลิกพัสดุ |
| `SHIPMENT_LINKED` | ผูกพัสดุที่มีอยู่แล้ว |
| `SMS_LINK_SENT` | ส่งลิงก์ทาง SMS |
| `BUYER_CONFIRMED` | ผู้ซื้อยืนยันรับของ |
| `COD_SETTLED` | ขนส่งโอนเงินเก็บปลายทางแล้ว |
| `SYSTEM_CONFIRMED` | ระบบยืนยันคำสั่งซื้ออัตโนมัติ |
| `PAYMENT_METHOD_SYNCED` | ปรับวิธีชำระเงินตามพัสดุ |
| `ORDER_DATE_CHANGED` | **feature 00033** — เปลี่ยนวันที่คำสั่งซื้อ (เลื่อนยอดข้ามงวด) |
| `ORDER_DISPUTE_OPENED` | **feature 00041** — ผู้ซื้อแจ้งว่ายังไม่ได้รับสินค้า (ติดธงเตือน ไม่เปลี่ยน `Order.status`) |
| `ORDER_DISPUTE_RESOLVED` | **feature 00041** — ปัญหาถูกปิด |
| `AUTH_FLOW_STARTED` | **feature 00041** — guest กดปุ่มเข้าสู่ระบบจากหน้าออเดอร์สาธารณะ (ครึ่งแรกของ Login Completion Rate) |
| `AUTH_FLOW_COMPLETED` | **feature 00041** — ยืนยันตัวตนสำเร็จและเข้าถึงออเดอร์ได้ (ครึ่งหลัง) |
| `RETURN_REQUESTED` / `RETURN_SHIPPED` / `RETURN_RECEIVED` / `RETURN_CANCELLED` | **feature 00056** — ระบบคืนของ (ประวัติอยู่บนใบเดิม) |
| `HANDED_OVER` / `HANDOVER_REVERTED` | **feature 00062** — มอบสินค้า (นัดรับ) / ยกเลิกการยืนยันมอบ |
| `PAYMENT_CONFIRMED` / `PAYMENT_CONFIRM_REVERTED` | **feature 00062** — ร้านยืนยันรับเงินโอน / ยกเลิก |
| `SERVICE_CLOSED` | **feature 00073** — ร้านบริการปิดงาน · `meta.outcome` = `SERVED`\|`NO_SHOW` · `meta.amount` = เงินที่รับตอนปิด · `meta.deposit` = `KEPT`\|`REFUNDED` (ไม่มาตามนัด) · `meta.backfilled` = ปิดย้อนหลังตอน migrate |
| `SERVICE_REOPENED` | **feature 00073** — เปิดงานอีกครั้ง (O6 · ก่อนลูกค้ายืนยัน) |
| `SERVICE_STARTED` | **feature 00078 (ออกแบบแล้ว · ยังไม่ implement)** — ร้านบริการกด "เริ่มงาน" · `actorUserId` = ผู้กด · `meta` = `{}` |
| `AUTO_NOTICE_SENT` / `AUTO_NOTICE_FAILED` | **feature 00078 (ออกแบบแล้ว · ยังไม่ implement)** — ภาพบนไทม์ไลน์ของผลส่งอัตโนมัติ · SSOT ของผลส่งคือ `AutoNotifyLedger` (ไม่ใช่ event) · `meta` ห้ามมี PII/เนื้อข้อความ |

| `MANUAL_DISPATCHED` | **feature 00080 (ออกแบบแล้ว · ยังไม่ implement)** — ร้านกด "จัดส่งแล้ว" (ส่งเอง) · `actorUserId` = ผู้กด |
| `SELLER_DELIVERED` | **feature 00080 (ออกแบบแล้ว · ยังไม่ implement)** — ร้านกด "ส่งสำเร็จ" ปิดงาน · แยกจาก `BUYER_CONFIRMED`/`SYSTEM_CONFIRMED` (BR-MS-21) · `actorUserId` = ผู้กด |
| `PARCEL_PROBLEM_CLOSED` | **feature 00085** — ร้านปิดพัสดุขาไปที่มีปัญหา · `actorUserId` = ผู้กด · `meta` = `{outcome, closeReason, closeNote? (เฉพาะ OTHER), basis, refunded (boolean\|null)}` · 🛑 `closeNote` ห้ามไปฝั่งผู้ซื้อ |
| `PARCEL_PROBLEM_REOPENED` | **feature 00085** — เลิกปิด · `actorUserId` = ผู้กด · `meta` = `{outcome?, closeReason?}` (ของที่ถูกล้าง) |

> **00086 (ออกแบบแล้ว ยังไม่ implement) จะเพิ่ม 4 ค่า → 39** (`SERVICE_ASSIGNED` · `SERVICE_CLAIMED` · `SERVICE_UNASSIGNED` · `SERVICE_FINISHED`) — ดู §8.20 · §6.77

> **นับจริงจากโค้ด (2026-10-26): `ORDER_EVENT_TYPES` = 35 ค่า** — ตารางนี้ยังไม่ครบทุกค่า (ขาด `MANUAL_DISPATCH_UNDONE` ของ 00080/TD-010 ที่โค้ดมีแล้ว) · ใช้ `src/lib/order-event.ts` เป็น SSOT

> 00084 **ไม่เพิ่มชนิด event ใหม่** — การยืนยันเปิดพัสดุ Flash ใหม่หลัง 1003 ใช้ `SHIPMENT_CANCELLED` meta `{reason:'FLASH_REVIEW_REOPEN'}` ของใบเดิม + `SHIPMENT_CREATED` ของใบใหม่ (CHECK `OrderEvent_type_check` ไม่ถูกขยาย)

> 00080 เพิ่มอีก 2 ค่า (CHECK ขยายแบบ additive อ่านนิยามเดิมจาก `pg_get_constraintdef` แล้วต่อท้าย — ห้าม hardcode ทับ) · ต้องแก้ `ORDER_EVENT_TYPES` + `ORDER_EVENT_META` (tsc บังคับ) + หัวข้อจำนวนค่าพร้อมกัน

> เมื่อ 00078 implement ครบ ชุดนี้เป็น **30 ค่า** (27 + 3) — ต้องแก้ `ORDER_EVENT_TYPES` + `ORDER_EVENT_META` (tsc บังคับ) + หัวข้อ "27 ค่า" ที่นี่และใน §6.2 OrderEvent พร้อมกัน

> ลำดับคำสองค่าท้ายของ instrumentation ด้านล่างอ้างถึง `AUTH_FLOW_*` (ไม่ใช่สองแถวสุดท้ายของตาราง)

🛑 **`AUTH_FLOW_STARTED`/`AUTH_FLOW_COMPLETED` เป็น instrumentation ไม่ใช่เหตุการณ์ของออเดอร์** — ถูกกรองออกจากไทม์ไลน์ที่ผู้ใช้เห็น
ผ่าน `INSTRUMENTATION_EVENT_TYPES` ใน `order-event.service.ts` ถ้ามีคนเอาออกจากรายการนั้น
ประวัติออเดอร์ของลูกค้าจะรกขึ้นทันทีโดยไม่มีอะไรฟ้อง (มันยังเป็น event ที่ถูกต้องทุกประการ)

### 8.2 Product Type / Capability

| Enum | ค่า |
|------|-----|
| `type` (Product/Order) | `PHYSICAL` / `DIGITAL` / `SERVICE` / `SUBSCRIPTION` |
| `fulfillmentMode` | `SHIPPED` / `NO_SHIPPING` |
| `billingMode` | `ONE_TIME` / `RECURRING` |
| `billingPeriod` | `MONTHLY` / `YEARLY` / `CUSTOM` |

**Capability defaults ตาม type** (ดู `src/lib/product-types/registry.ts`):

| Type | fulfillmentMode | billingMode | billingPeriod |
|------|----------------|------------|--------------|
| PHYSICAL | SHIPPED | ONE_TIME | — |
| DIGITAL | NO_SHIPPING | ONE_TIME | — |
| SERVICE | NO_SHIPPING | ONE_TIME | — |
| SUBSCRIPTION | NO_SHIPPING | RECURRING | MONTHLY |

### 8.2b ShopPageBlock (feature 00035)

| Enum | ค่า |
|------|-----|
| `type` | `BADGE_HIGHLIGHT` / `FACEBOOK_POST` |

**Profile tab keys (SSOT `src/lib/profile-tab-keys.ts::PROFILE_TAB_KEYS`)** — ใช้ทั้งใน `ShopPageLayout.tabOrder` และการตัดสินว่าแท็บไหน render จริงบน `/u`,`/b`:
`pinned`, `rooms`, `calendar`, `services`, `items`, `about`, `reviews`

### 8.2c Comment Auto-Reply (feature 00038)

| Enum | ค่า |
|------|-----|
| `PageComment.resolvedReason` | `MANUAL` / `ALREADY_REPLIED_EXTERNALLY` (`NULL` = ยังไม่จบงาน) — ส่วนขยาย 2026-08-19 |
| `CommentReplyLog.trigger` | `AUTO` (ระบบ) / `MANUAL` (คนกด) |
| `CommentReplyLog.publicReplyStatus` / `privateReplyStatus` | `SENT` / `SKIPPED` / `FAILED` (`NULL` = ยังไม่ตัดสิน/ไม่เกี่ยวข้อง) |
| `CommentReplyLog.skipReason` | `FROM_PAGE` / `NOT_TOP_LEVEL` / `COMMENT_DELETED` / `NO_SENDER_ID` / `CHANNEL_INACTIVE` / `DISABLED` / `HUMAN_ANSWERED` / `WINDOW_EXPIRED` — 🛑 `ALREADY_HANDLED` ถอดออก 2026-08-15 (เขียนลงฐานไม่ได้เลยเพราะชน partial unique index ตัวเดียวกับที่มันอธิบาย) "เคยทักคนนี้บนโพสต์นี้แล้ว" ย้ายไปเป็น `privateReplyStatus='SKIPPED'` + `privateErrorMessage='ALREADY_SENT'` รายคอมเมนต์ |
| สถานะ 3 ชั้นของคอมเมนต์ (คำนวณ ไม่ใช่คอลัมน์) | "ยังไม่ตอบ" / "บอทตอบแล้ว" / "คนตอบแล้ว" — ดู `docs/20 - Features/00038 - Comment Auto-Reply/SRS.md` TFR-009 |

### 8.2d ChatMessage `deliveryStatus` (feature 00018, ส่วนขยาย 2026-08-23 — คิวส่งข้อความขาออก)

| ค่า | ความหมาย | Terminal? |
|-----|---------|---------|
| `null` | ข้อความในแอป (แชท DEEP — ไม่เกี่ยวกับการส่งออกช่องทางนอกเลย) | — |
| `QUEUED` | เขียนลง DB แล้ว รอ/กำลังยิงออกช่องทางนอก — **ยังไม่เคยหรือกำลังแตะ Meta/LINE** ผลไม่แน่ชัด | ไม่ |
| `SENT` | ยิงสำเร็จ มี `externalMessageId` | ✅ |
| `FAILED` | ปลายทางปฏิเสธ หรือ claim ค้างเกิน 3 นาที (ไม่รู้ผล) — มี `failureReason` เสมอ | ✅ |

ปลายทางของ state machine มีแค่ `SENT`/`FAILED` **เหมือนเดิมทุกประการ** — `QUEUED` เป็นสถานะระหว่างทางเท่านั้น
ห้ามมีโค้ดไหนถือว่า `QUEUED` เป็นจุดจบ. 🛑 ตรรกะที่เทียบ `deliveryStatus` แบบ binary (เช่น `=== 'FAILED'`
แล้วถือว่านอกนั้นปกติ — พบจริงที่ `ChatThread.tsx:2913`) ต้องขยายเป็น type union
`'SENT' | 'FAILED' | 'QUEUED' | null` ให้ `tsc` บังคับให้ครบ และ grep **ทั้ง repo** (คอลัมน์เป็น `String`
ไม่มี CHECK ที่ระดับ DB ให้ grep object key จับได้) — ดู `docs/conventions/enum-value-removal.md`

### 8.3 Verification

| Enum | ค่า |
|------|-----|
| `type` | `PHONE_OTP` / `ID_DOC` / `BUSINESS_REG` |
| `level` | 1 / 2 / 3 |
| `status` | `PENDING` / `APPROVED` / `REJECTED` |

### 8.4 Badge

| Enum | ค่า |
|------|-----|
| `type` | `ACHIEVEMENT` / `VERIFICATION` |
| `audience` | `SELLER` / `BUYER` / `ANY` |
| `criteria.type` (KnownCriteriaTypes) | `FIRST_ORDER` / `ORDER_COUNT` / `PERFECT_RATING` / `HIGH_RATING` / `ZERO_COMPLAINT` / `VETERAN` / `FAST_SHIPPING` / `FULL_VERIFICATION` / `UNIQUE_REVIEWERS` / `SIGNUP_YEAR` |

**criteria fields ต่อ type** (ดู `src/lib/validations.ts:174`):

| criteria.type | fields เพิ่มเติม |
|--------------|--------------|
| `FIRST_ORDER` | — |
| `ORDER_COUNT` | `count: int ≥1` |
| `PERFECT_RATING` | `minReviews: int ≥1` |
| `HIGH_RATING` | `minRating: decimal ≥0.1`, `minReviews: int ≥1` |
| `ZERO_COMPLAINT` | `minOrders: int ≥1` |
| `VETERAN` | `minDays: int ≥1`, `statuses?: string[]` |
| `FAST_SHIPPING` | `maxHours: decimal ≥0.1`, `minOrders: int ≥1`, `statuses?: string[]` |
| `FULL_VERIFICATION` | — |
| `UNIQUE_REVIEWERS` | `count: int ≥1` |
| `SIGNUP_YEAR` | `year: int 2000-2100` |

### 8.5 Wallet / TopUp / SMS

| Enum | ค่า |
|------|-----|
| WalletTransaction `type` | `TOPUP` / `DEDUCT` |
| TopUpRequest `status` | `PENDING` / `APPROVED` / `REJECTED` |
| SmsCode `deliveryStatus` | `PENDING` / `SENT` / `FAILED` |
| Order `cancelInitiator` | `"seller"` / `"buyer"` |

### 8.6 Trust Tier (ดู SSOT `docs/10 - Business Rules/Tier Lists.md`)

| Trust Score | Letter Grade | Tier Name | Cover |
|------------|-------------|----------|-------|
| 90–100 | A+ | Deep Star | `tier_cover_5_star.png` |
| 80–89 | A | Deep Diamond | `tier_cover_4_diamond.png` |
| 70–79 | B+ | Deep Gold | `tier_cover_3_gold.png` |
| 60–69 | B | Deep Silver | `tier_cover_2_silver.png` |
| 40–59 | C | Deep Classic | `tier_cover_1_classic.png` |
| 0–39 | D | Deep Classic | `tier_cover_1_classic.png` |

### 8.6b Shop Category Keys

10 categories ใน `src/lib/shop-categories.ts` — `isShopCategory()` guard:
`fashion`, `electronics`, `food`, `beauty`, `home`, `sports`, `books`, `automotive`, `pets`, `other`

### 8.7 ค่าคงที่สำคัญ

| ค่า | ตัวเลข | ที่มา |
|-----|--------|------|
| SMS cost | ฿1/ข้อความ | `send-sms/route.ts:18` |
| SMS daily cap | 200 SMS/วัน/shop (ICT boundary) | `send-sms/route.ts:15` |
| SMS hourly burst | 20 SMS/ชม./shop (in-memory) | `lib/sms.ts:consumeSmsQuota` |
| SMS consume rate-limit | 10 req/15min/IP | `lib/sms-consume-rl.ts` |
| SMS code TTL | 72 ชั่วโมง | `sms-code.service` |
| SMS code length | 12 chars (charset ไม่มี I/O/0/1) | `sms-code.service:7` |
| File upload max | 5 MB | `lib/storage/types.ts:24` (validateUpload) |
| Product images max | 10 รูป | `validations.ts:64` |
| Badge image max | 256 KB (PNG/WebP/JPEG เท่านั้น ห้าม SVG) | `validations.ts:260` |
| OTP rate-limit | 3 req/10min/เบอร์ | `lib/otp.ts:consumeOtpRequestQuota` |
| TopUp min | ฿100 | `validations.ts:285` |
| TopUp max | ฿100,000 | `validations.ts:290` |
| wallet event ack max | 50 ids/request | `wallet/events/route.ts:108` |
| Trust score rating floor | ≥3 reviews (ถ้าน้อยกว่า = 0 คะแนน) | FR-3.3 |
| API rate-limit unauth | 100 req/min/IP | `proxy.ts:24` |
| API rate-limit auth | 30 req/min/IP | `proxy.ts:24` |
| seller-credentials rate-limit | 5 attempts/10min/username (in-memory) | `lib/auth.ts` |
| Shop slug length | 3–30 chars | `src/lib/shop-slug.ts` |
| Shop category count | 10 categories | `src/lib/shop-categories.ts` |
| เหรียญตราเด่นสูงสุด (Page Builder) | 4 ใบ/บล็อก | `ShopPageBlock_type_fields_check` (DB) + `SaveShopPageLayoutSchema` (Valibot, `maxLength(4)`) |
| Profile tab keys | 7 คีย์ | `src/lib/profile-tab-keys.ts::PROFILE_TAB_KEYS` |

---

### 8.8 แผนการตรวจสอบร้านค้า (feature 00060 — backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ)

> **ห้ามใช้คำว่า "ระดับ/Level/Tier" กับสินค้านี้** — สงวนให้ Trust Tier ซึ่งเป็นคนละแกน (`CONTEXT.md`)
> คำที่ใช้คือ **ขั้นการตรวจสอบ (step)**

**`InspectionPlanStatus`** — `ACTIVE` \| `LAPSED` **เท่านั้น ห้ามเพิ่มค่าที่ 3** (เพิ่มค่าที่ 3 จะทำให้
ทุกจุดที่เช็ค `status === 'ACTIVE'` (การตรวจ/ป้าย/การตัดเครดิต) ตกกรณี "ยกเลิกแล้วรอสิ้นรอบ" เงียบ ๆ —
คลาสเดียวกับ `docs/conventions/enum-value-removal.md`) "ยกเลิกแล้วรอสิ้นรอบ" = `ACTIVE` +
`canceledAt != null` ไม่ใช่ค่าที่สาม

**`InspectionMethod`** — `AUTO` \| `DOCUMENT` \| `VIDEO_CALL` \| `ONSITE` — **ไม่ผูกกับ `step` แบบ
หนึ่งต่อหนึ่ง** ห้าม derive `method` จาก `step`

**`InspectionOutcome`** — `PASS` \| `FAIL` \| `NOT_APPLICABLE` เท่านั้น (เก็บใน DB) — สถานะที่ผู้ใช้
เห็นมี 5 ค่า (เพิ่ม `RECHECK_DUE`/`NO_DATA`) เป็น derived state ห้ามเก็บเป็นคอลัมน์ (ดู §6.z)

**`InspectionEvidenceVisibility`** — `PUBLIC` \| `PRIVATE` · default **`PRIVATE`** (fail-closed)

**`InspectionEvidenceKind`** — `PHOTO` \| `VIDEO_STILL` \| `DOCUMENT` \| `GEO`

**`lapsedReason`** (บน `InspectionPlan`) — `String?` **ไม่ใช่ enum** (มิเรอร์ `Shop.packageLockReason`
— ไม่มี DB CHECK บังคับรายชื่อ): `"RENEWAL_FAILED"` (ค้างชำระเกินผ่อนผัน) \| `"OWNER_CANCELLED"`
(OWNER กดยกเลิกเอง) — หน้าโปรไฟล์สาธารณะแสดงข้อความเดียวกันทั้งสองกรณี มีผลเฉพาะฝั่งร้าน+รายงาน

**ข้อตรวจ 18 คีย์คงที่** — SSOT ในโค้ดที่ `src/lib/inspection/checks.ts` **ไม่ใช่ตาราง DB** (มิเรอร์
รูปแบบ `Shop.categories`/`Room.facilities`) — ผูกร้าน (`SHOP`, 7 คีย์): `scam_db` · `phone_identity`
· `account_age` · `chat_response_speed` · `complaints` · `id_card_selfie` · `bank_account_name` —
ผูกที่พักรายหลัง (`ROOM`, 11 คีย์): `duplicate_listing` · `lease_right_document` · `hotel_license`
· `video_tour` · `operating_evidence` · `location_exists` · `photos_match` · `room_count` ·
`facilities` · `accessibility` · `deep_photo_album`

| checkKey | ขั้น | scope | method | อายุผล (ttlDays) | ร้านส่งเอกสารเองได้ |
|---|---|---|---|---|---|
| `scam_db` | 1 | SHOP | AUTO | 1 วัน | ไม่ |
| `phone_identity` | 1 | SHOP | AUTO | 1 วัน | ไม่ |
| `account_age` | 1 | SHOP | AUTO | 1 วัน | ไม่ |
| `chat_response_speed` | 1 | SHOP | AUTO | 1 วัน | ไม่ |
| `complaints` | 1 | SHOP | AUTO | 1 วัน | ไม่ |
| `duplicate_listing` | 1 | ROOM | AUTO | 1 วัน | ไม่ |
| `id_card_selfie` | 2 | SHOP | DOCUMENT | 12 เดือน | ใช่ |
| `bank_account_name` | 2 | SHOP | DOCUMENT | 12 เดือน | ใช่ |
| `lease_right_document` | 2 | ROOM | DOCUMENT | 12 เดือน | ใช่ |
| `hotel_license` | 2 | ROOM | DOCUMENT | 12 เดือน | ใช่ |
| `video_tour` | 3 | ROOM | VIDEO_CALL | 6 เดือน | ไม่ |
| `operating_evidence` | 3 | ROOM | VIDEO_CALL | 90 วัน | ใช่ |
| `location_exists` | 4 | ROOM | ONSITE | 12 เดือน | ไม่ |
| `photos_match` | 4 | ROOM | ONSITE | 12 เดือน | ไม่ |
| `room_count` | 4 | ROOM | ONSITE | 12 เดือน | ไม่ |
| `facilities` | 4 | ROOM | ONSITE | 12 เดือน | ไม่ |
| `accessibility` | 4 | ROOM | ONSITE | 12 เดือน | ไม่ |
| `deep_photo_album` | 4 | ROOM | ONSITE | 12 เดือน | ไม่ |

🛑 **ตารางนี้ยึดตาม `API.md` ของ 00060 (§3.2 ข) ไม่ใช่ตาม `SRS.md` ของ 00060 (TFR-001)** — สองไฟล์นั้น
ขัดกันเอง 2 จุดที่ไม่ใช่แค่การตั้งชื่อ: (1) ป้าย scope `PROPERTY` (SRS) เทียบกับ `ROOM` (API) —
ความหมายเดียวกัน เลือกใช้ `ROOM` ตาม API.md ที่นี่ (2) **`operating_evidence` — SRS ระบุ
`method='DOCUMENT'`, API ระบุ `method='VIDEO_CALL'`** เป็นค่าที่ต่างกันจริง ไม่ใช่แค่ป้าย — **ต้อง
ยืนยันกับทีมก่อน implement** (ดูรายงานความไม่ตรงกันท้ายสรุปการ sync รอบนี้)

`ttlDays` มาจาก metadata ของแต่ละ `checkKey` ผ่านฟังก์ชัน `ttlDays(checkKey, planStep)` — **ไม่ใช่ค่า
คงที่ต่อคีย์**: ร้านขั้นที่ 4 ต้องทวน `video_tour`/`operating_evidence` ทุก **90 วัน** (ไม่ใช่ 180)
เพราะขั้นที่สูงกว่าตรวจถี่กว่า — ผูกกับ **`lastConfirmedAt`** ของแถวผลตรวจ ไม่ใช่ `checkedAt`

### 8.9 ใบเสร็จรับเงิน — `ReceiptErrorCode` (`src/services/receipt.service.ts`, feature 00065)

`ORDER_NOT_FOUND` \| `NOT_SERVICE_SHOP` \| `ORDER_NOT_ISSUABLE` — throw เป็น `ReceiptError`
(class ประกาศอยู่ในไฟล์ service เดียวกัน 🛑 **ไม่มี `src/lib/receipt-error.ts` แยก**) route แปลเป็น
HTTP ตามตาราง §7.21

### 8.10 ติดตามลูกค้า (`src/lib/follow-up-constants.ts`, feature 00066)

| ค่าคงที่ | ค่า | หมายเหตุ |
|---|---|---|
| `FOLLOW_UP_TYPES` | `FOLLOW_UP` (ตั้งต้น) · `MEET_CUSTOMER` · `OTHER` | `CustomerFollowUp.type` — CHECK ที่ฐานด้วย |
| `FOLLOW_UP_STATUSES` | `OPEN` · `DONE` | |
| `FOLLOW_UP_OUTCOMES` | `REACHED` · `NO_ANSWER` · `CALL_LATER` · `NOT_INTERESTED` | ผลการติดต่อตอนปิดงาน ไม่บังคับ (`null` = ข้าม) |
| `SNOOZE_PRESETS` | `TOMORROW_9` · `IN_3_DAYS` · `NEXT_WEEK` | |
| `FilterState` (`follow-up-rules.ts`) | `late` · `upcoming` · `done` | สถานะต่อ cluster ของตัวกรองกล่องแชท: มี `OPEN` ⇒ (มี late ⇒ `late` ไม่งั้น `upcoming`) · ไม่มี `OPEN` แต่เคยมี `DONE` ⇒ `done` · ไม่เคยมีรายการ = ไม่มีสถานะ (ไม่ตก `done`) |
| `Bucket` | `late` · `today` · `week` · `later` · `done` | คอลัมน์กระดาน (`done` แสดงเป็น `done7d` = ปิดใน 7 วัน) |
| `TITLE_MAX`/`NOTE_MAX` | 200 / 1000 | |
| `DUE_MIN_DAYS`/`DUE_MAX_DAYS` | −365 / +730 | นับจากวันนี้ไทย |
| `REMINDER_HOUR_ALLDAY`/`REMIND_WINDOW_MS` | 9 / 6 ชม. | |
| `LIST_MAX`/`OPEN_SCAN_MAX`/`CAL_MAX`/`BUBBLE_MAX`/`DONE_IN_PANEL` | 200 / 2000 / 1000 / 8 / 3 | |
| `PUSH_TITLE_MAX` | 60 | ตัดหัวข้อใน push ด้วย `…` (นับ code point) |

### 8.11 คำเรียกต้นทุนต่อประเภทกิจการ (`ORDER_VOCAB.costNoun`, `src/lib/seller-menu.ts`, feature 00067)

| `Shop.vertical` | `costNoun` | ใช้ที่ |
|---|---|---|
| `ONLINE_SALES` | `ต้นทุนสินค้า` | คำเดิม ไม่เปลี่ยน |
| `SERVICE_QUEUE` | `ต้นทุนอะไหล่` | **ใหม่** |
| `LODGING` | `ต้นทุนต่อห้อง` | **ใหม่** |

🛑 เดิม `NET_PROFIT_FORMULA` ใน `src/lib/format-money.ts` เป็น **สตริงคงที่ที่ฝังคำว่า "ต้นทุนสินค้า" ไว้ตายตัว** —
ร้านบริการและที่พักอ่านแล้วไม่ตรงกับธุรกิจตัวเอง จึงเปลี่ยนเป็น `netProfitFormula(costNoun)` และคง export เดิมไว้เป็น alias
ที่เรียกด้วย `'ต้นทุนสินค้า'` เพื่อไม่ให้ผู้เรียกเดิมพัง

🛑 **เทสบังคับ:** ทุกคีย์ของ `ORDER_VOCAB` ต้องมี `costNoun` ที่ไม่ว่าง (มิเรอร์เทสเดิมที่บังคับว่าคีย์ของ `PRODUCT_VOCAB`
ต้องเท่ากับ `ORDER_VOCAB` — vertical ที่สี่ที่เพิ่มมาแล้วลืมเติมคำจะตกไปใช้คำของร้านขายของเงียบ ๆ)

`FollowUpErrorCode` ไม่มี type รวม — error เป็น 4 class ใน `customer-follow-up.service.ts` /
`follow-up-time.ts` (`FollowUpNotFoundError`, `AssigneeNotMemberError`, `FollowUpStateError`, `FollowUpDueError`) แปลงที่ `mapFollowUpError` (§7.22)

### 8.12 รายงานสรุปยอดเข้ากลุ่ม LINE (feature 00070 — `src/lib/line-report/**` + `prisma/schema.prisma`)

**Prisma enum จริง 5 ตัว** (ต่างจากธรรมเนียมที่ enum เป็น String — เพิ่มค่าต้อง `ALTER TYPE … ADD VALUE`):

| enum | ค่า | หมายเหตุ |
|---|---|---|
| `LineReportGroupStatus` | `PENDING` · `ACTIVE` · `INACTIVE` · `REMOVED` | `INACTIVE` = บอทถูกเตะ (`leave`) · `REMOVED` = เจ้าของยกเลิก/ลบบัญชี (soft) |
| `LineReportDeliveryKind` | `DAILY` · `MONTHLY` · `TEST` · `COMMAND` · `FINAL_NOTICE` | |
| `LineReportDeliveryStatus` | `CLAIMED` · `RETRY_PENDING` · `SENT` · `FAILED` · `SKIPPED_NO_ORDERS` · `MISSED` · `NO_SENDABLE_SHOPS` · `REPLY_FAILED` | `REPLY_FAILED` ใช้กับ `COMMAND` เท่านั้น |
| `LineReportAlertKind` | `BOT_REMOVED` · `SEND_FAILED` · `NO_SENDABLE_SHOPS` | "แพ็กเกจหยุด" ไม่ใช่ค่าของ enum นี้ (คำนวณสด) |
| `LineReportRateKind` | `BIND_ATTEMPT` · `COMMAND` | |

**`slotKey` (`@@unique(groupId, slotKey)`):** `D:<YYYY-MM-DD>@<HH:MM>` (รายวัน) · `M:<วันสุดท้ายของรอบ>` (รายเดือน) · `T:<uuid>` (ทดสอบ) · `C:<webhookEventId>` (คำสั่งในกลุ่ม) · `F:<lockedAt ISO | YYYY-MM-DD>` (ข้อความสุดท้าย)

**`reason` (`delivery-reasons.ts` — SSOT พร้อมป้ายไทย `describeReason`; ห้ามมี token/secret):** `HTTP_<status>` · `TIMEOUT` · `NETWORK` · `TOKEN_INVALID` · `BOT_NOT_IN_GROUP` · `NO_SENDABLE_SHOPS` · `ALL_SHOPS_FAILED` · `NO_ORDERS` · `PACKAGE_PAUSED` · `REPLY_TOKEN_EXPIRED` · `REPLY_REJECTED` · `IN_DAILY_PUSH` · `PAYLOAD_TOO_LARGE` · `STALE_CLAIM` · `INTERNAL` (status `MISSED` มีป้ายแยก `MISSED_STATUS_LABEL`)

**โค้ดผูก (`bind-code.ts`):** 🛑 **8 ตัว Crockford base32** — alphabet `0123456789ABCDEFGHJKMNPQRSTVWXYZ` (ไม่มี I L O U) · แสดงเป็น `XXXX-XXXX` (`formatBindCode`) · parser รับตัวพิมพ์เล็ก/ไม่มีขีด และแปลง `O→0`, `I/L→1` (`normalizeBindCode`) · pattern หลัง normalize `/^[0-9A-HJKMNP-TV-Z]{8}$/` · **ไม่ใช่เลข 6 หลัก** (เปลี่ยนจาก 6 หลักหลัง security H-1 2026-10-05)

**`SLOT_OPTIONS`** (`schedule.ts`) — 48 ค่า `30, 60, … 1410, 1440` นาที ↔ `00:30 … 23:30, 24:00` (`1440` = "24:00" ยิงตอน 00:00 ของวันถัดไป · **ไม่มี "00:00"**) · `slotLabel`/`parseSlot`

**ค่าคงที่:**

| ค่า | ค่า | ที่มา |
|---|---|---|
| กลุ่มต่อเจ้าของ (`status<>'REMOVED'`) | 10 | `MAX_GROUPS` (`line-report-group.service`) |
| ร้านต่อกลุ่ม | 1–10 | `MAX_REPORT_SHOPS` (`line-report-shop.service`) |
| เวลาส่งรายวันต่อกลุ่ม | ≤4 | CHECK `dailyTimes_valid_chk` + `DailyTimesSchema` |
| ส่งทดสอบ | 5 ครั้ง/วัน(ไทย)/กลุ่ม | `TEST_LIMIT_PER_DAY` |
| โค้ดผูกอายุ | 10 นาที | `BIND_CODE_TTL_MS` |
| ผูกผิด | >5 ครั้ง/10 นาที/กลุ่ม LINE = บล็อก | `BIND_ATTEMPT_LIMIT=5`, `RATE_WINDOW_MS` |
| คำสั่งสรุป | 10 ครั้ง/10 นาที/กลุ่ม · ครั้งที่ 11 ตอบ "ถามถี่เกินไป" · 12+ เงียบ | `COMMAND_LIMIT=10` |
| `SLOT_WINDOW_MIN` | 60 นาที — ส่งได้เมื่อ `0 ≤ now − fireAt < 60` | `schedule.ts` |
| `RETRY_WINDOW_MIN` | 90 นาที — เกินแล้ว `MISSED` | `schedule.ts` |
| `MISSED_LOOKBACK_MIN` | 180 นาที — ช่วงที่บันทึก `MISSED` (ไม่ส่งย้อนหลัง) | `schedule.ts` |
| `STALE_CLAIM_MIN` | 5 นาที — `CLAIMED` ค้างเกินนี้ = ถือเป็น retry | `line-report-delivery.service` |
| log การส่งเก็บ | 90 วัน (`DELIVERY_RETENTION_DAYS`) · `pendingPayload` ล้างที่ 24 ชม. (`PAYLOAD_TTL_HOURS`) · `RateEvent` ทิ้งที่ >1 วัน | cleanup 03:00 ไทย |
| sweep budget | หยุดเริ่มกลุ่มใหม่ที่ 240 วินาที (`SWEEP_BUDGET_MS`) · `maxDuration` 300 | `line-report-sweep.service` + route |
| reply window | 50 วินาทีจาก `event.timestamp` (`REPLY_WINDOW_MS` ของ `line-report-command.service`) | reply token LINE อายุ ~60s |
| webhook rate-limit | 1200 req/นาที/IP (bucket `line-report-webhook`) | `proxy.ts` |
| `attempt` | 0–2 | CHECK `counts_nonneg_chk` |

**ส่วนต่อขยาย EXT 2026-10-05 — เทมเพลตข้อความรายงาน (`src/lib/line-report/template.ts` · `validations.ts` · `template-size.ts`):**

| ค่า | ค่า | ที่มา |
|---|---|---|
| ชนิดบล็อก (`BlockType`) | 10: `orders` · `sales` · `cancelled` · `shops` · `cycle` · `profit` · `text` · `separator` · `chart_trend` · `chart_compare` | `Block` |
| บล็อกรวมต่อเทมเพลต | ≤ 20 (`MAX_BLOCKS`) | `TOTAL_LIMIT` |
| ต่อชนิด (`BLOCK_LIMITS`) | `text` ≤6 · `separator` ≤8 · ที่เหลืออย่างละ ≤1 | `TYPE_LIMIT` |
| ข้อความอิสระ | ≤120 code point/บล็อก (`MAX_TEXT_LENGTH`) · `runs` ≤60 · ไม่ว่าง · ไม่มี `\r\n` | `TEXT_*` |
| `title` / `button.label` | ≤60 / ≤20 code point ไม่ว่าง (`MAX_TITLE_LENGTH` / `MAX_BUTTON_LABEL`) · ป้ายปุ่มตั้งต้น `เปิด Deep` | `TITLE` / `BUTTON_LABEL` |
| `button.target?` **[EXT-LINK]** | `'DASHBOARD'` \| `'DETAIL'` (ไม่ใส่ = DASHBOARD) · `DETAIL` ต้องมีบล็อก `orders` หรือ `sales` | `BUTTON_TARGET` / `DETAIL_NEEDS_METRIC` |
| สำเนาหน้าสรุปสาธารณะ [EXT-LINK] | token `randomBytes(16)` base64url 22 ตัว (sha256 ในฐาน) · อายุ 00:00 ไทยของวันที่ 2 นับจากวันส่ง (นานสุด 48 ชม.) · แถวสั่งซื้อ ≤150/ร้าน · ค่าใช้จ่าย ≤100/ร้าน · โน้ต ≤200 ตัว · ชื่องาน ≤80 · ชื่อลูกค้า ≤60 · payload ≤400KB (CHECK 512KB) · rate limit หน้า 30/15 นาที/IP · ล้างหลังหมดอายุทุก tick · ลบแถวโครง 30 วัน | `detail-snapshot.ts` · `detail-expiry.ts` · `detail-token.ts` · `proxy.ts` |
| สไตล์ข้อความ | `size` ∈ `s`/`m`/`l` (→ Flex `xs`/`sm`/`md`) · `color` ∈ `ink`/`slate`/`accent` · ต่อคำ `b` / `accent` | `STYLE` |
| `measure` ของกราฟ | `sales` \| `orders` | `MEASURE` |
| โทเคน (`TokenKey` / `TOKENS`) | 10: `shop_name` `{ชื่อร้าน}` · `shop_count` `{จำนวนร้าน}` · `date_range` `{วันที่}` · `computed_at` `{เวลาข้อมูล}` · `orders_count` `{จำนวนรายการ}` · `sales_counted` `{ยอดขาย (นับแล้ว)}` · `sales_pending` `{ยังไม่นับ}` · `cancelled_count` `{ยกเลิก}` · `cycle_sales` `{ยอดสะสมรอบ}` · `profit` `{กำไร}` | `TOKEN` |
| markup | `**…**` ตัวหนา · `^^…^^` เน้นสี · `{ป้ายโทเคน}` · ไม่ครบคู่/ป้ายไม่รู้จัก = error (`MarkupErrorCode`) | `parseMarkup` |
| JSON เทมเพลต / body PUT | ≤16,384 ไบต์ (`TEMPLATE_MAX_BYTES` + CHECK) / ≤64 KB | service / route |
| เพดานข้อความ LINE ที่ด่านบันทึกวัด | 30,000 ไบต์ UTF-8 ของ `JSON.stringify(message)` ระดับ 3 กรณีเลวร้ายสุด (`TEMPLATE_BYTES_LIMIT`) | `measureTemplate` |
| ระดับตัดทอน (`REPORT_MAX_LEVEL`) | 4: Top3 → กราฟ → ย่อรายร้าน → ย่อ `altText` | `fitToLimits` |
| กราฟ | 7 วัน (`TREND_DAYS`) · เทียบรายร้านสูงสุด 10 แถว (`COMPARE_ROW_LIMIT`) · สี `ACCENT` + `GRID_GRAY` `#D9DBE0` | `flex-report-charts.ts` |
| รูปแบบต่อท้าย `Delivery.summary` | ` · ข้าม: <ป้าย> (<เหตุผล>)` (`skippedNote`) | `line-report-send.service` |

ไม่มี enum ใหม่ในฐานข้อมูล (ชนิดบล็อก/โทเคนเป็นค่าใน JSON ที่ตรวจด้วย Valibot) · `LineReportErrorCode` เพิ่ม 4 ค่า (§7.24)

**บรรทัดฟีเจอร์ของแพ็กเกจธุรกิจ (`tierQuotaFeatures`, `src/lib/business-package.ts`):** เพิ่ม `'รายงานสรุปยอดเข้ากลุ่ม LINE'` ต่อท้ายรายการสิทธิ์ของ **tier ที่ขายจริงทุกตัว** (GROWTH/PRO/BUSINESS — สาขา `maxBusinesses !== 0`) · การ์ด **Free** (pseudo-tier `maxBusinesses===0`) **ไม่มี** บรรทัดนี้ · `featuresForTier(tier)` เป็นตัวช่วยที่เรียก `tierQuotaFeatures` ⇒ `PackageTierGrid` และ `IapSubscribeClient` ได้บรรทัดเดียวกันจากฟังก์ชันเดียว

**เมนู:** slug `seller:line-reports` (กลุ่ม SHOPS · url `/business/line-reports` · icon `brand-line` · label "รายงานเข้ากลุ่ม LINE" · i18n `menu.lineReports`) — ซ่อนเมื่อ `staff.role !== 'OWNER'`

### 8.13 คำแนะนำตอบแชทอัตโนมัติ (feature 00019-ext — `src/lib/ai-suggest-auto-types.ts` เป็น SSOT · ทุกค่าเก็บเป็น String)

| enum | ค่า |
|---|---|
| `AutoSuggestOutcome` (`AiSuggestRun.outcome` · 10 ค่า) | `OK` · `RATE_LIMITED` · `TIMEOUT` · `ERROR` · `UNRESOLVED_TOKEN` · `SKIPPED_NOT_BUYER` · `SKIPPED_BOT` · `SKIPPED_SPAM` · `SKIPPED_NOT_ALLOWED` · `SKIPPED_EMPTY` |
| `AutoSuggestTrigger` (3) | `AUTO_NEW_MESSAGE` · `AUTO_OPEN` · `MANUAL` |
| `AutoSuggestStatus` (3) | `THINKING` · `READY` · `NONE` |
| `AutoSuggestFeedback` (2) | `UP` · `DOWN` |
| `AutoSuggestFeedbackReason` (4) | `WRONG_INFO` · `OFF_TOPIC` · `BAD_TONE` · `LENGTH` |
| `AutoSuggestProvider` (`SuggestProvider`) | `typhoon` · `gemini` · `none` (`none` = อยู่ใน allow-list แต่ไม่มี `TYPHOON_API_KEY` — ห้ามถอยไป Gemini) |
| `MEMORY_UPDATE_TRIGGER` (`AiSuggestRun.trigger` เพิ่ม 1 ค่า · feature 00019-ext-mem) | `MEMORY_UPDATE` — **แยกจาก** `AUTO_SUGGEST_TRIGGERS` (ชุดที่ client ส่งได้) ห้ามเพิ่มเข้าชุดนั้น · `claimRun` รับ `AutoSuggestTrigger \| 'MEMORY_UPDATE'` · แถวนี้ `anchorMessageId='mem:<id>'`, `suggestion=null` เสมอ, OK → `status READY` อื่น ๆ → `NONE` |
| `MemoryUpdateOutcome` (`AiSuggestRun.outcome` ของแถว `MEMORY_UPDATE` · 11 ค่า · `src/lib/ai-suggest-auto-types.ts` `MEMORY_UPDATE_OUTCOMES`) | `OK` · `SUPERSEDED` · `REJECTED_PII` · `REJECTED_FORMAT` · `REJECTED_SHRINK` · `SKIPPED_BASE_HAS_PII` · `SKIPPED_COOLDOWN` · `SKIPPED_FEW_MESSAGES` · `RATE_LIMITED` · `TIMEOUT` · `ERROR` — **ห้ามเพิ่มเข้า `AUTO_SUGGEST_OUTCOMES`** (`AutoSuggestReason` derive จากชุดนั้นและถูกส่งถึง client) |
| `ChatMemorySource` (`ChatMemory.source`) | `AI` · `ADMIN` (ผู้เขียนล่าสุด) |
| `InterestedProductState` (คำนวณตอนอ่าน ไม่เก็บใน DB · `src/lib/chat-memory-types.ts`) | `ACTIVE` (สินค้า `isActive`) · `INACTIVE` (ปิดขาย) · `DELETED` (`productId` เป็น null หลัง FK SetNull) |
| ค่าคงที่ความจำ (`src/lib/chat-memory-types.ts`) | `CHAT_MEMORY_MAX=800` · `INTERESTED_PRODUCT_MAX=10` · `SELECTIONS_MAX=10` · `MEMORY_AI_MIN_NEW_MESSAGES=3` · `MEMORY_AI_FIRST_MIN_MESSAGES=4` (+ลูกค้า ≥ `MEMORY_AI_FIRST_MIN_BUYER=2`) · `MEMORY_AI_COOLDOWN_MS=120000` · `MEMORY_AI_WINDOW=40` · `MEMORY_RPM_SHARE=0.7` · `MEMORY_SLOT_WAIT_MS=2000` · `MEMORY_SHRINK_RATIO=0.5` (ฐาน ≥ `MEMORY_SHRINK_BASE_MIN=100`) |
| `AutoSuggestReason` (ฝั่ง client · ใน response `NONE`) | outcome ทุกค่าที่ไม่ใช่ `OK` + `NO_RUN` (ยังไม่มีแถวของ anchor นี้) · `STALE_ANCHOR` (anchor ไม่ใช่ข้อความล่าสุดของห้อง) · `NOT_CONFIGURED` (อยู่ใน allow-list แต่ไม่มีกุญแจ) · `NOT_ENABLED` (ร้านใช้ Gemini) |

### 8.14 บทบาทสมาชิกร้าน (feature 00071 — P1, P2, P3 implement แล้ว: `src/lib/shop-permissions.ts` เป็น SSOT ของตาราง/`can`/`moneyLevel`/`STAFF_ROLES` · ทุกค่าเก็บเป็น String + CHECK ที่ DB)

| enum / ค่าคงที่ | ค่า |
|---|---|
| `ShopRole` (รหัสบทบาท) | `OWNER` (เจ้าของ) · `MANAGER` (ผู้ดูแล) · `CHAT` (ตอบแชท) · `BILLING` (เปิดบิล) · `TECHNICIAN` (ฝ่ายช่าง) |
| `ShopMember.role` (เดิม คงไว้) | `OWNER` · `ADMIN` — **ประเภทสมาชิก** แสดงเป็น "เจ้าของ" / "พนักงาน" ("ผู้ดูแล" = บทบาท `MANAGER` ไม่ใช่ชื่อของ `ADMIN`) · `rolesFromMembership(role, roles)`: `OWNER`→`['OWNER']`, `ADMIN`→ `roles ∩ STAFF_ROLES` (ว่าง/แปลก = `[]` ไม่ fallback) |
| `STAFF_ROLES` (P2 ✅) | `['MANAGER','CHAT','BILLING','TECHNICIAN']` — บทบาทที่มอบให้ ADMIN ได้ (ไม่มี `OWNER`) · `src/lib/shop-permissions.ts` · ตรงกับชุดใน CHECK 3 ตัว (ถ้าเพิ่มค่า ต้องแก้ migration ใหม่แบบ additive — `docs/conventions/migration-check-constraint-additive.md`) |
| `ShopMember.roles` (P2 ✅) | 1-4 ค่าจาก `STAFF_ROLES` ไม่ซ้ำ · เจ้าของ = `[]` · `BILLING` เลือกได้เฉพาะร้านที่ `canUseAppointments` (vertical `SERVICE_QUEUE`) |
| error (P2 ✅) | `INVALID_ROLES` · `BILLING_NOT_AVAILABLE` (HTTP 400) |
| `MoneyLevel` | `FULL` (เจ้าของ) · `PER_ORDER` (ผู้ดูแล ตอบแชท เปิดบิล) · `NONE` (ฝ่ายช่าง) — ถือหลายบทบาท = ระดับสูงสุด |
| capability id (ตาม BRD §8.3) | `H1` `H2` `H3` · `O1` `O2` `O2s` `O3` `O4` `O5` `O6` `O7` · `D1` · `S1` `S2` · `P1` `P2` `P3` · `Q1` `Q2` · `C1` `C2` `C3` · `F1` `F2` `F3` `F4` · `T1` `T2` `T3` `T4` · `X1`-`X6` (เพิ่มโดยมติ P3: ประมูล / เครื่องมือแชทเสริม / สร้างออเดอร์อัตโนมัติ / ผลงานตัวเอง / โปรไฟล์ใบเสร็จ / ดูแผนตรวจสอบร้านอย่างเดียว C-13) · `X7` (00077 โต๊ะแชท 3D, เจ้าของเท่านั้น) · **`X8` (feature 00078 — ตั้งค่าส่งอัตโนมัติถึงลูกค้า: สวิตช์/เพดาน/เทมเพลต · `[OWNER, MANAGER]` · ออกแบบแล้ว ยังไม่ implement — ดู §9.12)** · **`X9` (feature 00089 — ตั้งค่าส่งยอดขายให้ Meta · `[OWNER]` เจ้าของเท่านั้น — ดู §9.17)** — capability ที่ไม่อยู่ในตาราง = เจ้าของเท่านั้น · `T4` = เจ้าของหลัก (`Shop.userId`) เท่านั้น (`PRIMARY_OWNER_ONLY` ตัดสินที่ `shop-capability.ts`) |
| `RouteClass` (ทะเบียน `route-capabilities.ts`) | `MEMBER` · `SELF` · `BUYER` · `PUBLIC` · `PLATFORM_ADMIN` · `CRON` · `WEBHOOK` — route ที่ไม่ใช่ capability ของสมาชิกร้านต้องจัดคลาสพร้อม `reason` |
| error | `FORBIDDEN_ROLE` (HTTP 403) |

**ค่าคงที่:** `AUTO_SUGGEST_NOTE_MAX = 120` · ตัดผล ≤3 ประโยค/≤400 ตัวอักษร (`clampSuggestion`) · Typhoon timeout 8 วินาที ไม่ retry (`TYPHOON_TIMEOUT_MS`) · รอคิว pacing ≤5 วินาที (รอบละ 250 ms) แล้วทิ้ง `RATE_LIMITED` · pacing `AI_SUGGEST_RPS` 3 / `AI_SUGGEST_RPM` 100 / ต่อร้าน `floor(RPM/2)` · `THINKING` อายุ >30 วินาที ยึดต่อได้ · `SKIPPED_BOT` = มี `AutoReplyJob` ของ anchor สถานะ `PENDING`/`PROCESSING` และ `updatedAt` ภายใน 5 นาที · `manual` ≤15 ครั้ง/นาที/ผู้ใช้

### 8.15 ส่งอัตโนมัติถึงลูกค้า (feature 00078 — ออกแบบแล้ว ยังไม่ implement · SSOT ฝั่งโค้ดเมื่อเสร็จ: ไฟล์ใน `src/lib/` ที่ SDS §3.1 กำหนด · ทุกค่าเก็บเป็น String + CHECK ที่ DB · ดู §6.72)

| enum / ค่าคงที่ | ค่า |
|---|---|
| `AutoNotifyKind` (5 ค่า) | `ORDER_SUMMARY` (เมื่อสร้างออเดอร์ — สรุปรายการ) · `TRACKING` (เมื่อมีเลขพัสดุ/เปลี่ยนเลข) · `SERVICE_BOOKED` (เมื่อสร้างงานบริการ/นัด) · `SERVICE_STARTED` (เมื่อเริ่มงาน) · `SERVICE_CLOSED` (เมื่อปิดงาน — ไม่ส่งถ้าลูกค้าไม่มาตามนัด) · 🛑 ใช้ **`SERVICE_CLOSED`** ไม่ใช่ `SERVICE_FINISHED` (HR16 คำว่า "ปิดงาน") · ร้านเห็นเฉพาะ kind ที่ vertical ตน ใช้ได้ (`kindsForVertical`) |
| `AutoNotifyLedger.status` | `INTENT` · `SENT` (= ปลายทางรับแล้ว ไม่ใช่ลูกค้าอ่านแล้ว) · `FAILED` · `SKIPPED` |
| `AutoNotifyLedger.reason` (8 ค่า · บังคับเมื่อ `FAILED`/`SKIPPED`) | `DAILY_CAP` · `EMPTY_MESSAGE` · `WINDOW_CLOSED` · `QUOTA_EXCEEDED` · `REJECTED_BY_PLATFORM` · `NOT_ELIGIBLE_ANYMORE` · `UNCERTAIN_SEND` (**เพิ่มโดยมติ Controller** — `claimedAt` ค้างไม่รู้ผล ห้ามยิงซ้ำ) · `RESEND_LIMIT` (**เพิ่มโดย D-4** — เลขพัสดุใหม่ครั้งที่ 4+) · เหตุผลที่ "ไม่บันทึก" (SWITCH_OFF / NO_ROOM / BACKDATED / ALREADY_SENT / SERVICE_NO_SHOW) ไม่อยู่ในชุด |
| `ChatMessage.autoReplyKind` | `null` (คนส่ง) · `AUTO` (บอทตอบ) · `AUTO_TEST` (เดิม) · **`AUTO_NOTICE`** (ใหม่ — ข้อความแจ้งอัตโนมัติจากระบบ ไม่ใช่บอท) · **`AUTO_FOLLOW`** (feature 00095 — ฟองบอทติดตามยอดขาย · ไม่อยู่ใน `AUTO_REPLY_KINDS` · ไม่เขียน `lastSenderRole` — ดู §8.22) — 🛑 `AUTO_NOTICE` ยังเป็น `IS NOT NULL` จึงไม่นับเป็น "คนตอบ" แต่ **ต้องไม่ถูกนับเป็นบอท/DeepBot/DeepAI** · ผู้บริโภคที่ตีความ "ไม่ null = บอท" ต้องแก้ (`auto-reply.service`, `chat-desk/rules.ts`, `chat.service`, `InboxList`, `ThreadMessageList`, `conversations/route`) — ดู SDS §0 F-5 |
| `OrderEvent.type` | +3 ค่า: ดู §8.1b |
| env | `FB_CHAT_APP_ID` (ไม่ใช่ `META_APP_ID`) — ดู §5.3 |
| เพดานต่อห้องต่อวัน | ค่าตั้งต้น **5** · ช่วงที่ตั้งได้ **1..20** · นับ `status IN ('INTENT','SENT')` ตั้งแต่เที่ยงคืนเวลา Asia/Bangkok · บอทติดตามยอดขาย 00095 **ไม่นับรวม** (ไม่เขียน/ไม่เรียก `AutoNotifyLedger` — `sales-follow-engine.service.ts` ห้ามโดยตั้งใจ) |
| `trackingNoticeTiming` (00080) | `ON_SAVE` (ค่าตั้งต้น · แจ้งตอนบันทึกเลข) · `ON_DISPATCH` (แจ้งตอนกด "จัดส่งแล้ว") — ดู §8.16 |
| เทมเพลต | **1..500 code point** · ตัวแปรเป็น allow-list ต่อ kind (ตาราง PRD §3.4 ของ 00078): `ORDER_SUMMARY` = `{คำเรียกรายการ}` `{รายการสินค้า}` `{ยอดสุทธิ}` `{ลิงก์คำสั่งซื้อ}` ฯลฯ · `TRACKING` = `{ชื่อร้าน}` `{ชื่อลูกค้า}` `{เลขคำสั่งซื้อ}` `{ขนส่ง}` `{เลขพัสดุ}` `{ลิงก์ติดตามพัสดุ}` `{ลิงก์คำสั่งซื้อ}` · `SERVICE_*` = `{ชื่อร้าน}` `{ชื่อลูกค้า}` `{บริการ}` `{วันเวลานัด}` `{เวลาเริ่มงาน}`/`{เวลาปิดงาน}` (ตาม kind) `{ลิงก์งาน}` (ชื่อเดียวทั้ง 3 จังหวะบริการ) · ห้ามตัวแปร `internalNote` / ที่อยู่ / เบอร์ลูกค้า / ยอดที่ชำระแล้ว-ค้างชำระ (OOS-14) |

### 8.16 ขั้นตอนจัดส่งแบบส่งเอง (feature 00080 — ออกแบบแล้ว ยังไม่ implement · SSOT ฝั่งโค้ดเมื่อเสร็จ: `src/lib/order-stage.ts` + `src/lib/manual-shipment.ts`)

| enum / ค่าคงที่ | ค่า |
|---|---|
| `ShippingStageKey` (เพิ่ม) | **`AWAITING_DISPATCH`** — ป้าย **"รอจัดส่ง"** · คำนวณ = `PENDING` + มีแถว `ShipmentTracking` + ไม่มี live iShip · ไม่ใช่ค่าที่เก็บใน `Order.status` · ต้องเติมทุก `Record<ShippingStageKey,…>` (tsc บังคับ) และ `STAGE_BADGE_OVERRIDE` · `OrderStageKey` (stage chip แชท) เพิ่มค่าเดียวกัน |
| `trackingNoticeTiming` | `ON_SAVE` (ตอนบันทึกเลขพัสดุ · ค่าตั้งต้น) · `ON_DISPATCH` (ตอนกดจัดส่งแล้ว) · เก็บที่ `AutoNotifyConfig.trackingNoticeTiming` · ใช้กับส่งเองเท่านั้น (iShip ไม่อ่าน) |
| `OrderEvent.type` | +`MANUAL_DISPATCHED` · +`SELLER_DELIVERED` — ดู §8.1b |
| `Order.status` | **ไม่เพิ่มค่า** (TD-001) |

### 8.17 ติด tag อัตโนมัติ (feature 00083 — SSOT ฝั่งโค้ด: `src/lib/shop-tag-match.ts` + `src/services/shop-tag-auto.service.ts`)

| enum / ค่าคงที่ | ค่า |
|---|---|
| `ShopTagEvent.action` | `ADD` · `REMOVE` |
| `ShopTagEvent.source` | `KEYWORD` (ร้านพิมพ์ข้อความที่มีคำ) · `ORDER_CREATED` (สร้างคำสั่งซื้อผูกห้อง) |
| `SHOP_TAG_LIMITS` | tag ต่อร้าน **50** · tag ที่มีคำ **20** · คำต่อ tag **10** · ชื่อ **1-30** code point · คำ **2-50** code point |
| ผลของตัวติด (`ApplyOutcome.reason`) | `MESSAGE_NOT_FOUND` `NOT_SHOP` `NOT_TEXT` `BOT_MESSAGE` `EMPTY_BODY` `NO_CONTACT` `NO_RULES` `NO_MATCH` `ORDER_ALREADY_CREATED` |
| `ShopTagError.code` → HTTP | `VALIDATION_ERROR` 400 · `TAG_NAME_TAKEN` 409 · `TAG_LIMIT_REACHED` 409 · `KEYWORD_TAG_LIMIT_REACHED` 409 · `TAG_NOT_FOUND` 404 (+ `SHOP_LOCKED` 403 ที่ route) |
| ตัวเทียบ | `matchesTriggerPhrase` ของ 00061 (NFC · lowercase · ยุบช่องว่าง · ไม่ลบสัญลักษณ์ · substring) — ห้ามใช้ `normalizeMessage` ของ auto-reply |

### 8.18 Flash Express ตรง (feature 00084 — SSOT ฝั่งโค้ด: `src/lib/flash/{status,errors,constants,gate,webhook-parse}.ts` · ทุกค่าเก็บเป็น String)

| enum / ค่าคงที่ | ค่า |
|---|---|
| `ShopShippingAccount.provider` | `ISHIP` (ค่าเดิมทุกแถว) · `FLASH` |
| `OrderShipment.status` (เพิ่ม) | `NEEDS_REVIEW` — Flash ตอบ 1003 โดยไม่มี pno · ออกได้ทางเดียวด้วย resolve `LINK_PNO` / `REOPEN` · **ไม่นับเป็น "ลองใหม่ได้"** |
| `ShopShippingAccount.webhookStatus` | `NOT_SET` · `REGISTERED` · `FAILED` · `EXTERNAL` |
| สถานะต่อชนิด webhook (`FlashWebhookReport.kinds[].state`) | `EMPTY` · `OURS` · `OTHER_DEEP` · `EXTERNAL` · `UNKNOWN` — action: `SET` · `KEPT` · `SKIPPED` · `FAILED` (ตั้งอัตโนมัติ: EMPTY + OTHER_DEEP · ต้อง override: EXTERNAL · ไม่ทับ: UNKNOWN) |
| `ShopShippingAccount.labelSize` | `BIG` (100×180 มม. ค่าเริ่มต้น) · `SMALL` (100×75) |
| ชนิด webhook ของ Flash (`FlashWebhookKind` → `webhookApiCode`) | `status`=0 · `weight`=1 · `price`=2 · `courier`=3 · `routes`=4 (`serviceCategory` = 1) |
| Flash `state` → `carrierStatus` (`mapFlashState`) | (ไม่มี route)→`order_success` · 1→`picked_up` · 2→`in_transit` · 3→`progress` · 4→`issue` · 5→`delivered` · 6→`issue` · 7→`return` · 8→`close` · 9→`cancelled` · ค่าอื่น = คงสถานะเดิม (null) · **ไม่มีทางได้ `payment_success`/`codSettledAt`** |
| state ที่ต้องยืนยันด้วย `routes` ก่อนประทับ (`FLASH_VERIFY_STATES`) | 4 · 5 · 6 · 7 · 8 · 9 |
| `markerCategory` (`describeMarker`) | 14 ผู้รับเลื่อนวันรับ · 40 ไม่อยู่/ไม่รับสาย · 17 ปฏิเสธรับ · 23 ที่อยู่ผิด · 25 เบอร์ผิด · 26 ยอด COD ไม่ถูก · 29 เบอร์ไม่มีอยู่จริง · อื่น ๆ = "พัสดุมีปัญหา (สาเหตุตามที่ Flash แจ้ง)" |
| Flash courier `state` → `ShipmentPickup.status` (`FLASH_PICKUP_STATE`) | 0→`REQUESTED` · 1→`ACCEPTED` · 2→`CLOSED` · 3→`ACCEPTED` (อัปเดต `currentTicketPickupId`) · 4→`CANCELLED` · นอกชุด=คงเดิม |
| `FLASH_COST_COMPONENTS` (→ `carrierPrice`) | `freightPrice` + `remoteAreaFee` + `speedFee` + `valueInsuranceFee` + `opdInsureFee` + `packagingFee` + `labelFee` (สตางค์) · `codFee` แยกเสมอ ไม่รวม · `carrierPrice` เป็น null ถ้า `freightPrice` ไม่ >0 |
| `FLASH_LIMITS` (`constants.ts`) | `carrierPriceMaxBaht` 10,000 · `codFeeMaxBaht` 10,000 · `codItemsMax` 10 · `itemQuantityMax` 999 · `remarkMax` 200 · `outTradeNoMax` 64 · น้ำหนักจริงจาก webhook 1–100,000 กรัม (`readFlashWeight`) |
| `FLASH_POLL` | `throttleMs` 15 นาที/ร้าน · `maxShopsPerRun` 40 · `pnoChunkChars` 500 (`routesBatch`) · `lookbackDays` 45 · `fallbackRoutesPerShop` 8 · `podRepairPerShop` 5 |
| `FlashWebhookOutcome` (`handleFlashWebhook`) | `APPLIED` · `IGNORED_NO_DATA` · `IGNORED_VERTICAL` · `IGNORED_UNKNOWN_KIND` · `IGNORED_NO_SHIPMENT` · `TOKEN_INVALID` · `RETRY` — เฉพาะ `RETRY` ตอบ 503 ที่เหลือ 200 success |
| `ShipmentEvent.source` (เพิ่ม) | `WEBHOOK_RAW` — payload ดิบของ Flash (ฝั่งอ่านไทม์ไลน์ของ Flash กรองออก) |
| `ShipmentEvidence.reason` (เพิ่ม) | `flash_pod` |
| `FlashErrorCode` (→ HTTP) | `MERCHANT_NOT_FOUND` 409* · `SIGN_INVALID` 409* · `DUPLICATE_ORDER` 409 · `SENDER_ADDRESS_INVALID` 422 · `RECEIVER_ADDRESS_INVALID` 422 · `PARCEL_NOT_FOUND` 404 · `COD_NOT_ENABLED` 422 · `PICKUP_PENDING` 409 · `PICKUP_NOT_CANCELLABLE` 409 · `NOT_CANCELLABLE` 409 · `NOT_MERCHANT_PARCEL` 422 · `POSTCODE_INVALID` 422 · `SENDER_OUT_OF_AREA` 422 · `INVALID_REQUEST` 422 · `UPSTREAM_ERROR` 502 · `UPSTREAM_TIMEOUT` 504 · `UNKNOWN_CODE` 502 · (*2 ตัวแรก = 422 บนเส้น `/connection*`; `invalidatesConnection` = เฉพาะ 2 ตัวแรก) |
| `FlashServiceError.code` → HTTP | `NOT_CONNECTED` 409 · `FEATURE_DISABLED` 404 · `SHIPMENT_EXISTS` 409 · `NEEDS_REVIEW` 409 · `INCOMPLETE_DATA` 422 · `NOT_ELIGIBLE` 403 · `NOT_FOUND` 404 · `INVALID_STATE` 409 · `MERCHANT_IN_USE` 409 · `MERCHANT_CHANGE_NOT_ALLOWED` 409 · `PNO_TAKEN` 409 · `INVALID_INPUT` 400 · `RATE_LIMITED` 429 (verify/connect key ผิดครบ `FLASH_VERIFY_MAX_FAILURES`=5 ใน 15 นาที) |
| ตัวตัดสิน "จบแล้ว" | `isFlashTrackingSettled`: `delivered`/`close`/`cancelled`/`return_success` จบ (**Flash COD จบที่ delivered**) · iShip: `carrierTrackingSettled` เดิม (`delivered`+COD รอ `payment_success`) |

### 8.19 ปิดพัสดุที่มีปัญหา (feature 00085 — SSOT ฝั่งโค้ด: `src/lib/parcel-close.ts` · ทุกค่าเก็บเป็น String + CHECK ที่ DB)

| enum / ค่าคงที่ | ค่า |
|---|---|
| `PARCEL_CLOSE_REASONS` → `problemCloseReason` | `FIRE` ไฟไหม้ · `LOST` ของหาย · `DAMAGED` สินค้าเสียหาย · `OTHER` อื่น ๆ (ต้องมี `problemCloseNote` 5-200) — ป้ายใน `PARCEL_CLOSE_REASON_LABEL` |
| `PARCEL_CLOSE_OUTCOMES` → `problemCloseOutcome` | `DELIVERY_FAILED` = ผล A "ส่งไม่สำเร็จ" (ของไม่ถึงผู้รับ) · `LOST_ON_RETURN` = ผล B "ส่งสำเร็จ · คืนไม่สำเร็จ" (ถึงผู้รับแล้วหายตอนส่งคืน) — ป้าย/ไอคอน/ข้อความผู้ซื้อใน `PARCEL_CLOSE_META` (`package-off` / `arrow-back-up`) |
| `PARCEL_CLOSE_BASES` → `problemCloseBasis` | หลักฐานที่ใช้ตัดสินช่วงที่หาย เรียงแรง→อ่อน: `DELIVERED_AT` (`deliveredAt` ไม่ว่าง) · `EVENT` (มี `ShipmentEvent` สถานะ ∈ `DELIVERED_CARRIER_STATUSES`) · `ORDER_CONFIRMED` (`Order.status='CONFIRMED'`) · `NONE` (ไม่มีหลักฐาน ⇒ ถือว่าไม่ถึงผู้รับ = A) |
| `decideLossPhase` | `deliveredAt`→B/`DELIVERED_AT` · `hasDeliveredEvent`→B/`EVENT` · `orderStatus==='CONFIRMED'`→B/`ORDER_CONFIRMED` · ไม่มี→A/`NONE` |
| `needsRefundAnswer(outcome,isCod)` | `outcome==='LOST_ON_RETURN' && !isCod` (COD ไม่เคยได้เงิน จึงไม่ถาม) |
| `parcelCloseExcludesRevenue(outcome,isCod,refunded)` | `outcome==='DELIVERY_FAILED' \|\| isCod \|\| refunded===true` → เก็บแช่แข็งที่ `problemCloseExcludesRevenue` ตอนปิด (แก้ `paymentMethod` ทีหลังไม่ตาม — เลิกปิดแล้วปิดใหม่) |
| `ParcelCloseBlockCode` (`canCloseParcelProblem`) | `NOT_FORWARD` · `NOT_ACTIVE` · `ALREADY_CLOSED` · `NOT_IN_PROBLEM` · `ORDER_FINISHED` · `NOT_SHIPPED_MODE` · `SERVICE_SHOP_UNSUPPORTED` — เช็คตามลำดับนี้ |
| `ParcelCloseErrorCode` (`PARCEL_CLOSE_ERROR_CODES`, service) | block code ทั้ง 7 + `REFUND_ANSWER_REQUIRED` · `NOT_FOUND` · `OUTCOME_CHANGED` · `NOT_CLOSED` (11 ค่า) → HTTP ดู §7.33 |
| `ShippingStageKey` (เพิ่ม) | **`DELIVERY_FAILED`** — ป้าย "ส่งไม่สำเร็จ" เทา (`bg-default-100 text-default-800`) · ผล A เท่านั้น · ผล B ใช้ `DONE` เดิม · **ห้ามอยู่ใน `SHIPPING_STAGE_LABEL`** (`Exclude<…,'DONE'\|'NOT_SHIPPING'\|'DELIVERY_FAILED'>`) เพื่อไม่ให้มีตัวกรอง `?stage=DELIVERY_FAILED` ที่ไม่มีชิปพาไป · ป้ายอยู่ที่ `STAGE_BADGE_OVERRIDE.DELIVERY_FAILED` · `SHIPMENT_STAGE_DOT_INDEX.DELIVERY_FAILED = 2` (ห้าม 4 = แถบเขียวครบ) · อยู่ใน `ALL_SHIPPING_STAGES` (ตัวนับขึ้น 0 ได้) |
| `OrderStageKey` (เพิ่ม) | **`DELIVERY_FAILED`** (ชิปแถวแชท · `ORDER_STAGE_META` คำ/สี/ไอคอนเดียวกับ stage ข้างบน) · ผล B ใช้ `DELIVERED` เดิม · **แสดง 3 วันนับจาก `problemClosedAt`** (`DELIVERED_VISIBLE_MS`) ไม่ใช่เวลาที่ขนส่งขยับ แล้วชิปหาย |
| `isActionableShippingStage(stage)` | `stage` ∉ {`DONE`,`DELIVERY_FAILED`,`NOT_SHIPPING`} = ยังเป็นงานค้างของร้าน — ไซต์ที่เคยเขียน `stage !== 'DONE'` ต้องเรียกตัวนี้ (กันใบที่ปิดแล้วถูกนับเป็นงานค้าง) |
| `holdsParcelProblem(code, problemAt, parcelClosed)` | พารามิเตอร์ที่ 3 **บังคับ** (`src/lib/iship/status.ts`): `parcelClosed===true` → คืน `false` บรรทัดแรก ชนะสถานะ `issue` ที่ขนส่งส่งมาทีหลัง |
| `OrderEvent.type` | +`PARCEL_PROBLEM_CLOSED` · +`PARCEL_PROBLEM_REOPENED` (35 ค่ารวม) — ดู §8.1b · `ORDER_EVENT_META`: ป้าย "ปิดพัสดุที่มีปัญหา" (`package-off`) / "เลิกปิดพัสดุ" (`arrow-back-up`) โทน `neutral` ทั้งคู่ |
| `hasParcelCloseConflict` (แถบเตือน) | `carrierStatusAt <= closedAt` → false (ยังไม่มีข้อมูลใหม่) · A: ขัดเมื่อสถานะใหม่ ∈ `DELIVERED_CARRIER_STATUSES` ∪ `RETURNED_CARRIER_STATUSES` ∪ `IN_TRANSIT_CARRIER_STATUSES` · B: ขัดเมื่อ `return_success` เท่านั้น (`issue` ไม่ขัด) · แค่เตือน + ปุ่ม "เลิกปิด" **ไม่พลิกเงิน/กองเอง** |
| `shouldOfferParcelClose` (UI แผงพัสดุ) | `status==='CREATED' && !isDryRun && !problemClose && holdsParcelProblem(carrierStatus, problemAt, false)` — ไม่มีสถานะออเดอร์ในมุมมองนี้ ออเดอร์จบแล้ว server ตอบ 409 แล้ว UI แจ้ง |

### 8.20 งานพนักงานร้านบริการ (feature 00086 — implement ครบบน branch ยังไม่ merge · ทุกค่าเก็บเป็น String + CHECK ที่ DB)

| enum / ค่าคงที่ | ค่า |
|---|---|
| `Order.arrivalMode` / `ArrivalMode` (`src/lib/arrival-mode.ts`) | เก็บ: `BOOKED` "จองล่วงหน้า" · `WALK_IN` "หน้าร้าน" (เดิม "เดินเข้ามา") · ค่าแสดงเพิ่ม `UNSCHEDULED` "ยังไม่ระบุเวลา" (= NULL ไม่เก็บ) · อ่านผ่าน `arrivalModeOf()` (ค่าเก็บ → สูตรเดิม → ยังไม่ระบุ) · ชิป `arrivalChipMeta` ติดทั้งสองค่า |
| `ServiceStatusKey` (เพิ่ม · ฝั่งร้าน) | `IN_SERVICE` "กำลังให้บริการ" (primary) · `FINISHED_AWAITING_CLOSE` "ทำเสร็จ · รอปิดงาน" (warning) — ชนะป้ายนัด แพ้ปิดงาน/ไม่มาตามนัด/ลูกค้ายืนยัน · ฝั่งลูกค้าไม่เห็น · งานหน้าร้านยังไม่เริ่ม = `WALK_IN` ฝั่งร้าน **"รอเริ่มงาน"** / ฝั่งลูกค้า "รับงานแล้ว" (มติ 2026-10-30 · เดิมฝั่งร้าน "รับงานแล้ว" ชนกับปุ่ม "รับงานนี้" · คำศัพท์บริการ `stageOrderedLabel` ใน `seller-menu.ts` ตาม) (คำขอเลื่อน/ยืนยันนัดจากลูกค้าชนะ) · แถบสถานะในแชท (`chat-service-progress.ts`) + ขั้น `IN_SERVICE` / `FINISHED_AWAITING_CLOSE` · ชิปรายการแชท (`serviceProgressFace` ใน `order-stage.ts`) งานหน้าร้าน = "รอเริ่มงาน" แทน "นัด {วันที่}" |
| `Shop.serviceJobPhotoMode` | `REQUIRED` บังคับ ≥1 รูป · `OPTIONAL` ไม่บังคับ (ค่าเริ่มทุกร้าน) · `NONE` ไม่ใช้รูป (บันทึกข้อความอย่างเดียว) |
| `ServiceJobRecord.phase` | `BEFORE` รูปก่อนทำ (ตอนเริ่ม) · `AFTER` รูปหลังทำ (ตอนทำเสร็จ) · ≤10 รูป (`SERVICE_JOB_MAX_PHOTOS`) |
| `OrderEvent.type` (เพิ่ม) | `SERVICE_ASSIGNED` "มอบงาน" · `SERVICE_CLAIMED` "รับงาน" · `SERVICE_UNASSIGNED` (`meta.reason` = `MANUAL` \| `MEMBER_REMOVED` "ถูกนำออกจากร้าน" \| `ROLE_REMOVED` "ไม่ได้เป็นช่างแล้ว") · `SERVICE_FINISHED` "ทำเสร็จแล้ว" — meta คีย์ใหม่ `assigneeNameSnapshot`, `previousAssigneeNameSnapshot`, `photoCount`, `hasNote` · รวม **39 ค่า** · ช่างเห็นทั้ง 4 (`filterOrderEventsForNoMoney`) |
| `AutoNotifyKind` (เพิ่ม) | `SERVICE_FINISHED` "เมื่อทำเสร็จ" · `KINDS_BY_VERTICAL.SERVICE_QUEUE` เท่านั้น · `IMPLICIT_KINDS` (ไม่มีแถวสวิตช์) · ส่งเมื่อ `serviceJobPhotosBuyerVisible` ∧ mode ≠ NONE · ไม่เข้าเงื่อนไข = `PHOTOS_NOT_BUYER_VISIBLE` (ไม่ลง ledger) |
| `Notification.kind` (เพิ่ม) | `service_job_claimed` · `service_job_started` · `service_job_finished` · `service_job_closed` (refId = publicToken) · `staff_expense` (refId = expense id) — มติ 2026-10-30: เขียนใหม่เฉพาะ `finished`/`closed` (`SERVICE_JOB_NOTIFY_EVENTS`) · `claimed`/`started` คงไว้อ่านแถวเก่า |
| push `data.type` (เพิ่ม) | `service-job` · `staff-expense` (+ `shopId`) |
| error code ใหม่ | `STAFF_FLAGS_NOT_AVAILABLE` · `CLOSE_JOB_NEEDS_START_ROLE` · `ARRIVAL_MODE_REQUIRED` · `ARRIVAL_BOOKED_NEEDS_TIME` · `ARRIVAL_WALK_IN_NEEDS_QUEUE` · `ASSIGNEE_NOT_TECHNICIAN` · `SERVICE_JOB_PHOTO_REQUIRED` · `SERVICE_JOB_PHOTOS_DISABLED` · `SERVICE_JOB_PHOTO_MISSING` · `SERVICE_JOB_TOO_MANY_PHOTOS` · `SERVICE_JOB_NOT_ASSIGNEE` · `SERVICE_JOB_CLAIM_TECHNICIAN_ONLY` · `SERVICE_JOB_UNASSIGNED` · `SERVICE_JOB_ALREADY_ASSIGNED` · `SERVICE_JOB_NOT_STARTED` · `SERVICE_JOB_NOT_FINISHED` · `SERVICE_JOB_NO_SHOW_AFTER_START` (ข้อความไทย `SERVICE_JOB_ERROR_MESSAGE` · `src/lib/service-job.ts`) |

### 8.21 ส่งยอดขายให้ Meta (feature 00089 — SSOT ฝั่งโค้ด: `src/lib/meta-capi/{events,triggers,payload,classify,gate,ui}.ts` + `src/services/meta-capi*.service.ts` · ทุกค่าเก็บเป็น String ไม่มี CHECK ที่ DB)

| enum / ค่าคงที่ | ค่า |
|---|---|
| `CapiEventKey` → ชื่อ Meta (`CAPI_EVENTS` · เลือกได้ 12 ตัว · ไม่มี PaymentSlipAttached) | `PURCHASE`→Purchase · `ORDER_CREATED`→OrderCreated · `INITIATE_CHECKOUT`→InitiateCheckout (ไม่มียอด) · `ADD_PAYMENT_INFO`→AddPaymentInfo · `ORDER_SHIPPED`→OrderShipped · `ORDER_DELIVERED`→OrderDelivered · `ORDER_CANCELED`→OrderCanceled · `ORDER_RETURNED`→OrderReturned · `VIEW_CONTENT`→ViewContent · `CART_ABANDONED`→CartAbandoned · `LEAD_SUBMITTED`→LeadSubmitted · `QUALIFIED_LEAD`→QualifiedLead (2 ตัวท้าย `source=TAG_RULE` จุดจากกฎแท็กเท่านั้น · ที่เหลือ `SYSTEM`) |
| `PurchaseAt` (`MetaCapiPageSetting.purchaseAt`) | `CREATE` (ค่าตั้งต้น) "สร้างคำสั่งซื้อ" · `CONFIRM` "ยืนยัน" = ลูกค้า/ระบบยืนยันรับ **หรือ** ชำระครบ อันไหนก่อน · `PAYMENT` "ชำระครบ" |
| `ValueMode` (`eventOptions[k].valueMode`) | `NET` (ค่าตั้งต้น) = `totalAmount` · `NO_VAT` = `totalAmount − vatAmount` (ไม่ติดลบ · ปัด 2 ตำแหน่ง · THB) · ไม่มี "ไม่รวมค่าส่ง" |
| `OrderTrigger` (`triggers.ts`) | `CREATED` · `DRAFT_PROMOTED` · `CONFIRMED` · `FULLY_PAID` · `SLIP` · `SHIPPED` · `DELIVERED` · `CANCELED` · `RETURNED` — `DRAFT_PROMOTED` ไม่ทำอะไรเมื่อ `countPromotedDraft=false` |
| `MetaCapiDataset.source` | `PAGE` ใช้ token เพจ · `MANUAL` ร้านกรอก token เอง |
| `MetaCapiDataset.status` | `ACTIVE` · `STOPPED` (token เสีย/ไม่มีสิทธิ์) |
| `MetaCapiEvent.status` | `PENDING` · `SENT` · `FAILED` · `SKIPPED` |
| `MetaCapiEvent.reason` | `RETRYING` · `TOKEN_OR_PERMISSION` · `MAX_ATTEMPTS` · `REJECTED` · `TOO_OLD` (`NULL` เมื่อ `SENT`) |
| `SendOutcome` (`classifySendResult`) | `OK` (2xx ∧ `events_received ≥ 1`) · `FAIL` (2xx แต่ <1 · 4xx อื่น) · `STOP` (`error.code` ∈ {190, 102, 10, 200–299} หรือ 100 ∧ message ตรง `/missing permission/i`) · `RETRY` (`error.code` ∈ {1, 2, 4, 17, 32, 341, 613, 80004} · HTTP 429 · ≥500 · 0 = ต่อไม่ติด) |
| `CapiErrorCode` | `FEATURE_DISABLED` · `NOT_FOUND` · `INVALID_INPUT` · `TOKEN_REQUIRED` · `DATASET_LIMIT` · `DATASET_DUPLICATE` · `PAGE_EVENTS_PERMISSION` · `META_ERROR` · `NO_CONVERSATION` |
| `eventTime` (event_time ที่ส่ง Meta) | trigger `CREATED` (ORDER_CREATED + PURCHASE จังหวะ CREATE) = `clampCapiEventTime(Order.createdAt, now)` (`src/lib/meta-capi/event-time.ts`): ย้อนได้ ≤ 7 วัน−1 ชม. · เก่ากว่าหรืออนาคต = เวลาบันทึก (Meta ปฏิเสธทั้งคำขอถ้าเก่ากว่า 7 วัน) · trigger อื่นทั้งหมด (ยืนยันร่าง/ยืนยัน/ชำระ/จัดส่ง/…) = เวลาที่เกิดจริง · ไม่ส่งซ้ำเมื่อแก้วันที่ทีหลัง (คีย์กันซ้ำเดิม) |
| `dedupeKey` (BR-CAPI-01 · unique ต่อ dataset) | `<event_key lowercase>:<orderId>` สำหรับ purchase/order_created/initiate_checkout/add_payment_info/order_shipped/order_delivered/order_canceled/order_returned · `view_content:<conversationId>:<productId>:<YYYY-MM-DD เวลาไทย>` · `cart_abandoned:<chatMessageId>` · Lead: `<event lowercase>:<conversationId>:<tagId>:<epoch ms>` (ไม่ใช่คีย์กันซ้ำ — ด่าน 30 วันตรวจแถวเดิม) |
| `CapiPageStatus` (ป้ายบน UI · `capiPageStatus`) | `off` (ปิด/ไม่มี dataset) · `sending` (เปิด ไม่มี dataset หยุด) · `problem` (หยุดบางชุด) · `stopped` (หยุดทุกชุด) — ไม่มีสถานะเขียว (เปิดสวิตช์ ≠ Meta รับแล้ว) |
| capability | **`X9`** = ตั้งค่า Meta CAPI = `[OWNER]` (`src/lib/shop-permissions.ts`) — ดู §9.17 |

**ค่าคงที่:** dataset ≤ **3**/เพจ · `label` ≤ 60 · token ≤ 512 ไม่มีช่องว่าง · Dataset ID `^\d{1,32}$` · `testEventCode` ≤ 64 · กฎแท็ก ≤ **20**/เหตุการณ์ · `valueBaht` 0–**10,000,000** · แนบสินค้า ≤ **100** รายการ (เกิน = ไม่แนบ `contents`) · ลองใหม่ **3** ครั้ง (หลัง **1 นาที** แล้ว **5 นาที**) · เก่ากว่า **7 วัน** = `SKIPPED` · ล็อกแถวหมดอายุ **3 นาที** · เก็บแถวคิว **180 วัน (ยกเลิกแล้ว 2026-11-14 — บันทึกการส่งเก็บถาวร ไม่ลบ)** · ด่าน Lead **30 วัน** · CartAbandoned = การ์ดอายุ **24–72 ชม.** · ตัวส่ง `take` **100**/รอบ · กวาด CartAbandoned `take` **500** · `lastRequest`/`lastResponse` ตัด **4000** ตัวอักษร · log `take` ค่าตั้งต้น 20 (1–50) · `stoppedReason` ตัด 300 · วันของ `ViewContent` = เวลาไทย (+7 ชม. คงที่)

### 8.22 บอทติดตามยอดขาย (feature 00095 — SSOT ฝั่งโค้ด: `src/lib/sales-follow-bot/{constants,schemas,decide,sales-stage,conflicts}.ts` · ทุกค่าเก็บเป็น String + CHECK ที่ DB — ดู §6.82)

| enum / ค่าคงที่ | ค่า |
|---|---|
| `SalesStageKey` (7 · `SALES_STAGE_KEYS`) | `NOT_BOUGHT` ยังไม่ซื้อ · `BILLED` เปิดบิล · `ORDER_CONFIRMED` ยืนยันแล้ว · `SHIPPED` ส่งแล้ว · `COMPLETED` สำเร็จ · `PARCEL_PROBLEM` พัสดุมีปัญหา · `CANCELLED` ยกเลิก — 🛑 `ORDER_CONFIRMED` **ไม่ใช่** `Order.status='CONFIRMED'` (อันนั้นแปลว่าผู้ซื้อยืนยันรับ → ตกเป็น `COMPLETED`) · **คำนวณจากออเดอร์ล่าสุดของห้อง** (ไม่ร่าง/ไม่ใช่ทดสอบ · `selectReferenceOrder`) ไม่เก็บเป็นแท็ก/คอลัมน์ |
| ตารางแปลงออเดอร์ → สถานะ (`classifyOrder` · ข้อแรกที่ตรงชนะ) | (1) `CANCELLED` → `CANCELLED` · (2) `RETURNED` / `LOST_ON_RETURN` / กองปัญหา (`PROBLEM`·`RETURNED`·`DELIVERY_FAILED` จาก `deriveShippingStage`) → `PARCEL_PROBLEM` · (3) `status='CONFIRMED'` → `COMPLETED` · (4) กอง `DONE`/`AWAITING_COD` → `COMPLETED` · (5) ไม่ต้องจัดส่ง + `handedOverAt` → `COMPLETED` · (6) กอง `SHIPPING` → `SHIPPED` · (7) COD หรือ `paymentConfirmedAt`/`codReceivedAt` → `ORDER_CONFIRMED` (สลิปที่แนบไม่นับ) · (8) นอกนั้น → `BILLED` · `status` นอก `PENDING\|SHIPPED\|CONFIRMED\|CANCELLED\|RETURNED` = ไม่รู้จัก (`null` ไม่เดาเป็น `NOT_BOUGHT`) · นิยามกอง "ส่ง/ถึง/ปัญหา" ใช้ `deriveShippingStage` ตัวเดียว (HR16) |
| ระยะพักก่อนข้อความใหม่นับเป็นรอบใหม่ (`HOLD_MS` · เทียบ `>`) | `COMPLETED` 7 วัน · `SHIPPED` 14 วัน · `CANCELLED` 0 · สถานะอื่นไม่จบรอบเอง · ขอบเวลาอ่าน `ChatMessage` 30 วัน (`MESSAGE_LOOKBACK_MS`) |
| `SalesFollowBot.status` | `CLOSED` (ค่าตั้งต้น) · `TESTING` (เฉพาะห้องทดสอบ ≤20) · `ACTIVE` · `tagMatch`: `ANY` · `ALL` |
| ชนิดชิ้นในรอบ (`PART_KINDS`) | `TEXT` · `IMAGES` (1..5 รูป/ชิ้น) · `QUICK_MESSAGE` (ข้อความที่ใช้บ่อย — เก็บ id อ่านเนื้อหาตอนส่ง) · 🛑 **เลิก `TEXT_IMAGE`** · การ์ดสินค้า/ปุ่ม = P2 (เพิ่มค่าอย่างเดียว) |
| ช่องทางที่ใช้ได้ (`FOLLOW_PROVIDERS`) | `MESSENGER` · `INSTAGRAM` · `LINE` — **ไม่มี `DEEP`** · กรอบโฆษณา/Meta AI ใช้เฉพาะ Meta (`META_PROVIDERS`) |
| `SalesFollowRun.status` | `ACTIVE` · `DONE` · `STOPPED` |
| `SalesFollowRun.stopReason` (11) | `STAGE_CHANGED` · `TAG_REMOVED` · `BOT_DISABLED` · `BOT_EDITED` · `BOT_DELETED` · `CUSTOMER_REPLIED` · `WINDOW_CLOSED` · `NOT_INTERESTED` · `OUT_OF_SCOPE` · `CONTACT_BLOCKED` · `ADMIN_STOPPED` (ข้อความไทย `STOP_REASON_TEXT` เป็น `Record` — เพิ่มรหัสแล้วต้องมีคำ) |
| `SalesFollowRun.holdReason` (4 · พัก ไม่ใช่หยุด) | `SHOP_NOT_ENABLED` · `META_AI_HOLDING` · `AUTO_REPLY_OFF` · `CHANNEL_NOT_ACTIVE` |
| `SalesFollowSend.status` | `SENDING` · `SENT` · `FAILED` · `SKIPPED` |
| `SalesFollowSend.reason` (7 · บังคับเมื่อ `FAILED`/`SKIPPED`) | `PLATFORM_REJECTED` · `UNCERTAIN_SEND` (ค้าง `SENDING` >10 นาที ไม่ยิงซ้ำ) · `OTHER_APP_CONTROLS` · `LINE_QUOTA_FULL` · `META_WINDOW_REJECTED` (Meta ปฏิเสธนอกกรอบ → หยุด run `WINDOW_CLOSED` ด้วย) · `IMAGE_MISSING` · `EMPTY_MESSAGE` (ทุกชิ้นว่างหลังแทนตัวแปร — ชิ้นเดียวว่างข้ามเป็นรายชิ้น) |
| ลำดับตัดสินต่อ run (`decideRun` · ข้อแรกที่ตรงชนะ · STOP > HOLD > WAIT) | สถานะ/ตราประทับเปลี่ยน→`STAGE_CHANGED` · แท็กไม่ผ่าน/ไม่เหลือเงื่อนไข→`TAG_REMOVED` · บอท `CLOSED`→`BOT_DISABLED` · `structureRev` ไม่ตรง→`BOT_EDITED` · ลูกค้าตอบหลังฟองบอท (ข้อความจริง)→`CUSTOMER_REPLIED` · ครบทุกรอบ→`DONE` · กรอบส่งปิด/ถึงกำหนดไม่ทัน→`WINDOW_CLOSED` · ลูกค้าไม่สนใจ→`NOT_INTERESTED` · หลุดช่องทาง/spam/ซ่อน/นอกห้องทดสอบ→`OUT_OF_SCOPE` · LINE ถูกบล็อก→`CONTACT_BLOCKED` · แล้วจึง HOLD ตามเหตุ 4 ข้อ · ร้านค้างตอบ=WAIT ไม่กำหนด · ยังไม่ถึงเวลา=WAIT · ถึงเวลา=SEND |
| `dueAt` | `max(ร้านตอบล่าสุด, run.lastSentAt) + delayMin(รอบ)` · ไม่มีฐาน = `lastInboundAt` · `lastSentAt` ต้องเป็นเวลาฟองจริง ไม่ใช่เวลาจอง |
| `ChatMessage.autoReplyKind` | เพิ่มค่า **`AUTO_FOLLOW`** (`AUTO_FOLLOW_KIND` ใน `src/lib/auto-reply-constants.ts`) — ฟองบอทติดตาม — 🛑 **ไม่อยู่ใน `AUTO_REPLY_KINDS`** (`AUTO`·`AUTO_TEST`) โดยตั้งใจ เพราะไม่ใช่ "บอทตอบแชท" (งานค้างของ DeepBot ใน `auto-reply.service` ต้องไม่เห็น) · ฟองนี้ **ไม่เขียน `Conversation.lastSenderRole`** (`shopSendSenderRolePatch` คืน `{}` เหมือน `AUTO_NOTICE`) ⇒ ห้องที่ลูกค้าถามค้างยังคงรอแอดมิน (จอ "รอตอบ/ยังไม่อ่าน/โต๊ะแชท 00077" ตัดสินจากค่านี้) · `lastMessageAt`/`lastMessagePreview` ยังเขียนตามปกติ · ผู้บริโภคที่ตีความ "`autoReplyKind` ไม่ null = บอทตอบ" ต้องรู้จักค่านี้ · ดูแถวรวมใน §8.15 |
| `ChatMessage.type` | เพิ่มค่า **`FOLLOW_BOT_NOTE`** (`FOLLOW_BOT_NOTE_TYPE` ใน `src/lib/auto-order-message-type.ts`) = บรรทัดระบบ "บอทหยุด" เป็นสมาชิกตัวที่ 3 ของ `INTERNAL_MESSAGE_TYPES` (`AUTO_ORDER_RESULT` · `META_NOTICE` · `FOLLOW_BOT_NOTE`) · ส่งไม่ได้ (อยู่ใน `StoredMessageType` เท่านั้น) · ไม่ใช่ "ร้านตอบ" · Realtime ไม่ยิง `shop_reply` (migration `…100100`) |

**ขีดจำกัด (`SALES_FOLLOW_LIMITS` — ใช้ทั้ง `schemas.ts` และ `options.limits` ของ API):** รอบ ≤ **10** · ชิ้นต่อรอบ ≤ **5** (`maxParts`) · รูปต่อชิ้น ≤ **5** (`maxImagesPerPart`) · ข้อความต่อชิ้น ≤ **1,000** code point (`maxText`) · `fileId`/`quickMessageId` ≤ **120** ตัวอักษร (`maxIdLength`) · ชื่อบอท ≤ **60** · ห้องทดสอบ ≤ **20** · ช่องทาง ≤ **50**/บอท · แท็ก ≤ **20**/บอท · `delayMin` ≥ **1** (จำนวนเต็ม) · เวลาสะสมทุกรอบ ≤ **10,020** นาที (6 วัน 23 ชม. = กรอบโฆษณา 7 วันหัก 1 ชม.) · รอบที่เวลาสะสม > **1,380** นาที (23 ชม.) ติดป้าย `adOnly` = ส่งได้เฉพาะลูกค้า Meta ที่ทักจากโฆษณา · ตัวแปรในข้อความมี `{ชื่อ}` ตัวเดียว (`ALLOWED_VARIABLES`) — ไม่มีชื่อ = ตัดตัวแปรพร้อมช่องว่างที่ซ้อน (ไม่ใช้ `customerDisplayName` ของ 00078 ที่คืน "ลูกค้า") · ถ้าเพดานรอบ/ชิ้นเปลี่ยนต้องไล่ CHECK ที่ DB พร้อมกัน (`SalesFollowBot_steps_check` · `…Run_nextStep_check` · `…Send_step_check` · `…Send_stepCount_check`) · engine: งบ tick 40 วินาที · ประเมิน ≤50 run · แนบ ≤200 ห้อง/รอบ · `SENDING` ค้าง >10 นาที = ไม่รู้ผล

**หน้าต่างส่งของ Meta (ส่วนที่บอทพึ่ง — SSOT `src/lib/messaging-window.ts` + `src/services/ad-window.service.ts`):** ไม่ใช่ 24 ชม. ตายตัว — หน้าต่างมาตรฐาน `MESSAGING_WINDOW_MS` = 24 ชม. นับจากข้อความล่าสุดของลูกค้า · ลูกค้าที่ข้อความแรกเกิดหลังคลิกโฆษณา Click-to-Messenger/Direct ได้กรอบโฆษณา `AD_WINDOW_MS` = 7 วันหัก 1 ชม. (เผื่อคิว/นาฬิกาเหลื่อม) นับจากข้อความนั้น (ข้อความอัตโนมัติ/โปรโมชันส่งได้ ไม่ต้องติด tag) · `getWindowState` เลือกที่หมดช้ากว่า (`viaAd` = มาตรฐานหมดแล้วแต่กรอบโฆษณายังเปิด) · `HUMAN_AGENT_WINDOW_MS` 7 วัน ใช้ได้เฉพาะ "คนพิมพ์เอง" — **บอท/ส่งอัตโนมัติห้ามใช้** · จุดตัดสิน "ส่งได้ไหม" ของ Meta ต้องผ่าน `getWindowStateWithAd` (ไม่เรียก `getWindowState` ตรงโดยไม่ส่ง `adWindowStartAt`) · บอทติดตามตัดสินใน `decideRun` ด้วย `getWindowState` ที่รับ `adWindowStartAt` จาก facts (LINE ไม่มีกรอบโฆษณา) · แก้บั๊ก 2026-11-16: ก่อนหน้านี้คิด 24 ชม. ทั้งที่โฆษณาให้ 7 วัน → auto-notify 00078 โดน `WINDOW_CLOSED` (22 ใบ/30 วัน)

---

## §9 Authorization Matrix

> "phone parity" = ต้องส่ง `contact` ที่ตรงกับ `order.buyerContact` ใน DB
> "SMS cookie" = HMAC-signed httpOnly cookie จาก `/api/o/sms/[code]`
> **shop derive จาก session userId เสมอ** (DAL ownership — ห้ามรับ shopId จาก client)

### 9.1 Order Operations

| Operation | Guest | Buyer (authed) | Seller-owner | Admin |
|-----------|-------|---------------|-------------|-------|
| ดู order public (`/o/{token}`) | ✅ (ก่อน unlock เห็นแค่บางส่วน) | ✅ | ✅ | ✅ |
| phone-unlock (POST /unlock) | ✅ | ✅ | — | — |
| confirm order | ✅ (phone parity หรือ SMS cookie) | ✅ | — | — |
| cancel order (PENDING เท่านั้น) | ✅ (phone parity; buyerContact ต้องไม่ null) | ✅ | ✅ (session owner) | — |
| ship order | — | — | ✅ | — |
| แนบสลิป | ✅ (phone parity หรือ SMS cookie, PENDING เท่านั้น) | ✅ | — | — |
| ส่ง SMS | — | — | ✅ (wallet ต้องมีเครดิต) | — |
| ตั้ง accessUrl | — | — | ✅ | — |
| ดู buyer phone (SMS cookie) | — | ✅ (ถือ SMS cookie valid) | — | — |
| เขียนรีวิว | ✅ (phone parity) | ✅ | — | — |
| **แก้ไข/ลบรีวิวของตัวเอง** (00041) | ✅ (phone parity, ภายใน 24 ชม.) | ✅ (ภายใน 24 ชม.) | — | — |
| **ตอบกลับ/ลบคำตอบรีวิว** (00041) | — | — | ✅ (owner หรือ `ShopMember(ADMIN)`, ไม่จำกัดเวลา) | — |
| **บันทึกว่าเริ่มยืนยันตัวตน** (00041) | ✅ (ไม่ต้อง login — คืน 204 เสมอ) | ✅ | ✅ | ✅ |

### 9.2 Product / Shop

| Operation | Guest | Buyer | Seller-owner | Admin |
|-----------|-------|-------|-------------|-------|
| ดู public profile `/u/{username}` | ✅ | ✅ | ✅ | ✅ |
| สร้างร้าน | — | ✅ | — | — |
| แก้ข้อมูลร้าน | — | — | ✅ | — |
| CRUD product | — | — | ✅ | — |
| ตั้ง slug (`POST /api/shops/slug`) | — | — | ✅ (ครั้งแรก; หลังตั้งแล้ว = 409 `SLUG_ALREADY_SET` — บังคับใน `setShopSlug()` ตั้งแต่ 2026-08-14 ก่อนหน้านั้นบรรทัดนี้เป็นคำอธิบายที่ไม่มีด่านจริง กันได้แค่ด้วยการที่หน้าจอไม่มีช่องกรอกให้) | — |
| ตรวจ slug (`GET /api/shops/check-slug`) | ✅ | ✅ | ✅ | ✅ |
| เข้า `/onboarding` | — | — | ✅ (seller authed เท่านั้น) | — |

### 9.2b ตัวจัดหน้าร้าน (Page Builder, feature 00035)

| Operation | Guest | Buyer | Seller — OWNER/ADMIN ของร้าน active | Seller — ไม่ใช่สมาชิกร้านนี้ | Admin |
|-----------|-------|-------|--------------------------------------|--------------------------------|-------|
| ดูผลลัพธ์บน `/u`,`/b` (เผยแพร่อยู่) | ✅ | ✅ | ✅ | ✅ | ✅ |
| ดูหน้าที่ปิดเผยแพร่ (`isPublished=false`) | ❌ (`ProfileUnavailable`, HTTP 200) | ❌ | ✅ (`canAccessShop`) | ❌ | ❌ |
| เปิด `/public-profile/builder` (server page, desktop เท่านั้น) | — | — | ✅ (`requireActiveShop` + slug ต้องมีก่อน) | ❌ redirect | — |
| `GET .../library` / `POST .../facebook-posts/mirror` / `PUT /page-builder` / `PATCH .../publish` | — | — | ✅ | ❌ `403 FORBIDDEN` | — |
| โหมด draft preview (`?builderDraft=1`) | เห็นหน้าปกติ (query param ไม่มีผลด้าน authz) | เห็นหน้าปกติ | ✅ mount `BuilderPreviewBridge` | เห็นหน้าปกติ | เห็นหน้าปกติ |

> enforce ทั้ง 2 ชั้น: **server** (`canAccessShop` ทุกฟังก์ชันใน `shop-page-layout.service.ts` เป็นบรรทัดแรกเสมอ) และ **หน้าจอ** (`(fullscreen)` layout guard + `requireActiveShop` ที่ `page.tsx`) — ไม่มี role `STAFF` ในระบบ จึง "OWNER + ShopMember(role=ADMIN)" เทียบเท่ากับ `canAccessShop` ตรง ๆ

### 9.2c Comment Auto-Reply (feature 00038)

| Operation | Guest | Buyer | Seller — สมาชิกร้านของเพจนี้ | Seller — ไม่ใช่สมาชิกร้านนี้ | Admin |
|-----------|-------|-------|-------------------------------|--------------------------------|-------|
| `PATCH /api/shops/comment-reply/config` | — | — | ✅ (`canAccessShop`) | ❌ (shop derive จาก session — ไม่เห็นข้อมูลร้านอื่นเลย) | — |
| `GET /api/shops/comment-reply/logs` | — | — | ✅ | ❌ | — |
| `POST /api/chat/comments/[commentId]/private-reply` | — | — | ✅ (ownership ผ่าน `comment→post→channel→shop`) | ❌ `403 FORBIDDEN` | — |
| `POST/DELETE /api/chat/comments/[commentId]/resolve` | — | — | ✅ (ownership ผ่าน `comment→post→channel→shop`) | ❌ `403 FORBIDDEN` | — |
| `POST /api/chat/comments/resolve-expired` | — | — | ✅ (`resolveChatScope` + `assertShopsAccessible`) | ❌ `403 FORBIDDEN` | — |
| ปุ่ม "ทักแชท" ใช้ได้แม้ปิดสวิตช์อัตโนมัติ | — | — | ✅ (ไม่ผูกกับสวิตช์เลย) | — | — |

### 9.3 Verification

| Operation | Guest | Buyer/Seller | Admin |
|-----------|-------|-------------|-------|
| ดู verification ตัวเอง | — | ✅ | ✅ |
| ส่ง verification request | — | ✅ | — |
| approve/reject verification | — | — | ✅ (self-review block: ห้าม approve ของตัวเอง — guard ที่ `verification.service.ts:reviewVerification`) |

### 9.4 Wallet / TopUp

| Operation | Guest | Seller | Admin |
|-----------|-------|--------|-------|
| ดู wallet (balance + transactions) | — | ✅ (session-scoped) | — |
| สร้าง TopUpRequest | — | ✅ | — |
| poll wallet events | — | ✅ | — |
| approve TopUpRequest | — | — | ✅ (RC-7: ห้าม approve ร้านตัวเอง — guard ที่ route) |
| reject TopUpRequest | — | — | ✅ (RC-7 เหมือนกัน) |

### 9.5 Files

| ประเภทไฟล์ | Guest | Buyer/Seller (เจ้าของ) | Admin |
|-----------|-------|----------------------|-------|
| Public image (product/shop) | ✅ | ✅ | ✅ |
| KYC document | ❌ | ✅ (เจ้าของ record เท่านั้น) | ✅ |
| TopUp slip | ❌ | ✅ (เจ้าของร้าน) | ✅ |
| Order payment slip | ❌ | ✅ (เจ้าของร้าน) | ✅ |

### 9.6 Admin Panel

| Resource | Admin |
|----------|-------|
| Dashboard 8 metrics | ✅ |
| User list + trust score | ✅ |
| Verification queue + review | ✅ (self-review block) |
| Order monitoring | ✅ (read-only) |
| Badge CRUD | ✅ |
| TopUp queue + approve/reject | ✅ (self-block RC-7) |

**Admin privilege:** ตั้งผ่าน `User.isAdmin=true` ใน DB seed เท่านั้น — ไม่มี self-service elevation

### 9.7 Finance / Cost (feature 00016 — อัปเดต 2026-08-08)

> 🛑 **แทนที่โดย 00071 P1 (implement แล้ว):** ธง `staffCanViewFinance` เลิกอ่าน · การเงินเต็ม + ต้นทุนสินค้า = **เจ้าของเท่านั้น** (F1-F3, P3) · ผู้ดูแล (ADMIN) เห็นระดับ "รายใบ" (PER_ORDER) · ดู §9.11

| Operation | Seller-owner | Staff (ShopMember ADMIN) |
|---|---|---|
| `/expenses` — CRUD ค่าใช้จ่าย + รายงาน P&L | ✅ | ❌ `403 FORBIDDEN_ROLE` / หน้าแจ้งไม่มีสิทธิ์ |
| กำไรสุทธิบน 3 surface หน้ายอดขาย | ✅ | ❌ |
| **กำไรรายออเดอร์ (`/orders/[token]`)** | ✅ | ❌ **ไม่อยู่ใน flight payload ด้วย** ไม่ใช่แค่ไม่ render |
| ตั้ง/แก้ `Product.cost` (ฟอร์มสินค้า · CSV import) | ✅ | ❌ ส่ง `cost` = `403 FORBIDDEN_ROLE` |
| เห็นต้นทุน/มาร์จิ้นในรายการสินค้า · `items[].cost` ของออเดอร์ | ✅ | ❌ ไม่มีคีย์ใน payload |
| ยอดซื้อสะสมลูกค้า · กระเป๋า/เครดิต AI (ยอดคงเหลือ) | ✅ | ❌ |

✅ **KG-EXT-01 (ช่องว่าง `Product.cost` ที่ `staffCanViewFinance` ไม่ครอบ) ปิดแล้วโดย 00071 P1** — route สินค้า/CSV ตัดสินด้วย capability P3 (`can(rolesFromMembership(role), 'P3')`) ไม่มีฟังก์ชัน `isCostEditAllowed` ในโค้ดแล้ว

🛑 **ไม่มี gate ของ subscription ในหมวดนี้อีกแล้ว** — ถ้าเจอโค้ดที่เรียก `getSubscriptionStatus()` แล้วบล็อกการเข้าถึงต้นทุน/P&L แปลว่าตกหล่นจากรอบ D-EXT-1 ให้ถอด. `getSubscriptionStatus()` ที่เรียกจาก **AI quota / โควตาหลายร้าน / หน้าจัดการแพ็กเกจ** เป็นคนละเรื่อง — ห้ามแตะ

---

### 9.8 แผนการตรวจสอบร้านค้า (feature 00060 — backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ)

| ผู้เรียก | เงื่อนไข | เข้าถึงได้ |
|---|---|---|
| OWNER ของร้าน | `Shop.vertical === 'LODGING'` | `/api/seller/inspection/**` ทั้งอ่าน+เขียน |
| ADMIN ของร้าน (`ShopMember.role='ADMIN'`) | เป็นสมาชิกร้านนั้น | `GET /api/seller/inspection` เท่านั้น — mutation ได้ `403 NOT_OWNER` |
| **ผู้ตรวจ** (`User.isInspector === true`) | รอบตรวจนั้นมี `inspectorUserId === sessionUserId()` | `/api/inspector/**` เฉพาะรอบที่ตนถือ — **ห้ามเห็นข้อมูลการเงินทุกชนิดไม่ว่าร้านไหน** |
| แอดมินระบบ (`User.isAdmin === true`) | — | `/api/admin/inspection/**` |
| สาธารณะ (ไม่ล็อกอิน) | — | ไม่มี endpoint ใดเลย — อ่านผลตรวจผ่าน RSC/service call ที่กรอง `visibility='PUBLIC'` เท่านั้น |

🛑 **บทบาทใหม่ "ผู้ตรวจ" ไม่เคยอยู่ในเมทริกซ์นี้มาก่อน** — เป็น actor แรกในระบบที่ **ไม่ใช่**
`isAdmin`/`ShopMember`/buyer แต่มีสิทธิ์เขียนข้อมูลที่กระทบโปรไฟล์สาธารณะได้ ต้อง scope ด้วย
`WHERE inspectorUserId = <session>` ในคิวรีแรกเสมอ ห้ามดึงมาแล้วกรองใน TypeScript ทีหลัง —
`isInspector === true` **ไม่ได้แปลว่าเห็นทุกรอบ**

🛑 **ไม่มีวิธี self-service ตั้ง `User.isInspector`** ในสัญญาที่ล็อกแล้ว — ตั้งผ่าน DB โดยตรง
เหมือน `User.isAdmin` (ดู §9.6)

### 9.9 ติดตามลูกค้า (feature 00066)

| ผู้เรียก | เข้าถึงได้ |
|---|---|
| เจ้าของร้าน ∪ `ShopMember` (ทุก role — `OWNER`/`ADMIN`) | ทำได้ทุกอย่างกับรายการของร้านตน: สร้าง/แก้/ลบ/ปิด/เปิดกลับ/เลื่อน/ดูกระดาน — **รวมของคนอื่นและรายการที่ไม่มีผู้รับผิดชอบ** (ไม่มีสิทธิ์รายรายการ ตามมติ) |
| ผู้ที่ไม่ใช่สมาชิกของร้านนั้น | **404** เสมอ (ไม่ใช่ 403 — ไม่ยืนยันว่ารายการ/ห้องมีอยู่) |
| ไม่ล็อกอิน/ไม่มี `sessionUserId` | 401 |

- ขอบเขตอยู่ที่ `WHERE shopId IN (ขอบเขตของผู้เรียก)` ทุกคำสั่ง (`updateMany`/`deleteMany`/`findFirst` ใส่ `shopId` ใน `WHERE` — ไม่ดึงมาแล้วเทียบทีหลัง) · สลับดูรวมหลายร้านได้ตามขอบเขตของกล่องแชท (`resolveChatScope`)
- **ผู้รับผิดชอบ (`assigneeUserId`)** ต้องเป็นสมาชิกร้านนั้น (เจ้าของ ∪ `ShopMember`) → ไม่ใช่ = `ASSIGNEE_NOT_MEMBER`(400) · ผู้รับผิดชอบที่ถูกถอดจากร้านทีหลังนับเป็น "ยังไม่มีคนรับ" (`isUnassigned`) และไม่ได้รับ push
- **ร้าน `PERSONAL` (ไม่มี `ShopMember`)** = เจ้าของเป็นผู้รับผิดชอบเสมอ (`assignees` ใน response เป็น `null` — ไม่มีตัวเลือกคน)
- ไม่ผูกธง `Shop.staffCanViewFinance` (ไม่ใช่ข้อมูลการเงิน) · เมนูเห็นทุก vertical

### 9.10 รายงานสรุปยอดเข้ากลุ่ม LINE (feature 00070)

> L1 = เป็น `Shop.userId` ของร้านใดร้านหนึ่ง (ไม่ลบ/ไม่ purge) · L2 = L1 + แพ็กเกจธุรกิจ ACTIVE (ทุก tier ทุก source นับเท่ากัน) · อ่านแพ็กเกจไม่ได้ = ถือว่าไม่ ACTIVE (fail-closed) · ADMIN/พนักงานของร้านคนอื่นไม่นับเป็นเจ้าของ

| Actor | GET list/group · DELETE · ack (L1) | bind-code ×2 · PATCH · PUT shops · test · **PUT/DELETE template [EXT]** (L2) | webhook | cron |
|---|---|---|---|---|
| ไม่ล็อกอิน | 401 `UNAUTHORIZED` | 401 | — | — |
| ล็อกอิน แต่ไม่มีร้านที่เป็น `Shop.userId` (เช่น ADMIN ล้วน) | 403 `NOT_OWNER` | 403 `NOT_OWNER` | — | — |
| เจ้าของ แพ็กเกจไม่ ACTIVE (ไม่มีแถว/`LOCKED_RENEWAL_FAILED`) | ได้ (อ่าน/ลบ/รับทราบ) | 403 `PACKAGE_REQUIRED` | — | — |
| เจ้าของ แพ็กเกจ ACTIVE | ได้ เฉพาะกลุ่มของตน (กลุ่มอื่น = 404) | ได้ | — | — |
| LINE (ลายเซ็นถูก) | — | — | ได้ | — |
| Vercel Cron (`CRON_SECRET`) | — | — | — | ได้ |
| สมาชิกกลุ่ม LINE (ไม่ล็อกอิน) | — | — | พิมพ์ `ผูก <โค้ด>` · `สรุปวันนี้` · `สรุปเมื่อวาน` · `สรุปเดือนนี้` ผ่าน webhook เท่านั้น | — |

- **จุดส่งจริงตรวจสิทธิ์ซ้ำเสมอ** (`isOwnerPaidForReports(group.ownerId)` ก่อนแตะ LINE: ส่งตามเวลา/ทดสอบ/ตอบคำสั่ง) — ห้ามอ่านจากแถวกลุ่ม · แพ็กเกจหยุด = ไม่ส่งรายงาน/ไม่ตอบตัวเลข (ตอบข้อความสั้นว่าหยุดชั่วคราว) · ส่ง "ข้อความสุดท้าย" 1 ครั้ง (ไม่มี ฿/ราคา/ลิงก์)
- ทุก query ของ owner API scope ด้วย `ownerId` ที่ `WHERE` แรก (ไม่ดึงแล้วเทียบทีหลัง) · เลือกร้านเข้ากลุ่มได้เฉพาะร้านที่ `userId=ownerId ∧ ไม่ลบ ∧ ไม่ purge ∧ ไม่ล็อกแพ็กเกจ` (ร้านที่อยู่ในกลุ่มเดิมแล้วถูกล็อกภายหลังคงไว้ได้ ไม่ลบเงียบ)
- ผูกกลุ่ม LINE ที่ ACTIVE กับเจ้าของอื่น = ตอบข้อความ "ไม่ถูกต้อง" เดียวกับโค้ดผิด (ไม่เปิดเผยเจ้าของ · ไม่เผาโค้ด)
- **[EXT] เทมเพลตข้อความ:** PUT/DELETE `…/template` เป็น **L2** — `requireAccess('PAID')` ที่ route + `isOwnerPaidForReports` ซ้ำที่ service · เจ้าของ = `Shop.userId` ของร้านใดร้านหนึ่ง · `lockOwnedGroup` query `{id, ownerId}` ตั้งแต่แรก (ไม่ใช่ของตน/`REMOVED` = 404 `GROUP_NOT_FOUND`) · แพ็กเกจหยุด = 403 `PACKAGE_REQUIRED` แต่ **GET (L1) ยังอ่าน `template` เดิมได้** และเทมเพลตถูกเก็บไว้ (กลับ ACTIVE ใช้ต่อ) · ปลายทางปุ่มในข้อความตายตัว (`sellerDashboardUrl()`) ไม่มีฟิลด์ URL ที่ผู้ใช้ตั้งได้ · ข้อความสุดท้ายตอนแพ็กเกจหยุด (`FINAL_NOTICE`) ไม่ผ่านเทมเพลต · เนื้อหาข้อความอิสระไม่ถูก log
- **[EXT-LINK] หน้า `seller.*/lr/{token}`:** public ไม่มี session — ไม่มีระดับสิทธิ์ (L1/L2) · ตัวเปิดสวิตช์ `button.target='DETAIL'` คือ PUT template (L2) + ด่านยืนยัน `confirmDetailLink` · การอ่านสำเนาใช้ `sha256(token)` เป็นคีย์เดียว (ไม่มีทางอ่านด้วย id) · ตรวจ `group.status` ณ เวลาอ่าน (REMOVED = 404 ทันที) · `now >= expiresAt` ตัดสินที่ server · ลิงก์ที่ส่งแล้วไม่ผูกกับแพ็กเกจ — แพ็กเกจหยุดหลังส่งไม่เพิกถอนลิงก์ (ใช้ได้จนหมดอายุ ≤48 ชม.)

### 9.11 บทบาทสมาชิกร้าน (feature 00071 — P1 การเงินเต็ม/ต้นทุน = เจ้าของเท่านั้น · P2 มอบบทบาทได้ · P3 บังคับรายบทบาททุก route/หน้า implement แล้ว)

> ตารางสิทธิ์ capability × 5 บทบาท (SSOT) อยู่ที่ **`docs/20 - Features/00071 - Shop Member Roles & Permissions/BRD.md` §8.3** — ไม่คัดลอกซ้ำที่นี่เพื่อกันตารางเพี้ยน · เมนูมือถือ §8.5 · ระดับเงิน §8.2

- สิทธิ์ = union ของบทบาท · ระดับเงิน = สูงสุด · ร้าน `PERSONAL` = เจ้าของเสมอ · อ่านบทบาทสดจาก `ShopMember` ทุกคำขอ · อ่านล้ม/ไม่ใช่สมาชิก = ปฏิเสธ (fail-closed)
- ผู้ดูแล (`MANAGER`) = สิทธิ์ ADMIN วันนี้ − การเงินเต็ม (F1-F3) − ต้นทุนสินค้า (P3)
- ปฏิเสธ → `403 { error: 'FORBIDDEN_ROLE' }` (API) / หน้าแจ้งไม่มีสิทธิ์ (RSC)
- กติกาเจ้าของ/เจ้าของหลัก/โควตา/โอน (00012 BR-MR-01..08) ไม่เปลี่ยน
- `Shop.staffCanViewFinance` deprecated และไม่ถูกอ่านแล้ว (P1) — ดู §6.71, §9.7
- `rolesFromMembership(role, roles)`: `OWNER`→`['OWNER']`, `ADMIN`→`roles ∩ STAFF_ROLES` (ว่าง/แปลก = `[]` fail-closed ไม่ fallback เป็น MANAGER) · `effectiveRoles(shop, role, roles)` เพิ่มกฎ PERSONAL = เจ้าของ และตัด BILLING เมื่อร้านไม่ใช่ `canUseAppointments`
- **P3 — ทุก route/หน้าฝั่งร้านต้องประกาศ capability** ใน `src/lib/route-capabilities.ts` และเรียกด่านกลาง `src/lib/shop-capability.ts` (`requireShopCapability` / `gatePage` / `canAccessShopWith` / `listAccessibleShopIds`) ด้วย literal cap ตรงทะเบียน — เทส `route-capability-inventory.test.ts` แดงถ้าลืม (default-deny) · ที่ไม่ใช่ cap ต้องจัดคลาส `MEMBER`/`SELF`/`BUYER`/`PUBLIC`/`PLATFORM_ADMIN`/`CRON`/`WEBHOOK` พร้อมเหตุผล
- ไม่มีสิทธิ์ = 403 `FORBIDDEN_ROLE` (no-store) · ไม่ใช่สมาชิกของร้านที่ระบุทรัพยากร = 404 · หน้า RSC = `NoPermissionCard`/`NoPermissionScreen` (หน้าเต็มจอมีทางกลับ)
- `session.activeShopRoles` = แสดงผลเท่านั้น ไม่ใช่ตัวตัดสินสิทธิ์
- ต้นทุน (`OrderItem.cost`/`Product.cost`) ถูก Prisma global `omit` ตัดโดยค่าตั้งต้น เจ้าของ opt-in เอง (§6.71)
- **X7 (feature 00077 โต๊ะแชท 3D) = เจ้าของเท่านั้น** (`CAPABILITY_ROLES.X7 = [OWNER]`; ผู้ดูแล/ตอบแชท/เปิดบิล/ช่าง ไม่มี) — เห็นภาพรวมการตอบของแอดมินทุกคน จึงไม่เปิดให้ ADMIN:

| Endpoint / หน้า | เจ้าของ (X7) | ADMIN (ทุกบทบาท) | ไม่ล็อกอิน |
|---|---|---|---|
| `GET /api/chat-desk/snapshot` | 200 | 403 `FORBIDDEN_ROLE` | 401 |
| `GET /api/chat-desk/rooms/[id]/preview` | 200 (เฉพาะห้องร้านที่ตนเป็นเจ้าของ) | 404 `NOT_FOUND` | 401 |
| `GET /api/chat/presence-keys` (H1) | 200 | 200 (ถือ H1 — ต้องลงชื่อ presence ได้) | 401 |
| หน้า `/chat-desk` | เปิดได้ | `NoPermissionCard` (หน้าเรียก `listAccessibleShopIds(userId,'X7')` เอง ไม่พึ่ง layout · ไม่มีข้อมูลร้านใน HTML) · เมนูไม่แสดง | ไม่มี session → หน้าไม่แสดงเนื้อหา (proxy/layout พาไป login) |

- หน้าแอดมินแพลตฟอร์ม: `requireAdmin()` ในหน้าเองทุกหน้า (layout ไม่นับ) — คนละระบบกับบทบาทสมาชิกร้าน
- ด่านกันลืม: `route-capability-inventory.test.ts` (ทะเบียน + ด่านรายเมธอด + คำนำหน้า admin/cron/webhook) · `finance-surface-guard.test.ts` (ผิวเงิน) · `cost-optin-guard.test.ts` · `tests/integration/role-contract.test.ts` (คีย์ต้องห้ามใน JSON จริงต่อบทบาท × route ตัวแทน บน Postgres localhost)

### 9.12 ส่งอัตโนมัติถึงลูกค้า (feature 00078 — ออกแบบแล้ว ยังไม่ implement)

> เอกสารต้นทาง: `docs/20 - Features/00078 - Chat Customer Signals & Auto Notify/SDS.md` §8.3 · TD-013 · `API.md` §6 · ต้องเพิ่ม BRD 00071 §8.3 (แถว X8) คู่กัน · **ไม่เพิ่ม capability "อ่านหน้า"** — ใช้ `H1` ที่มีอยู่

| การกระทำ | cap | บทบาทที่ผ่าน | ที่ตัดสิน |
|---|---|---|---|
| ดูหน้า `/settings/auto-notify` + `GET …/auto-notify` | `H1` | OWNER · MANAGER · CHAT (TECHNICIAN/BILLING ไม่มี H1 → `NoPermissionCard` / 403) | page `gatePage` + route |
| สวิตช์ · เพดาน · เทมเพลต (PATCH/PUT/DELETE) | **`X8` (ใหม่)** | `[OWNER, MANAGER]` เท่านั้น (CHAT อ่านได้ แก้ไม่ได้ — `canEdit=false`) | route + service |
| `GET …/strip-context` | `O1` (+ `H1` เมื่อมี `conversationId`; ห้อง/ออเดอร์ต้องเป็นของร้านใน WHERE) | ทุกบทบาทที่เห็นจุดใช้งาน (ช่างเห็นแถบเริ่ม/ปิดงานได้ — ไม่มีเงิน/ที่อยู่/เบอร์) | route |
| เริ่มงาน `POST /api/orders/[token]/start` | `O4` (+ `?shopId=`) | ตาม O4 ของ 00071 (ช่างเรียกได้) | route |
| กรอก/แก้ต้นทุนส่งเอง (`/ship`, `/shipping-cost`) | `S1` | ตาม S1 · ต้นทุนอยู่ใน `order-view-by-level` — ซ่อนจากระดับเงิน `NONE` · ไม่ส่งหน้า guest | route |
| ตัวส่งอัตโนมัติ (ไม่มี user) | — | `system.shopId` ต้อง = `conversation.shopId` (กันข้ามร้าน) | service |
| **00080 (ออกแบบแล้ว)** บันทึก/แก้เลขส่งเอง `POST|PATCH …/ship` · "จัดส่งแล้ว" `POST …/dispatch` · "ส่งสำเร็จ" `POST …/delivered` | `S1` | ตาม S1 · `canAccessShopWith(order.shopId, userId, 'S1')` ที่ route + ออเดอร์ต้องเป็นของร้านที่ service · `dispatch`/`delivered` ลง `route-capabilities.ts` `{ POST: 'S1' }` | route + service |
| **00080** ตั้งจังหวะแจ้งเลขพัสดุ `PATCH …/auto-notify/settings` (`trackingNoticeTiming`) | `X8` | `[OWNER, MANAGER]` เหมือนเพดาน (ตรวจแล้ว `route-capabilities.ts` `settings: { PATCH: 'X8' }`) — 403 ที่ server | route |

- ทะเบียน `route-capabilities.ts`: `auto-notify/route.ts` `{GET:'H1'}` · `settings` `{PATCH:'X8'}` · `switches/[kind]` `{PUT:'X8'}` · `templates/[kind]` `{PUT:'X8', DELETE:'X8'}` · `strip-context` `{GET:'O1'}` · `orders/[token]/start` `{POST:'O4'}` · `orders/[token]/shipping-cost` `{PATCH:'S1'}` · หน้า `settings/auto-notify/page.tsx` `{page:'H1'}` · ต้องมีเทสสิทธิ์ทุกคู่ (บทบาท × cap) เป็นไฟล์ใหม่
- หน้า/คอมโพเนนต์ที่ไม่ถือ X8 ต้องไม่แสดงปุ่มแก้ (ซ่อนหรือ disabled ตาม `canEdit`) — แต่ด่านจริงอยู่ที่ route/service ไม่ใช่ UI

### 9.13 จัดการ tag (feature 00083)

| การกระทำ | cap | บทบาทที่ผ่าน | ที่ตัดสิน |
|---|---|---|---|
| เปิดหน้า `/settings/tags` · GET/POST/PATCH/DELETE `…/shops/current/tags/**` | **`H3`** (ไม่สร้าง capability ใหม่ — มติ P-6) | OWNER · MANAGER (CHAT/TECHNICIAN/BILLING → `NoPermissionCard` / 403 `FORBIDDEN_ROLE`) | page `gatePage` + route `requireShopCapability` |
| เขียนเมื่อร้านถูกล็อกแพ็กเกจ | — | ทุกบทบาท → 403 `SHOP_LOCKED` | route |
| ติด/ถอด tag ต่อห้องด้วยมือ · `GET /api/chat/tags` | (เดิม) `X2` | OWNER · MANAGER · CHAT | route เดิม |
| ติด/ถอดอัตโนมัติ | — (ระบบ) | `shopId` มาจากแถวข้อความ→ห้าม / `order.shopId`; query ผูก shopId ทุกตัว | service |

ทะเบียน `route-capabilities.ts`: `settings/tags/page.tsx {page:'H3'}` · `shops/current/tags/route.ts {GET:'H3',POST:'H3'}` · `shops/current/tags/[tagId]/route.ts {PATCH:'H3',DELETE:'H3'}`

### 9.14 Flash Express ตรง (feature 00084)

> ทุก route ฝั่งร้านผ่าน `requireGeneralShop` (สมาชิกร้านนั้นจริง · `Shop.vertical='ONLINE_SALES'` · capability) — การซ่อนเมนูไม่ใช่ด่านสิทธิ์ (BR-FLASH-02) · คอลัมน์ OWNER = บทบาทที่มีผล `OWNER` (`requireFlashOwner` / `isFlashOwner` ที่ `src/lib/flash/owner-guard.ts`; ร้าน PERSONAL = เจ้าของเสมอ)

| การกระทำ | Guest / ผู้ซื้อ | CHAT (S1) | MANAGER (S1+S2) | OWNER | แอดมิน Deep |
|---|---|---|---|---|---|
| ดูสถานะการเชื่อมต่อ / ตั้งค่า (mchId ปิดบังบางส่วน) | — | ได้ (masked) | ได้ (masked) | ได้ (เห็น mchId เต็ม) | **ไม่เห็น key / ไม่มีเส้นทางอ่าน** |
| เชื่อม / เปลี่ยน key / ถอน / บันทึกตั้งค่า / ตั้ง-ทับ webhook | — | 403 | **403 `FORBIDDEN_ROLE`** (DD-1) | ได้ | — |
| ทดสอบการเชื่อมต่อ (verify) | — | 403 | ได้ | ได้ | — |
| สร้าง / ลองใหม่ / ยกเลิก / resolve / ผูก pno / เลิกผูก | — | ได้ | ได้ | ได้ | — |
| พิมพ์ใบปะหน้า / ดูไทม์ไลน์ / เรียกรถ / ยกเลิกรถ | — | ได้ | ได้ | ได้ | — |
| ดูเลขพัสดุ + ชื่อขนส่ง (`/o/{token}`) | ได้ (ออเดอร์ตัวเอง) | — | — | — | — |
| ดูหลักฐานการส่ง (POD) | **ไม่เห็น** | ได้ (S1) | ได้ | ได้ | — |
| ร้านไม่ใช่ `ONLINE_SALES` | — | 403 `NOT_ELIGIBLE` ทุก route | เหมือนกัน | เหมือนกัน | — |

- **Webhook:** ไม่มี session — `sha256(secret)`→บัญชี FLASH ที่ไม่ DISCONNECTED (ไม่พบ = 404) · `mchId` ใน body = `merchantId` ของบัญชี · `verifyWebhookSign` (sign **ไม่ครอบ `data`** → ข้อมูลที่กระทบเงิน/ปิดงานต้องยืนยันซ้ำด้วย `routes` ที่ route/service เอง, BR-FLASH-73) · ไม่ผ่าน = 401 ไม่เขียน
- **Cron:** `Bearer CRON_SECRET` เต็มสตริง · env ว่าง = ปฏิเสธ
- **Rate limit:** `POST connection` + `POST connection/verify` — key ผิด (1001/1002) ครบ 5 ครั้ง/15 นาที ต่อ (user, ร้าน) → 429 `RATE_LIMITED` ไม่ยิง Flash (`src/lib/flash/verify-rl.ts` นับใน process เดียว)
- `mchId` เดียวกันผูกสถานะใช้งานได้ร้านเดียว (DB) · ข้อความปฏิเสธไม่เผยว่าเป็นร้านไหน
- แถว FLASH ของร้านอื่นเข้าถึงไม่ได้ทุกกรณี: ทุก query ใส่ `shopId` ใน `WHERE` แรก (ไม่ดึงแล้วเทียบทีหลัง) · pno ของ `routes`/`deliveredInfo` ที่ไม่ใช่ของ mchId นั้น Flash ตอบ 1019

### 9.15 ปิด/เลิกปิดพัสดุที่มีปัญหา (feature 00085)

| การกระทำ | Guest / ผู้ซื้อ | สมาชิกร้านที่ไม่มี S1 | S1 (CHAT / MANAGER / OWNER ตาม `can(roles,'S1')`) | ร้านไม่ใช่ `ONLINE_SALES` (รวมร้านบริการ) |
|---|---|---|---|---|
| `GET` preview / `POST` ปิด / `DELETE` เลิกปิด `/api/seller/shipments/[id]/problem-close` | — (ไม่มีเส้นทาง) | 403 `FORBIDDEN` | ได้ | 403 `NOT_ELIGIBLE` (จาก `requireGeneralShop`) |

- ทะเบียน `route-capabilities.ts`: `'src/app/api/seller/shipments/[id]/problem-close/route.ts': { GET:'S1', POST:'S1', DELETE:'S1', status:'DECLARED' }` — ประกาศ literal ต่อเมธอดในตัว handler (เทส `route-capability-inventory` ตรวจ)
- **ตามแถว ไม่ใช่ตามร้าน active ของ session (`permission-gate-follows-the-row`):** guard ได้ `shopId` จาก query แล้ว service โหลด `OrderShipment` เทียบ `shipment.shopId === guard.shopId` ไม่ตรง = **404 `NOT_FOUND`** (ไม่บอกว่ามีอยู่)
- ผู้ซื้อ/guest ไม่เห็น `problemCloseNote` · `problemClosedByUserId` · `problemCloseRefunded` · `problemCloseExcludesRevenue` (comment ใน schema บังคับ — ห้ามออกหน้า `/o/{token}`)
- ร้านบริการ (`usesServiceFinanceRules`) ถูกกั้นสองชั้น: guard (403) และ `canCloseParcelProblem` (409 `SERVICE_SHOP_UNSUPPORTED`)

### 9.16 งานพนักงานร้านบริการ (feature 00086 — implement ครบบน branch ยังไม่ merge)

> ตารางเต็ม + เหตุผล: `docs/20 - Features/00086 - Service Staff Workflow/SRS.md` §9.1 · บทบาทหลัก 4 ตัวของ 00071 ไม่เปลี่ยน — เพิ่มค่าติ๊กรายคน 2 ตัว (ไม่ใช่ capability · ไม่ไหลเข้า `can()`/`moneyLevel()`) · ร้านอื่นทุกแถวเท่าเดิม

| การกระทำ (ร้านบริการ) | เจ้าของ | ผู้ดูแล | ตอบแชท | เปิดบิล | ฝ่ายช่าง (ล้วน) |
|---|---|---|---|---|---|
| ปิดงาน (`close`, `appointment/outcome`, ปุ่มหน้างาน/ตารางงาน/แชท) | ✅ | ✅ | ติ๊ก `canCloseJob` | ❌ | ติ๊ก ∧ ผู้รับผิดชอบ ∧ ทำเสร็จแล้ว |
| บันทึก "ไม่มาตามนัด" กับงานที่เริ่มแล้ว | ❌ | ❌ | ❌ | ❌ | ❌ |
| เริ่มงาน / ทำเสร็จ | ✅ | ✅ | ✅ | ❌ | เฉพาะงานที่ตนรับผิดชอบ |
| มอบ/เปลี่ยนผู้รับผิดชอบ (O2s) | ✅ | ✅ | ✅ | ✅ | ❌ |
| รับงาน (`assign/claim`) | ต้องถือ TECHNICIAN | ต้องถือ TECHNICIAN | ต้องถือ TECHNICIAN | ❌ | ✅ |
| ตั้งค่ารูปก่อน-หลังระดับร้าน (Q2) | ✅ | ✅ | ❌ | ❌ | ❌ |
| ตั้งค่าติ๊กรายคน (T2) | ✅ | ❌ | ❌ | ❌ | ❌ |
| ค่าใช้จ่าย: สร้าง + แก้/ลบของตัวเอง | ✅ (ทุกรายการ ผ่าน F2) | ติ๊ก `canRecordExpense` | ติ๊ก | ติ๊ก | ติ๊ก |
| ค่าใช้จ่าย: เห็นของคนอื่น / ยอดรวม / กำไร | ✅ | ❌ | ❌ | ❌ | ❌ |
| แจ้งเตือนงาน `service_job_*` (รับ/อ่าน · ใหม่เฉพาะทำเสร็จ/ปิดงาน — มติ 2026-10-30) | ✅ | ✅ | ❌ | ❌ | ❌ |
| เห็นการ์ดแพ็กเกจร้านค้า (แถบข้าง + ชิปมือถือ · `showsShopPackage`) | ✅ | ✅ | ✅ | ✅ | ❌ (มติ 2026-10-30) |
| ทางลัดหน้าแรก "ร้านค้า" (`seller:shop`) | ✅ | ตามสิทธิ์ | ตามสิทธิ์ | ตามสิทธิ์ | ❌ ตัดออก (`technicianUnusableShortcutSlugs` · มติ 2026-10-30) |
| แจ้งเตือน `staff_expense` (รับ/อ่าน) | ✅ | ❌ | ❌ | ❌ | ❌ |

- (มติ 2026-10-30) หน้าแรกช่างล้วนร้านบริการ (`isServiceTechnicianOnly`): คงตัวนับ + ทางลัด · ตัวนับชื่อ "งานทั้งร้าน" · กิจกรรมที่ลิงก์ไปหน้าที่บทบาทเปิดไม่ได้เป็นข้อความ (`activityLinksByPage`) · ไม่มี CTA "สร้างงานบริการ" · ช่างผู้รับผิดชอบที่ปิดไม่ได้เห็น "ส่งงานแล้ว · รอเจ้าของร้านหรือผู้มีสิทธิ์ปิดงาน" · เลือกบทบาท: เพิ่ม "ฝ่ายช่าง" = ติ๊ก "ปิดงานได้" ให้ (ติ๊กออกได้)
- ด่านปิดงานเป็นชั้นที่สองหลัง `requireShopCapability('O4')` (ทะเบียน `route-capabilities.ts` ยังเป็น O4) · ไม่ผ่าน = 403 `FORBIDDEN_ROLE` · ลูกค้ายืนยันรับบริการ (00082) ปิดให้เสมอ ไม่ผ่านด่านนี้ ไม่ส่งแจ้งเตือนใหม่ · เปิดงานอีกครั้ง/ยกเลิก/คืนเงินไม่เปลี่ยน
- ทะเบียนใหม่: `finish` POST O4 · `assign` POST/DELETE O2s · `assign/claim` POST O4 · `service-staff` GET O2s · `service-job-photo-settings` PATCH Q2 · `appointments/carry-over` GET Q1 · หน้า `/my-jobs` page Q1 · `/expenses/mine` (หน้า + 2 route) คลาส MEMBER
- ค่าใช้จ่ายพนักงาน: endpoint แยก `/api/expenses/mine/**` (คลาส MEMBER + ด่าน flag) · where `createdByUserId` = session ตั้งแต่ query แรก · ของคนอื่น = 404 · endpoint เจ้าของคง F1/F2
- ค่าติ๊กอ่านสดทุกคำขอ (มีผลทันที ไม่ต้องเข้าระบบใหม่) · ช่างยังไม่เห็นเงิน — allow-list `order-view-by-level.ts` เพิ่มเฉพาะเวลา/ผู้รับผิดชอบ/บันทึกงาน
- คนที่ไม่ใช่ช่างแล้ว (ลบสมาชิก · ถอดบทบาท · เลื่อน/รับโอนเป็นเจ้าของ · ปิดบัญชี) — งานเปิดที่มอบให้เขากลับเป็น "ยังไม่มีคนรับ" ใน tx เดียวกัน
- แจ้งเตือนของร้าน: ผู้อ่านต้องตรงกับผู้รับตอนเขียน (ถูกลดสิทธิ์ = ไม่เห็นแถวเดิม)
- ผู้ซื้อเห็นรูป/บันทึกเฉพาะร้านที่เปิด `serviceJobPhotosBuyerVisible` · **ไม่มีชื่อพนักงาน**

### 9.17 ส่งยอดขายให้ Meta (feature 00089 — capability `X9`)

> ต้นทาง: `docs/20 - Features/00089 - Meta Conversion API/{SRS,API}.md` · `X9: [O]` ใน `src/lib/shop-permissions.ts` (ส่งยอดขายออกนอกระบบ = ข้อมูลการเงิน จึงเจ้าของเท่านั้น · PRD Q1) · ไม่เป็น `PRIMARY_OWNER_ONLY` (เจ้าของร่วมผ่าน)

| การกระทำ | เจ้าของ (X9) | ผู้ดูแล / ตอบแชท / เปิดบิล / ฝ่ายช่าง | ไม่ล็อกอิน |
|---|---|---|---|
| หน้า `/settings/capis` (+ `[channelId]` · `/log`) | เปิดได้ (เมื่อฟีเจอร์เปิดให้ร้านนี้) | `NoPermissionCard` (ฟีเจอร์ปิด = `notFound()` ก่อนทุกบทบาท) | ไม่แสดงเนื้อหา |
| ทุกเมธอดใต้ `/api/shops/meta-capi/**` | ได้ | 403 `FORBIDDEN_ROLE` | 401 |
| `GET /api/chat/conversations/[id]/capi-events` (00097 — ตามร้านของห้อง) | ได้ | 403 `FORBIDDEN_ROLE` (คนนอกร้าน 404) | 401 |
| บรรทัดเหตุการณ์ในห้องแชท · แถบเพจหยุดส่ง · การ์ด "Event ที่ส่งให้ Meta" ในหน้าคำสั่งซื้อ (00097) | เห็นเมื่อฟีเจอร์เปิด | ไม่เห็น — server ไม่ส่งข้อมูลลงมา | — |
| เมนู / ทางลัด / chip บนแถว Messenger | เห็นเมื่อฟีเจอร์เปิด | ไม่เห็น (ด่านเมนูตาม X9 ผ่านทะเบียน route + `applyMetaCapiMenu`) | — |
| `GET /api/cron/meta-capi` | — (เครื่อง cron เท่านั้น) | — | `Bearer CRON_SECRET` มิฉะนั้น 401 |
| เหตุการณ์ที่เกิดจากการกระทำปกติของพนักงาน (สร้างออเดอร์ · ติดแท็ก) | จุดเหตุการณ์ได้ทุกบทบาทที่ทำการนั้นได้ — ไม่ต้องมี X9 | | |

- ทะเบียน `route-capabilities.ts` (`status:'DECLARED'` ทุกไฟล์): 3 หน้า `settings/capis/{page,[channelId]/page,[channelId]/log/page}.tsx {page:'X9'}` · `shops/meta-capi/route.ts {GET}` · `[channelId]/route.ts {GET,PUT}` · `[channelId]/datasets/route.ts {POST}` · `…/datasets/[datasetRowId]/route.ts {PATCH,DELETE}` · `…/test/route.ts {POST}` · `…/resume/route.ts {POST}` · `[channelId]/log/route.ts {GET}` ทั้งหมด `X9` (cron จัดคลาส CRON ตามปกติ)
- **ตามแถว ไม่ใช่ตามจอ:** ทุกฟังก์ชัน service รับ `shopId` จาก session แล้ว query ด้วย `shopId` ใน `where` แรก — เพจ/dataset ของร้านอื่น = `NOT_FOUND` (ไม่บอกว่ามีอยู่) · เพจต้องเป็น Messenger และ `ACTIVE`
- ⚠ **ผู้รับ push "หยุดส่ง" ไม่ตรง X9:** `pushMetaCapiStopped` ส่งให้ผู้ถือ **`H3` (เจ้าของ + ผู้ดูแล)** แต่หน้าปลายทางเป็น X9 → ผู้ดูแลที่แตะจะเจอ `NoPermissionCard` (ดู feature SRS §8.2 ข้อ 7)
- token ไม่ออกจาก service (`hasToken` เท่านั้น) · หน้า log ไม่เห็น `psid`/`lastRequest`/`lastResponse`

---

### 9.18 Custom Audience ลูกค้าที่ซื้อแล้ว (feature 00092 — capability `X9`)

> ใช้ `X9` เดียวกับ 00089 (เจ้าของเท่านั้น — ข้อมูลลูกค้าออกนอกระบบ) · ทะเบียน `route-capabilities.ts` (`DECLARED`): `shops/meta-audience/route.ts {GET,PUT,DELETE}` · `shops/meta-audience/connect/route.ts {POST}` · `shops/meta-audience/accounts/route.ts {GET}` · `meta-audience/connect/route.ts {GET}` · `meta-audience/callback/route.ts {GET}` ทั้งหมด `X9` · cron = CRON · ต้นทาง `docs/20 - Features/00092 - Purchaser Custom Audience Sync/SRS.md`

### 9.19 บอทติดตามยอดขาย (feature 00095 — capability `H2` เขียน/ตั้งค่า · `H1` อ่านแผงในห้อง)

> `H1` และ `H2` = `[O, M, C]` ใน `src/lib/shop-permissions.ts` (เจ้าของ · ผู้ดูแล · ตอบแชท) · **ทุกคนที่ตอบแชทได้แก้บอทได้** (มติผู้ใช้ — ไม่มีหน้าแบบอ่านอย่างเดียว · ไม่มีสิทธิ์ใหม่ ไม่ใช้ `X*`) · ต้นทาง `docs/20 - Features/00095 - Sales Follow Bot/BRD.md` §0

| การกระทำ | OWNER | MANAGER | CHAT | BILLING | TECHNICIAN | ไม่ล็อกอิน |
|---|---|---|---|---|---|---|
| เปิดหน้า `/settings/sales-follow-bot` (+ `/new` · `/[id]`) · ดู/สร้าง/แก้/ลบ/เปลี่ยนสถานะบอท · ตัวเลือกฟอร์ม · ค้นห้องทดสอบ · ดูประวัติการส่ง (`H2`) | ✓ | ✓ | ✓ | `NoPermissionCard` / 403 `FORBIDDEN_ROLE` | `NoPermissionCard` / 403 | 401 |
| หยุดบอทในห้อง `POST …/follow-bot/stop` (`H2`) | ✓ | ✓ | ✓ | 403 | 403 | 401 |
| อ่านแผงบอทในห้อง `GET …/follow-bot` (`H1`) | ✓ | ✓ | ✓ | 403 | 403 | 401 |
| `GET /api/cron/sales-follow-bot` | — | — | — | — | — | `Bearer CRON_SECRET` มิฉะนั้น 401 |

- ทะเบียน `src/lib/route-capabilities.ts` (`status:'DECLARED'` ทุกไฟล์): 3 หน้า `settings/sales-follow-bot/{page,new/page,[id]/page}.tsx {page:'H2'}` · `shops/current/sales-follow-bot/bots/route.ts {GET,POST:'H2'}` · `bots/[id]/route.ts {GET,PATCH,DELETE:'H2'}` · `bots/[id]/status/route.ts {PUT:'H2'}` · `options/route.ts {GET:'H2'}` · `test-rooms/route.ts {GET:'H2'}` · `sends/route.ts {GET:'H2'}` · `chat/conversations/[id]/follow-bot/route.ts {GET:'H1'}` · `follow-bot/stop/route.ts {POST:'H2'}` (cron จัดคลาส CRON ตามปกติ — ไม่ปรากฏในทะเบียนนี้)
- **เงื่อนไขเพิ่มจากบทบาท:** ร้านต้องอยู่ใน `SALES_FOLLOW_BOT_SHOP_IDS` (§5.7) **และ** `Shop.vertical='ONLINE_SALES'` — ไม่ผ่าน = 403 `FEATURE_NOT_ENABLED` / 409 `NOT_AVAILABLE_FOR_SHOP` (หน้า = "เร็ว ๆ นี้") · ด่านสิทธิ์อยู่ **ก่อน** ด่านร้านนำร่อง ⇒ บทบาทไม่ถึงเห็น `NoPermissionCard` ไม่ใช่ "เร็ว ๆ นี้" · ซ่อนเมนูไม่ใช่ด่าน (ด่านจริงอยู่ที่หน้า/route/service)
- **ตามแถว ไม่ใช่ตามจอ:** route ฝั่งห้องแชทใช้ร้านเจ้าของห้อง (`resolveConversationShopId`) ไม่ใช่ร้านที่ active · ไม่มีห้อง/ไม่ใช่สมาชิกร้านนั้น = 404 `NOT_FOUND` · ทุก service รับ `shopId` จาก session แล้วกรองใน `where` แรก (ไม่มี RLS) — บอท/ช่องทาง/ห้อง/แท็ก/ข้อความที่ใช้บ่อย/รูปของร้านอื่น = ไม่พบ (`CHANNEL_NOT_FOUND` · `NOT_FOUND` · `PART_IMAGE_NOT_FOUND` — ตอบเหมือนกันทุกกรณีไม่บอกว่ามีในร้านอื่น)
- `…/follow-bot/stop` ไม่ผ่านด่านร้านนำร่องโดยตั้งใจ — ร้านที่ถูกถอดยังหยุดบอทที่ค้างได้ (ยังต้องมี `H2`)
- ผู้ซื้อ: ไม่มีสิทธิ์ใด ๆ · ฟิลด์ `followStep/followStepCount/followIsFirst` ไม่ถูกส่งให้ผู้ซื้อ

## §10 Validation Rules

> ดู `src/lib/validations.ts` เป็น SSOT — section นี้ summary สำหรับ dev

### 10.1 Auth / OTP

| Field | กฎ |
|-------|-----|
| `contact` (OTP) | string 1-20 chars |
| `type` (OTP) | picklist: `phone` / `email` / `PHONE` / `EMAIL` |
| `otp` | string length = 6 |
| `phone` (unlock) | regex `MOBILE_PHONE_RE` = `^0[689][0-9]{8}$` (มือถือไทย 10 หลัก ขึ้นต้น 06/08/09) |

### 10.2 Shop

| Field | กฎ |
|-------|-----|
| `shopName` | string 1-100 chars |
| `description` | string ≤500 chars (optional) |
| `category` | string ≤50 chars (optional) |
| `address` | string ≤200 chars (optional) |
| `businessType` | picklist: `INDIVIDUAL` / `COMPANY` |
| `logo` | string ≤200 chars — fileId (optional) |

### 10.2b Shop Page Builder (feature 00035)

| Schema | Field | กฎ |
|--------|-------|-----|
| `BuilderLibraryQuerySchema` | `q` | string ≤200 chars (optional) |
| | `cursor` | string ตัวเลขล้วน — regex `^\d+$` (optional; offset-based, `Number(cursor)` ที่ service) |
| | `take` | int 1-50 (optional, default 20 ที่ service) |
| `MirrorFacebookPostSchema` | `facebookPostId` | UUID |
| `SaveShopPageLayoutSchema` | `tabOrder` | string[] ≤7 items — ค่าที่ไม่ใช่ 1 ใน 7 tab key (§8.2b) **ถูกกรองทิ้งเงียบ ๆ** ด้วย `v.transform` ไม่ reject ทั้ง request |
| | `blocks` | array ≤200 items — discriminated union ตาม `type` (`v.variant`) |
| | `blocks[].badgeIds` (เมื่อ `type=BADGE_HIGHLIGHT`) | UUID[] ≤4 |
| | `blocks[].facebookPostId` (เมื่อ `type=FACEBOOK_POST`) | UUID |
| `SetShopPagePublishedSchema` | `isPublished` | boolean |

**หมายเหตุ:** เพดาน "เหรียญเกิน 4/มีบล็อกเหรียญเกิน 1 ใบ" ถูก reject ที่ Valibot (`maxLength(4)`) เป็นด่านแรก, ที่ service (`TOO_MANY_BADGE_BLOCKS`) เป็นด่านสอง, และ DB CHECK (`ShopPageBlock_type_fields_check`) เป็นด่านสาม — ความเป็นเจ้าของจริงของ `badgeIds`/`facebookPostId` (`BADGE_NOT_OWNED`/`POST_NOT_OWNED`) ตรวจที่ service เท่านั้น (Valibot ตรวจ shape ไม่ได้ตรวจความเป็นเจ้าของ)

### 10.2c Comment Auto-Reply (feature 00038)

| Schema | Field | กฎ |
|--------|-------|-----|
| `PatchCommentReplyConfigSchema` | `shopChannelId` | UUID |
| | `commentPublicReplyEnabled` / `commentPrivateReplyEnabled` | boolean (optional) |
| | `commentPublicReplyText` / `commentPrivateReplyText` | string ≤1000 chars, nullable (optional) — **เปิดสวิตช์ที่เกี่ยวข้องแล้วข้อความว่าง/`null` = reject ที่ service เป็นด่านสอง** (Valibot ตรวจ shape เดี่ยว ๆ เท่านั้น ตรวจ "สวิตช์คู่กับข้อความ" ไม่ได้เพราะเป็น partial update) |
| `SendPrivateReplySchema` | `message` | string 1-1000 chars |
| `CommentReplyLogQuerySchema` | `shopChannelId` | UUID (optional) |
| | `cursor` | string ตัวเลขล้วน — regex `^\d+$` (optional) |
| | `take` | int 1-50 (optional, default 20) |

### 10.3 Product

| Field | กฎ |
|-------|-----|
| `name` | string 1-200 chars |
| `description` | string ≤5000 chars (optional) |
| `shortDescription` | string ≤200 chars (optional) |
| `price` | number **≥0** (บังคับกรอก — `0` คือราคาศูนย์จริง ไม่ใช่ "ยังไม่ตั้ง" ดู §data model) |
| `type` | picklist: `PHYSICAL` / `DIGITAL` / `SERVICE` / `SUBSCRIPTION` |
| `images` | string[] ≤10 items (each 1-200 chars) |
| `tags` | string[] ≤10 items (each 1-50 chars) |
| `attributes` | record — key 1-50, value 0-200 chars |
| `fulfillmentMode` | picklist: `SHIPPED` / `NO_SHIPPING` (optional) |
| `billingMode` | picklist: `ONE_TIME` / `RECURRING` (optional) |
| `billingPeriod` | picklist: `MONTHLY` / `YEARLY` / `CUSTOM` — nullable (optional) |
| `billingPeriodDays` | int 1-365 — nullable (optional) |
| `cost` | number ≥0 — **optional/nullable** (ราคาทุน feature 00016) · `undefined` = ไม่แตะค่าเดิม · `null` = ล้างค่า · `≥0` = ตั้งค่า · ไม่มี gate ของแพ็กเกจแล้ว (D-EXT-1 2026-08-07) |

### 10.3a Customer File Library (feature 00048)

| Schema | ใช้ที่ | กติกา |
|--------|--------|-------|
| `LibrarySaveSchema` | `POST .../library` | `{ messageId: uuid }` เท่านั้น — ไม่รับ metadata ใด ๆ จาก client |
| `LibraryPatchSchema` | `PATCH .../library` | `fileId` บังคับ + ต้องมี `fileName` หรือ `note` อย่างน้อยหนึ่ง (`v.check`) · `fileName` ≤120 · `note` ≤500 · `null` = ตั้งใจล้างค่า ต่างจากไม่ส่ง field มาเลย = ไม่แตะ · ค่าที่ trim แล้วว่าง → เก็บเป็น `null` ผ่าน `normalizeLibraryText()` |

### 10.3b CSV Import — สต็อก + ต้นทุน (`CsvImportRowSchema`, Inventory Add-on PRO)

| Field | กฎ |
|-------|-----|
| `productId` | UUID — ต้องเป็นสินค้าของร้านตัวเอง และ `type='PHYSICAL'` (ไม่งั้นแถวนั้น `PRODUCT_NOT_PHYSICAL`) |
| `stockQty` | int ≥0 — **required ทุกแถว** |
| `cost` | number ≥0 — **optional** · ไม่ส่ง key = ไม่แตะ `Product.cost` เดิม · `0` = ตั้งศูนย์จริง · ติดลบ = แถวนั้น ERROR |
| ทั้งไฟล์ | ≤500 แถวต่อครั้ง · per-row isolation (แถวหนึ่งพังไม่ rollback แถวอื่น) · HTTP 200 เสมอเมื่อผ่าน validation ระดับ body |

🛑 client **ห้ามแปลง cell ว่างเป็น `0`** — `0` แปลว่า "ต้นทุนศูนย์บาทจริง" ถ้าแปลงผิด การ export→import โดยไม่แก้อะไรจะล้างต้นทุนทั้งไฟล์

### 10.4 Order

| Field | กฎ |
|-------|-----|
| `items` | array ≥1 item |
| `items[].productId` | UUID (optional) |
| `items[].name` | string ≥1 char |
| `items[].qty` | int ≥1 |
| `items[].price` | number **≥0** (฿0 = จองไว้ก่อน ยังไม่เก็บเงิน — เปลี่ยนจาก ≥0.01 เมื่อ 2026-08-10) |
| `type` | picklist: `PHYSICAL` / `DIGITAL` / `SERVICE` / `SUBSCRIPTION` |
| `buyerContact` | string **บังคับ** — regex `MOBILE_PHONE_RE` = `^0[689][0-9]{8}$` (มือถือไทย 10 หลัก ขึ้นต้น 06/08/09). บังคับมาตั้งแต่ FR ของ 00015 (TFR-009) · เข้มขึ้นจาก `^0[0-9]{9}$` เมื่อ 2026-08-21 |
| `buyerName` | string (optional) |
| `paymentMethod` | string (optional) |
| `salesChannel` | string (optional) |
| `internalNote` | string (optional) |
| `discount` | number ≥0 (optional) |
| `vatRate` | number ≥0 ≤1 — decimal fraction (0.07 = 7%) (optional) |
| `vatAmount` | number ≥0 (optional) |
| `shippingAddress` | object `{line1?, subdistrict?, district?, province?, postcode?, note?}` (optional) — **required ที่ service layer เมื่อ fulfillmentMode=SHIPPED** (line1+province+postcode ต้องมี) → 400 `ShippingAddressRequiredError` |
| `createdAt` | ISO-8601 **พร้อม offset** (regex บังคับ `Z` หรือ `±HH:MM` ท้ายค่า — เวลาไม่มี offset ตีความเพี้ยนข้ามเขตเวลา) (optional). ต้องอยู่ในช่วง 90 วันย้อนหลัง–7 วันล่วงหน้าจากเวลาปัจจุบัน มิฉะนั้น → 400 `OrderDateOutOfWindowError` (`ORDER_DATE_OUT_OF_WINDOW_MESSAGE`). ตรวจซ้ำที่ service (`createOrder`/`updateOrder`) เป็นด่านที่สอง เผื่อ caller ฝั่ง server ที่เรียกตรง ไม่ผ่าน schema — **feature 00033** |

### 10.4b การ์ดสรุปนัดหมาย (ส่วนขยาย 00024, 2026-08-11)

`POST /api/chat/conversations/[id]/messages` เมื่อ `type="APPOINTMENT"`

| Field | กฎ |
|-------|-----|
| `orderRefToken` | string ≥1 — ต้องเป็นออเดอร์ของ **ร้านเดียวกับเธรด** (`shopId` อยู่ใน `WHERE`) และต้องมี `serviceStart` มิฉะนั้น 400 |
| `hiddenKeys` | array ของ picklist `service` / `customer` / `phone` / `amount` / `deposit` (optional) — 🛑 **allow-list ไม่ใช่ deny-list และ `when` ไม่อยู่ในรายการโดยตั้งใจ** ส่งมาแล้ว → 400 (ด่านที่สองของ AC-APS-08; UI กันได้แค่คนที่เดินผ่านประตู) |
| `closing` | string ≤120 (`APPOINTMENT_CLOSING_MAX`) (optional) — trim แล้วว่าง = ไม่มีบรรทัดปิดท้าย |

เพิ่มเติมที่ service/route ตรวจ: ร้านต้องผ่าน `canUseAppointments` (อ่าน `vertical` ปัจจุบันเสมอ ไม่ใช่ธงที่เก็บบนแถว) · `isTerminalAppointmentStatus(order.appointmentStatus)` → 400 (ส่งใบยืนยันของนัดที่จบไปแล้วคือการส่งข้อมูลผิดออกไปหาลูกค้า)

### 10.5 Review

| Field | กฎ |
|-------|-----|
| `rating` | int 1-5 |
| `comment` | string ≤500 chars (optional) |

### 10.6 Shipment

| Field | กฎ |
|-------|-----|
| `provider` | string ≥1 char |
| `trackingNo` | string ≥1 char |

### 10.7 Badge (Admin)

| Field | กฎ |
|-------|-----|
| `name` | string 1-80 chars |
| `nameEN` | string 1-80 chars |
| `icon` | string ≥1 — nullable (optional) |
| `type` | picklist: `ACHIEVEMENT` / `VERIFICATION` |
| `audience` | picklist: `SELLER` / `BUYER` / `ANY` (optional, default `SELLER`) |
| `criteria` | discriminated union ตาม `criteria.type` (ดู §8.4) |
| Badge image upload | MIME: `image/png` / `image/webp` / `image/jpeg` เท่านั้น (ห้าม SVG); size ≤256 KB |

### 10.8 Wallet / TopUp

| Field | กฎ |
|-------|-----|
| TopUp `amount` | int 100-100,000 |
| TopUp `slipFileId` | string 1-200 chars |
| Reject `reason` | string 1-500 chars |
| `accessUrl` | string http/https เท่านั้น (กัน stored-XSS `javascript:/data:`) |

### 10.9 File Upload (ทั่วไป)

| กฎ | ค่า |
|----|-----|
| Max size | 5 MB |
| MIME ที่รองรับ (ทั่วไป/slip/KYC) | image/jpeg, image/png, image/webp, application/pdf (PDF สำหรับ L3 business reg + slip) — `lib/storage/types.ts:5` (ALLOWED_TYPES) |
| MIME — Badge image (stricter) | image/png, image/webp, image/jpeg เท่านั้น (ห้าม PDF/SVG) — `validations.ts:261` |

### 10.10 Auth / Seller (2026-06-16)

| Field | กฎ | Schema |
|-------|-----|--------|
| `password` | ≥8 chars, ต้องมี letter+number+special, max 1000 | `PasswordSchema` (`src/lib/validations.ts`) |
| `slug` (shop) | 3-30 chars a-z0-9- ไม่ขึ้น/ลงด้วย hyphen; `src/lib/shop-slug.ts:isValidSlugFormat` | `ShopSlugSchema` |
| `category` (shop) | picklist จาก `SHOP_CATEGORY_KEYS` (10 key) | `ShopCategorySchema` |
| phone (set-phone) | regex `MOBILE_PHONE_RE` = `^0[689][0-9]{8}$` + OTP ยืนยันก่อน set | `SetPhoneSchema` |

### 10.12 เบอร์โทร — 2 เกณฑ์ที่ไม่เท่ากันโดยเจตนา (2026-08-21)

🛑 ทั้งคู่อยู่ใน **`src/lib/phone.ts` ไฟล์เดียวกัน วางติดกัน** ตาม Hard Rule 16
ห้ามแยกไฟล์ และห้ามบีบตัวที่ 2 ให้เท่าตัวที่ 1

| | `MOBILE_PHONE_RE` | `normalizePhone()` |
|---|---|---|
| ค่า | `^0[689][0-9]{8}$` | `^0[0-9]{9}$` (หลวมกว่า) |
| ตอบคำถาม | *"ค่าใหม่ที่ยอมรับ"* | *"ค่าที่มีอยู่แล้วแปลว่าอะไร"* |
| ใช้ที่ | validator ทุกตัว (27 จุด) + chip แนะนำเบอร์ | `order-access.service.ts` (ตัดสินว่าผู้ซื้อเปิดออเดอร์ตัวเองได้ไหม) · `order-pii-mask.ts` · `order.service.ts` (derive Customer) |

**ทำไมไม่บีบให้เท่ากัน:** บน prod มี 13 ออเดอร์ที่ `buyerContact` เป็น `00000000xx`
(ข้อมูลเดโมของทีมรีวิว Meta/Apple) — บีบตัวที่ 2 = เปลี่ยนความหมายของข้อมูลเก่า
ย้อนหลัง จอฝั่งผู้ซื้อของใบพวกนั้นจะเปลี่ยนพฤติกรรมทันทีโดยไม่มีใครขอ

**แผนเลขหมายไทย:** มือถือ = 10 หลัก ขึ้นต้น 06/08/09 เท่านั้น
(`01/03/04/05/07` ที่ยังพบในเอกสารเก่าคือระบบ 9 หลัก **ก่อนการขยายเลขหมายปี 2549**)

---

### §10.13 การแสดงข้อมูลติดต่อลูกค้า — ใครเห็นเต็ม ใครเห็นปิดบัง (feature 00058 · D-13, 2026-08-24)

🛑 **นี่คือนิยามที่สาม ที่ไม่ใช่นิยามของ "เบอร์ที่ถูกต้อง"** — สองตัวข้างบนตอบว่า *ค่านี้ใช้ได้ไหม*
ส่วนตัวนี้ตอบว่า *ใครมีสิทธิ์เห็นค่านี้ครบ* คนละคำถามกันโดยสิ้นเชิง จึงอยู่คนละฟังก์ชัน
แต่ต้องอยู่ในเอกสารเดียวกันตาม Hard Rule 16

| ผู้ดู | เห็นอะไร | SSOT |
|---|---|---|
| **ผู้ขาย** (จอใต้ `(paces)/seller/**` ที่ดูข้อมูลลูกค้าของร้านตัวเอง — 6 จุด) | **เบอร์เต็ม** | `src/lib/seller-contact-display.ts` |
| **ผู้ขาย — หน้า `/customers` เท่านั้น** | **ปิดบังบนจอ + ปุ่มเปิดทีละแถว** | `maskContact` ใน `src/lib/customer-directory.ts` + `GET /api/seller/customers/[key]/contact` (feature 00057) |
| **ผู้ซื้อ / สาธารณะ** (`/o/[token]`, โปรไฟล์ร้าน) | ปิดบัง เหลือ 3 ตัวท้าย | `src/lib/order-pii-mask.ts` (FR-6.15/6.16) |
| **แอดมิน** (`/admin/**`) | ปิดบัง | `admin/(dashboard)/orders/page.tsx` |
| **คำเชิญเข้าร้าน / รีวิวสาธารณะ / ฟีดกิจกรรม** | ปิดบัง | `src/lib/phone-mask.ts` |

**เหตุผลที่ฝั่งผู้ขายเลิกปิดบัง:** ผู้ขายเป็นเจ้าของข้อมูลลูกค้าของตัวเอง มีปุ่มโทรที่ใช้เบอร์จริง
อยู่แล้ว และหน้ารายการคำสั่งซื้อส่ง `buyerPhone` ดิบข้าม RSC boundary มาตั้งแต่ 2026-06-15
สิ่งที่การปิดบังทำได้จริงจึงมีอย่างเดียวคือ **ทำให้ค้นหาไม่เจอ** — โค้ดเอาสตริงที่ถูกปิดบัง
(`••••••5678`) ไปเทียบกับคำค้น ⇒ พิมพ์เบอร์เต็มไม่มีวันเจอ ทั้งที่ช่องค้นหาเขียนเองว่าค้นเบอร์ได้

ก่อนหน้านี้ฝั่งผู้ขายมีฟังก์ชันปิดบังเขียนมือ **7 จุด คนละสูตร** ⇒ ผู้ขายคนเดิมเห็นเบอร์ลูกค้า
คนเดิมไม่เท่ากันในแต่ละหน้า (ละเมิด HR16 ตรง ๆ) — ถอดไป **6 จุด**

🛑 **`/customers` เป็นข้อยกเว้นที่ตั้งใจ (มติ Q18, 2026-08-24)** — feature 00057 แก้ปัญหา
เดียวกันด้วยวิธีที่ตรงต้นเหตุกว่า: **ย้ายการค้นหาไปทำที่ server กับค่าเต็ม** (`?q=`) แล้วคง
การปิดบังไว้บนจอ พร้อมปุ่มเปิดเบอร์ทีละแถวผ่าน endpoint ที่ตรวจสิทธิ์ ⇒ ได้ทั้ง "ค้นเจอ"
และ "เบอร์ของลูกค้าทุกคนไม่ติดไปกับ flight payload/ภาพหน้าจอที่ผู้ขายส่งต่อกัน"

⇒ **นี่ไม่ใช่ความไม่สม่ำเสมอที่ลืมแก้ แต่เป็นสองคำตอบของคำถามคนละข้อ:** หน้าอื่นแสดงเบอร์
เป็น *ข้อมูลประกอบของออเดอร์/นัดใบหนึ่ง* (ทีละใบ ผู้ขายกำลังทำงานกับใบนั้นอยู่) ส่วน
`/customers` คือ *ไดเรกทอรีของลูกค้าทั้งร้าน* (หลายร้อยแถวพร้อมกัน) ซึ่งเป็นรูปร่างข้อมูล
ที่ความเสี่ยงเรื่องภาพหน้าจอต่างกันคนละระดับ · ถ้าวันหนึ่งจะขยายแนวทางของ 00057 ไปหน้าอื่น
ต้องลบหน้านั้นออกจาก `SELLER_FILES` ในเทส `seller-contact-display.test.ts` พร้อมกัน

🛑 **ด่านบังคับ:** `src/lib/__tests__/seller-contact-display.test.ts` มีเทส `[blocker]` ที่
สแกนซอร์สกัน 2 ทิศ — ฝั่งผู้ขายต้องไม่มีตัวปิดบังเขียนมือหลงเหลือ **และ** ไฟล์นอก
`src/app/(paces)/seller/**` ต้องไม่เรียก `sellerContactDisplay` (พิสูจน์ด้วย mutation แล้วว่า
แดงจริงทั้งกรณีจอผู้ซื้อและจอแอดมินหันมาใช้ตัวของผู้ขาย)

---

### §10.14 ค้นหาในหน้ารายการคำสั่งซื้อ (feature 00058)

SSOT: **`src/lib/order-search.ts`** — ฟังก์ชันบริสุทธิ์ตัวเดียวที่ทั้งการ์ดมือถือและตาราง
เดสก์ท็อปเรียก (เดิมเป็นตรรกะคนละชุด ให้ผลไม่เท่ากันจากคำค้นเดียวกัน)

| กฎ | ค่า |
|---|---|
| ฟิลด์ที่ค้นได้ | เลขคำสั่งซื้อ (`formatOrderNo` derive สด) · รหัสสั้น · ชื่อผู้ซื้อ/username · **เบอร์โทร** · **เลขพัสดุ** · **ชื่อสินค้าใน `items`** |
| ฟิลด์ที่ **ไม่** ค้น | ที่อยู่ · หมายเหตุ · ช่องทาง (ข้อความยาว ทำให้ผลลัพธ์เกินจนช่องค้นหาไร้ประโยชน์) |
| ขั้นต่ำ | `ORDER_SEARCH_MIN_CHARS = 2` (นับหลัง trim) — ต่ำกว่านี้ไม่กรอง |
| หลายคำ | AND · **คนละคำตรงคนละฟิลด์ได้** · substring · ไม่สนตัวพิมพ์ |
| คำค้นตัวเลข | ตัดอักขระที่ไม่ใช่ตัวเลขทั้งสองฝั่งก่อนเทียบ — **เป็นสิทธิ์เพิ่ม ไม่ใช่สิทธิ์แทน** (ชื่อสินค้าที่มีตัวเลขต้องยังค้นด้วยตัวเลขได้) |
| คำค้นตัวหนังสือ | **ห้าม** ตัดสัญลักษณ์ (`เสื้อ-ยืด` ต้องไม่ไปตรงกับ `เสื้อยืดสีขาว`) |
| เบอร์ที่ก็อปมาพร้อมช่องว่าง | ทั้งก้อนนับเป็น **คำเดียว** ไม่ใช่หลายคำ — ไม่งั้นใบที่มี `081` ในเบอร์ · `234` ในชื่อ · `5678` ในเลขพัสดุ จะตรงด้วยทั้งที่ไม่เกี่ยวกับเบอร์ที่พิมพ์เลย |
| ลำดับผล | ใบที่ตรง **เต็มค่า** ของตัวระบุเฉพาะ (เลขคำสั่งซื้อ/รหัสสั้น/เบอร์/เลขพัสดุ) ลอยขึ้นบนสุดแบบ **stable partition** · **ชื่อผู้ซื้อและชื่อสินค้าไม่นับ** แม้ตรงเป๊ะ (ชื่อซ้ำกันได้) · ไม่มี fuzzy score |
| ที่รัน | client-side ทั้งหมด — ไม่มี API ใหม่ ไม่มี index ใหม่ |

**ทำงานร่วมกับตัวกรองอื่นเป็น AND** และเมื่อผลว่างต้องบอกจำนวนใบที่ตรงใน "ทั้งร้าน"
พร้อมปุ่มที่ล้างตัวกรอง 🛑 **ปุ่มนั้นต้องล้างทั้ง React state และ URL** — `localStatus`/
`typeFilter`/`dateFilter` ใน `OrdersList.tsx` ถูก init ครั้งเดียวและไม่เคย sync กลับจาก URL
ลิงก์ล้วนจึงไม่ล้างอะไรเลย ผู้ใช้จะกดแล้วเจอจอว่างใบเดิม

**`?q=` sync ด้วย `history.replaceState` หน่วง 400ms** ไม่ใช่ `router.replace` — ข้อมูลออเดอร์
โหลดมาครบทั้งร้านตั้งแต่ RSC แล้ว การให้ router ทำงานทุกตัวอักษรคือการดึง flight payload
ทั้งก้อนกลับมาใหม่ (~500–800KB ที่ร้าน 421 ใบ) เพื่อผลลัพธ์ที่คำนวณอยู่บนเครื่องอยู่แล้ว
และ `pushState` จะทำให้ทุกตัวอักษรกลายเป็นหนึ่งขั้นของปุ่ม back

#### ตัวเลขวัดจริง (D-9 บังคับให้มี ห้ามเขียนลอย ๆ)

วัดด้วย `scripts/bench-order-search.ts` (รันซ้ำได้ · `npx tsx scripts/bench-order-search.ts`)
บนข้อมูลสังเคราะห์ 6 คำค้น × 50 รอบ:

| จำนวนออเดอร์ต่อร้าน | เวลาต่อการค้นหา 1 ครั้ง |
|---|---|
| **421** (มากสุดบน prod 2026-08-24) | **~2.6 ms** |
| 1,000 | ~6.2 ms |
| 5,000 | ~29 ms |

🛑 **เลขนี้คือ "พื้น" ไม่ใช่ "เพดาน"** — วัดเฉพาะฟังก์ชันบริสุทธิ์ ไม่รวมต้นทุน re-render
ของ React ที่เกิดตามทุกตัวอักษร ต้นทุนที่ผู้ใช้รู้สึกจริงสูงกว่านี้เสมอ

**เกณฑ์ย้ายไปค้นฝั่ง server:** งบหนึ่งเฟรมที่ 60fps คือ 16.7 ms ⇒ ลำพังตัวค้นหากินงบทั้งเฟรม
ที่ราว **2,500–2,700 ใบ** และเมื่อรวม re-render จะถึงก่อนนั้น ⇒ **ตั้งเส้นไว้ที่ 1,500 ใบต่อร้าน**
เป็นจุดที่ต้องเริ่มทำ ไม่ใช่จุดที่เริ่มคิด · ร้านใหญ่สุดตอนนี้โตราว 500 ใบ/เดือน
⇒ เหลือเวลาประมาณ **2 เดือน** นับจาก 2026-08-24

🛑 **หนี้ที่รู้ตัว — และคอขวดไม่ได้อยู่ที่การค้นหา:** หน้านี้ไม่มี pagination เลย
`getOrdersByShop()` ดึงออเดอร์ทั้งร้านทุกครั้งที่เปิดหน้า (ข้อมูล prod 2026-08-24:
มากสุด **421 ใบ/ร้าน** · p90 229 · median 4 · ทั้งระบบ 541 ใบ · payload ~1.2–2 KB/แถว
⇒ **~500–800 KB ต่อการโหลดของร้านใหญ่** และถูกส่งใหม่ทั้งก้อนทุกครั้งที่กดชิปกรอง
เพราะ `pushQuery` ยิง `router.push`)

⇒ **ตัวที่จะเจ็บก่อนคือการโหลดหน้า ไม่ใช่การพิมพ์ค้นหา** วันที่ต้องแก้ ต้องแก้เป็นชุดเดียวกัน
(แบ่งหน้า + ค้นฝั่ง server + index) ไม่ใช่ย้ายเฉพาะช่องค้นหา — เพราะการค้นฝั่ง server
บนหน้าที่ยังโหลดทั้งร้านมาอยู่ดี ไม่ได้ประหยัดอะไรเลย

ที่มา: `docs/20 - Features/00014 - Customer Directory/EXTENSIONS-2026-08-21-phone-format.md`

### §10.15 คืนของ — วิธีคืน 3 ข้อ + ขนส่งขากลับ (feature 00056 · รอบ re-design 2026-08-25)

SSOT: **`src/lib/order-return.ts`** (กฎ) + **`src/lib/iship/courier.ts`** (รายชื่อขนส่ง)

#### สิ่งที่ API รับจาก client

`POST /api/orders/[token]/returns`

| ฟิลด์ | ค่า | หมายเหตุ |
|---|---|---|
| `items[]` | `{ orderItemId, qty≥1 }` อย่างน้อย 1 รายการ | กฎ "คืนได้อีกกี่ชิ้น" อยู่ที่ service ไม่ใช่ schema |
| `method` | `ISHIP` \| `SHOP_SELF` \| `BUYER_SELF` | **คีย์วิธีเท่านั้น** |
| `trackingNo` | string \| null · **เว้นว่างได้** | ไม่มี `minLength` โดยเจตนา (BR-RT-19) |
| `returnCourierCode` / `returnCourierName` | ≤120 ตัวอักษร | รหัสจาก `COURIER_OPTIONS` หรือรหัสแพ็กเกจจริงของ iShip |
| `returnParcel` | `{ weight, width, length, height }` \| null | ไม่ครบ = ใช้กล่องของขาไป |
| `countAsCost` | boolean | มีผลเฉพาะ `BUYER_SELF` |
| `reason`, `shippingCost` | เดิม | |

🛑 **`payer` และ `trackingSource` ไม่อยู่ใน schema โดยเจตนา** — เป็น *ผลลัพธ์* ที่
`resolveReturnShippingChoice()` ตัดสินฝั่ง server (BR-RT-39) เปิดให้ client ส่งมาเอง =
ให้จอกำหนดว่าใครจ่ายเงิน ซึ่งเป็นสิ่งที่วิธีที่เลือกบอกอยู่แล้ว

#### ตารางแปลง วิธี × เลขพัสดุ → ค่าที่บันทึก

| `method` | ช่องเลข | `payer` | `trackingSource` | `manualTrackingNo` | `countAsCost` |
|---|---|---|---|---|---|
| `ISHIP` | ไม่มีช่อง | `SHOP` | `ISHIP` | `null` (เลขที่หลุดมาถูกทิ้ง) | บังคับ `true` |
| `SHOP_SELF` | เว้นว่าง | `SHOP` | `NONE` | `null` | บังคับ `true` |
| `SHOP_SELF` | กรอก | `SHOP` | `MANUAL` | เลขที่ trim แล้ว | บังคับ `true` |
| `BUYER_SELF` | เว้นว่าง | `BUYER` | `NONE` | `null` | ร้านเลือก (ตั้งต้น `false`) |
| `BUYER_SELF` | กรอก | `BUYER` | `MANUAL` | เลขที่ trim แล้ว | ร้านเลือก (ตั้งต้น `false`) |

`validateReturnShipping()` ยังอยู่เป็นด่านที่สอง — พิสูจน์ว่า resolver กับกฎยังไม่เลื่อนออกจากกัน
วันที่มีคนเพิ่มวิธีที่ 4 (ผู้ใช้จะได้เหตุผลที่แก้ได้จริง ไม่ใช่ 500 จาก CHECK ที่ระดับฐาน)

#### คอลัมน์ที่เพิ่ม (migration `20260825120000_order_return_courier` · additive ล้วน)

| คอลัมน์ | ชนิด | ความหมาย |
|---|---|---|
| `OrderReturn.returnCourierCode` | `String?` | ขนส่ง**ขากลับ** — ส่งเข้า `createReturnShipment(override.courierCode)` ตอนกดออกเลข · `null` = ใช้เจ้าเดียวกับขาไป |
| `OrderReturn.returnCourierName` | `String?` | ชื่อที่ร้านเห็นตอนเลือก (ชื่อแพ็กเกจของ iShip จำเพาะกว่าชื่อแบรนด์) |
| `OrderReturn.returnParcel` | `Json?` | override กล่องขากลับ — **ทั้งชุดหรือไม่มีเลย** (`parseReturnParcel()` fail-closed) |
| ~~`OrderReturn.manualCourier`~~ | `String?` | 🛑 **เลิกใช้ 2026-08-25** — เขียนไม่ได้อีก อ่านได้อย่างเดียว · ไม่ลบเพราะ DROP ทำให้ deployment เก่าที่ยังเสิร์ฟระหว่าง build พัง · ยืนยันแล้วว่ามี **0 แถวทั้ง prod และ dev** |

#### `POST /api/orders/[token]/return-quote` (ใหม่)

ค่าส่ง**ขากลับ**โดยประมาณต่อขนส่งแต่ละเจ้า · body `{ parcel? }` · คืน `{ rows, failed, box }`

| กฎ | เหตุผล |
|---|---|
| อ่านที่อยู่ผู้ซื้อ **ฝั่ง server** และคืน **เฉพาะราคา** | ถ้าให้จอยิง `/api/seller/iship/price/compare` ตรง ๆ จอต้องถือที่อยู่ไว้ก่อน = ที่อยู่/ชื่อ/เบอร์ ไหลเข้า flight payload ทุกใบ เพื่อตัวเลข "฿เท่าไร" ตัวเดียว |
| ใช้ `compareShippingPrices()` **ตัวเดิม** | HR16 — ห้ามเขียนสูตรใหม่ ต่างกันแค่ที่มาของ input |
| path เป็น `return-quote` ไม่ใช่ `returns/quote` | `returns/[returnId]` เป็น dynamic segment ที่ static child จะบังทับ ⇒ ใบคืนที่ id ตรงกับคำนั้นเรียกไม่ได้ตลอดกาล |
| ไม่รู้ขนาดกล่อง → `400 NO_PARCEL` | ประเมินไม่ได้ต้องบอกตรง ๆ **ห้ามคืน ฿0** ซึ่งอ่านเหมือน "ส่งฟรี" (`partial-data-must-be-labeled-or-filled.md`) |

⚠️ **ทิศทางที่ประเมิน:** `compareShippingPrices` ตรึงผู้ส่ง = ที่อยู่ร้านเสมอ ⇒ ราคาที่ได้คือ
"ร้าน → ลูกค้า" ส่วนของจริงขากลับคือ "ลูกค้า → ร้าน" · ขนส่งไทยในประเทศคิดจาก
(น้ำหนัก/ขนาด × คู่โซน) ซึ่งสมมาตร ตัวเลขจึงตรงกันในทางปฏิบัติ และจอเรียกมันว่า
**"โดยประมาณ"** ไม่ใช่ยอดที่จะถูกตัดจริง (ยอดจริงมาตอนขนส่งชั่งน้ำหนัก)

#### รายชื่อขนส่ง

`COURIER_OPTIONS` (`src/lib/iship/courier.ts`) = 8 แบรนด์ + `OTHER` ท้ายลิสต์ —
**SSOT เดียว ห้ามพิมพ์รายชื่อขนส่งซ้ำในคอมโพเนนต์** (HR16) · แพ็กเกจของ iShip เอง
(`ISHIP`) ไม่อยู่ในลิสต์เพราะเป็น *วิธีคืน* ข้อแรก ไม่ใช่ "ขนส่งเจ้าอื่นที่ร้านไปเปิดพัสดุเอง"

🛑 `courierBrandCode()` เทียบ **รหัสตรงตัวก่อน** regex — `'THAIPOST'` ที่เราเก็บเอง
ไม่ match `/thailand\s*post/` ⇒ ถ้าไม่เทียบรหัสก่อน โลโก้จะหายเงียบ ๆ **เฉพาะเจ้าที่ร้านเลือกเอง**
(เทส `[blocker]` `courier-options.test.ts` ปักหมุดทั้งสองทิศ + เช็คว่าไฟล์โลโก้มีอยู่จริง)

ที่มา: `docs/20 - Features/00056 - Order Return/BRD.md` §8

### §10.16 แผนการตรวจสอบร้านค้า (feature 00060 — backend + API พร้อมแล้ว 2026-09-05 · UI กำลังทำ)

SSOT: **`src/lib/inspection/checks.ts`** (checkKey allow-list 18 ค่า + `ttlDays()`) — ยังไม่มีไฟล์นี้
อยู่บนดิสก์จริง ณ วันที่ sync เอกสารนี้

| กฎ | รายละเอียด |
|---|---|
| `step` | picklist จำนวนเต็ม 1-4 เท่านั้น — CHECK ระดับ DB ด้วย (`InspectionPlan`/`InspectionRound`/`InspectionTermsAcceptance` ทั้ง 3 ตาราง) |
| `checkKey` | ต้องอยู่ใน allow-list 18 ค่า — ไม่อยู่ = `400 UNKNOWN_CHECK_KEY` (ห้ามเงียบ/ignore) |
| scope ↔ `roomId` | `scope='SHOP'` แล้วส่ง `roomId` มา = `400 CHECK_SCOPE_MISMATCH` · `scope='ROOM'` แล้วไม่ส่ง `roomId` = `400 CHECK_SCOPE_MISMATCH` — **ตรวจสองทิศ ไม่ใช่ทิศเดียว** |
| `roomId` เป็นของร้านนั้นจริง | ต้อง scope ใน `WHERE` (`prisma.room.findFirst({ where: { id, shopId } })`) ไม่ใช่ดึงมาแล้วเทียบทีหลัง — ไม่ตรง = `403 ROOM_NOT_IN_SHOP` |
| `termsAccepted` | `v.literal(true)` — ปฏิเสธถ้าไม่ใช่ `true` เป๊ะ (`400 TERMS_NOT_ACCEPTED`) |
| `vertical === 'LODGING'` | ทุก mutation ของ `/api/seller/inspection/**` ต้องเช็คซ้ำที่ server (ไม่ใช่แค่ซ่อนเมนู) — ไม่ผ่าน = `403 NOT_LODGING` |
| `method` (สร้างรอบ ad-hoc) | ห้ามรับ `AUTO` จาก client — รอบอัตโนมัติสร้างโดย cron เท่านั้น (`400 VALIDATION_ERROR`) |
| ไฟล์แนบ | รับได้เฉพาะ `fileId` ที่ commit แล้ว — เจอ `Content-Type: multipart/form-data` = `415 UNSUPPORTED_MEDIA_TYPE` ทันที ไม่อ่าน body |
| `termsVersion` / `priceSnapshotBaht` | มาจาก server เท่านั้น **ห้ามรับจาก client** — ทั้งสองค่าคือสิ่งที่หลักฐาน `InspectionTermsAcceptance` ยืนยัน |

**Valibot schema ที่ต้องเพิ่มใน `src/lib/validations.ts`:** `SubscribeInspectionSchema` ·
`UpgradeInspectionSchema` · `CancelInspectionSchema` · `SubmitInspectionDocumentSchema` ·
`RecordInspectionResultsSchema` · `CompleteInspectionRoundSchema` · `UpdateInspectionQuotaSchema` ·
`AssignInspectionRoundSchema` · `ReportInspectionFraudSchema` (9 schema — ชื่อเป็นสัญญา ห้ามตั้งอื่น)

ที่มา: `docs/20 - Features/00060 - Shop Inspection Plan/{SRS,API}.md`

### §10.17 ข้อมูลออกใบเสร็จของร้าน — `UpdateReceiptProfileSchema` (`src/lib/receipt.ts`, feature 00065)

ทุกช่อง optional — trim แล้วค่าว่าง (`""`) กลายเป็น `null`:

| ฟิลด์ | กฎ |
|---|---|
| `legalName` | maxLength 200 |
| `address` | maxLength 500 |
| `phone` | maxLength 30 |
| `taxId` | ตัดขีด/ช่องว่างออกก่อน แล้วต้องเป็นตัวเลข 13 หลักพอดี (`/^[0-9]{13}$/`) หรือว่าง — ไม่ผ่าน = `VALIDATION_ERROR` (400) |
| `stamp` | maxLength 300 — fileId จาก `uploadFileId(file, 'IMAGE')` |

### §10.18 ติดตามลูกค้า (`src/lib/validations.ts`, feature 00066)

Valibot 5 schema + `FollowUpIdSchema` (`uuid` — id ผิดรูปที่ route = 400 `รหัสไม่ถูกต้อง`) · body ที่ parse JSON ไม่ได้ = 400 `Invalid input`

| Schema | ฟิลด์ / กฎ |
|---|---|
| `CreateFollowUpSchema` | `title` บังคับ (trim, 1–200) · `type?` picklist 3 ค่า · `date` บังคับ `YYYY-MM-DD` · `time` บังคับแต่ **nullable** `HH:mm` 00:00–23:59 (`null` = ทั้งวัน) · `note?` nullable ≤1000 · `assigneeUserId?` uuid |
| `UpdateFollowUpSchema` | ทุกฟิลด์ optional (ชุดเดียวกับ Create) · 🛑 **`assigneeUserId` ห้าม `null`** (ล้างผู้รับผิดชอบไม่ได้) · ส่ง `time` โดยไม่ส่ง `date` = `INVALID_DUE` · รายการ `DONE` แก้ได้แค่ `title`/`note` (นอกนั้น `INVALID_STATE`) |
| `CompleteFollowUpSchema` | `outcome?` nullable picklist 4 ค่า (§8.10) |
| `SnoozeFollowUpSchema` | union: `{ preset }` (3 ค่า) **หรือ** `{ date, time }` |

- รูปแบบ (regex) ตัดสินที่ Valibot · **ช่วงวันที่/วันที่ไม่มีจริงตัดสินที่ `resolveDue` (`INVALID_DUE`)** ไม่ใช่ที่ schema · เวลาทั้งหมดเป็นเวลาไทย
- ฐานข้อมูลกันซ้ำอีกชั้นด้วย CHECK (§6.66) — ความยาว title/note, `allDay ⇒ เที่ยงคืนไทย`, ฟิลด์ปิดงานสอดคล้องกับ `status`

### §10.19 รายงานสรุปยอดเข้ากลุ่ม LINE (`src/lib/line-report/validations.ts`, feature 00070)

Valibot (feature-local, ข้อความไทย) · body ที่ parse JSON ไม่ได้ = 400 `VALIDATION` (`details.fields=[]`) · `:id` เพี้ยน = **404** ไม่ใช่ 400 · กฎข้ามฟิลด์ตรวจที่ service บน state ที่รวม patch แล้ว ไม่ใช่ที่ schema

| Schema | กฎ |
|---|---|
| `ShopIdsSchema` | `array(string 1–64)` · ยาว 1–10 · ไม่ซ้ำ |
| `SlotMinutesSchema` | `number` · integer · 30–1440 · หาร 30 ลงตัว |
| `DailyTimesSchema` | `array(SlotMinutesSchema)` · ≤4 · ไม่ซ้ำ (service เรียง asc) |
| `CutoffDaySchema` | `nullable(integer 1–31)` · `null` = สิ้นเดือน |
| `CreateBindCodeSchema` | `object({ shopIds, acknowledged: literal(true) })` — ต้องรับทราบ บังคับที่ server |
| `UpdateSettingsSchema` | `strictObject` (คีย์นอกชุด = 400): `dailyEnabled?` `dailyTimes?` `monthlyEnabled?` `cutoffDay?` `showOrders?` `showSales?` `showCancelled?` `showTopProducts?` `showProfit?` `skipWhenNoOrders?` `attachCycleToDaily?` `confirmProfit?` · ต้องส่งอย่างน้อย 1 ค่า |
| `ReplaceShopsSchema` | `object({ shopIds: ShopIdsSchema })` |
| `TemplateSchema` **[EXT]** | `strictObject({ v: literal(1), title?: ≤60 ไม่ว่าง ไม่ขึ้นบรรทัด, button: strictObject({show: boolean, label: ≤20 ไม่ว่าง}), blocks: pipe(array(BlockSchema), maxLength 20, นับต่อชนิด ≤ BLOCK_LIMITS, id ไม่ซ้ำ) })` · `BlockSchema` = `variant('type', …)` 10 ชนิด ทุกตัว `strictObject` · `text`: `style{bold, size s/m/l, color ink/slate/accent}` + `runs` (1–60 · `RunSchema` = `t` XOR `tok` + `b?`/`accent?` เป็น `true` เท่านั้น · ไม่ว่างหลัง trim · ≤120 code point · ไม่มีขึ้นบรรทัด) · `chart_*`: `measure` ∈ sales/orders · `shops`: `top3`, `profit` boolean — ข้อความของ `v.check` = รหัสกฎ `TemplateRule` ที่ `validateTemplate()` แปลงเป็น `{ok:false, rule, blockId?}` (ตัวเดียวกันทั้ง client/server) |
| route PUT template **[EXT]** | `strictObject({ template: unknown, expectedVersion: integer ≥0, confirmProfit?: boolean, confirmExpense?: boolean, confirmDetailLink?: boolean })` + body ≤64KB (`content-length` และความยาวจริง) — `template` เป็น `unknown` โดยตั้งใจ ให้ service ตอบ `TEMPLATE_INVALID` พร้อม `rule` |
| `GroupIdParam` | `string` 1–64 |
| webhook body | **ไม่ใช้ schema ปิด** — อ่านแบบ defensive (`unknown` + type guard) · `source.userId` optional · ไม่ใช่ JSON = ตอบ 200 |
| โค้ดผูกใน parser | `ผูก\s*` + `[0-9A-Za-z]{4}-?[0-9A-Za-z]{4}` แล้ว `normalizeBindCode` และตรวจ `BIND_CODE_PATTERN` (8 ตัว Crockford) ซ้ำ |

**กฎข้ามฟิลด์ที่ service (`updateSettings`):** `(dailyEnabled ∨ monthlyEnabled) ⇒ dailyTimes ≥ 1` (ไม่ผ่าน = `INVALID_SETTINGS`/`NEEDS_TIME`) · ต้องเปิดตัวเลขอย่างน้อย 1 รายการ (`METRIC_REQUIRED` — CHECK `metric_any_chk` กันอีกชั้น) · เปิด `showProfit` (false→true) ต้องมี `confirmProfit:true` (`PROFIT_CONFIRM_REQUIRED`) แล้วตั้ง `profitEnabledAt=now` · ปิด = `NULL` · `showProfit=false` ⇒ **ไม่เรียก `getPnlReport` เลย** ทุกช่องทาง · `attachCycleToDaily` ถูกล้างเป็น false เมื่อ `monthlyEnabled=false`

**กฎข้ามฟิลด์ที่ service ของเทมเพลต (`updateTemplate` — ใช้ `mergeSettings` ตัวเดิม ไม่เขียนกฎซ้ำ) [EXT]:** `deriveFlags(template)` ไม่มีตัวเลขเลย (กราฟ/ข้อความ/โทเคนที่ไม่ใช่ `profit`/`cycle_sales` ไม่นับ) → `INVALID_SETTINGS`/`METRIC_REQUIRED` · `showProfit` เปลี่ยน false→true ด้วยทางใดก็ได้ (บล็อก `profit` · `shops.profit` · โทเคน `{กำไร}`) ต้อง `confirmProfit:true` ไม่งั้น `PROFIT_CONFIRM_REQUIRED` แล้วตั้ง `profitEnabledAt` · `monthlyEnabled=false` → `attachCycleToDaily` ถูกล้าง · ขนาด: JSON เทมเพลต ≤16,384 ไบต์ แล้ว `measureTemplate` (ทั้ง message ระดับ 3) ≤30,000 ไบต์ ไม่งั้น `TEMPLATE_TOO_LARGE` (เกินที่ระดับ 0 แต่ผ่านระดับ 3 = บันทึกได้พร้อม `warnings`) · `templateVersion` ต้องตรง `expectedVersion` ไม่งั้น `TEMPLATE_STALE` · `updateSettings` ปฏิเสธ flag ขณะมีเทมเพลต (`FLAGS_DERIVED_FROM_TEMPLATE`) · **[EXT ค่าใช้จ่าย]** บล็อก `expense`/`net_sales` (อย่างละ ≤1) ไม่นับเป็นตัวเลข ไม่มีคอลัมน์ `show*` · เปิดครั้งแรก (`needsExpenseConfirm(เทมเพลตเดิม, ใหม่)`) ต้อง `confirmExpense:true` ไม่งั้น `EXPENSE_CONFIRM_REQUIRED` · ตัวเลข = `getPnlReport.totalExpense` และ `revenue − totalExpense` (ดู `EXTENSIONS-2026-10-05-expenses-and-net-sales.md`) · **[EXT-LINK]** `button.target='DETAIL'` ต้องมีบล็อก `orders`/`sales` (`detailLinkBlocked` → `INVALID_SETTINGS`/`DETAIL_NEEDS_METRIC`) แล้วเปิดใหม่ (หรือ DETAIL เปิดอยู่แล้วแต่ค่าใช้จ่ายเพิ่งถูกเปิดเผย — `needsDetailLinkConfirm(เทมเพลตเดิม, ใหม่)`) ต้อง `confirmDetailLink:true` ไม่งั้น `DETAIL_LINK_CONFIRM_REQUIRED` · `deriveFlags` ไม่เพิ่ม key จาก `target` (ไม่รั่วลง `prisma.update`)

### §10.20 ส่งอัตโนมัติถึงลูกค้า (feature 00078 — ออกแบบแล้ว ยังไม่ implement · `src/lib/validations.ts` + ไฟล์ SDS §3.1 · ดู `API.md` §4)

| Schema / กฎ | กติกา |
|---|---|
| `SetAutoNotifyCapSchema` | `{ dailyCapPerRoom }` = number · integer · **1..20** (0 / 21 / ทศนิยม / ไม่ใช่ตัวเลข = 400 `VALIDATION_ERROR`) · DB CHECK `BETWEEN 1 AND 20` อีกชั้น |
| path `[kind]` | picklist 5 ค่า (§8.15) · kind ที่ vertical ของร้านไม่ใช้ = 409 `KIND_NOT_AVAILABLE` |
| switch body | `{ enabled: boolean }` |
| `SaveAutoNotifyTemplateSchema` | `body`: string · **ห้าม `\u0000` (NUL)** (Postgres รับไม่ได้ → 22021) · **ห้าม lone surrogate** · นับด้วย **code point** (`[...s].length` / ฟังก์ชันนับตัวเดียวทั้ง client/Valibot/server; ห้าม `s.length` และห้าม normalize NFC/NFD ฝั่งเดียว) **1..500** · ไม่ว่างหลัง trim · `expectedUpdatedAt`: ISO string หรือ `null` (ยังไม่เคยมีแถว) |
| `validateTemplate(kind, body)` | allow-list ตัวแปรต่อ kind (§8.15) → `issues[]` = `UNKNOWN_VARIABLE` / `WRONG_KIND_VARIABLE` / `BLANK` / `TOO_LONG` · ตรวจที่ route และ**ซ้ำที่ service** · DB ไม่รู้จักชุดตัวแปร (CHECK แค่ความยาว/ไม่ว่าง) · mutation test: เปลี่ยนเป็น `.length` ต้องแดงเมื่อเนื้อความมีอีโมจิ 251 ตัว |
| ช่อง Instagram | ข้อความ ≤ 1000 bytes UTF-8 (ไทย ≈ 333 ตัว) — ตัวแก้เตือนเมื่อเทมเพลตดิบยาวเกิน; ตัวส่งย่อบรรทัดยาวสุดที่ไม่ใช่ลิงก์ (D-12) |
| `ShipOrderSchema.outboundShippingCost` | optional + nullable · number **≥ 0** · **≤ 99,999.99** · ทศนิยมไม่เกิน 2 ตำแหน่ง · NULL = ยังไม่ระบุ ≠ 0 · DB CHECK ≥ 0 อย่างเดียว (เพดานบังคับที่ Valibot ที่เดียว) |
| `PATCH …/shipping-cost` body | `{ outboundShippingCost: number \| null }` ชุดกฎเดียวกับด้านบน |
| `POST …/start` body | ว่าง (ยอมรับ `{}`) |
| ledger `valueKey` | 1..120 ตัวอักษร · เลขพัสดุ normalize = trim + ตัวพิมพ์ใหญ่ (`normalizeTrackingKey`) |
| กติกาเวลา "ย้อนหลัง" | ออเดอร์ที่ `createdAt` กับเวลาบันทึกจริง (`keyedInAt`) **ต่างวันปฏิทินไทย** = ไม่ส่งอัตโนมัติ (D-13 · นิยามเดียวกับ `OrderCreateForm.tsx:950`) — ไม่ใช่เทียบต่างกัน ms เพราะฟอร์มสร้างออเดอร์ส่ง `createdAt` เสมอ |

### §10.21 ขั้นตอนจัดส่งแบบส่งเอง (feature 00080 — ออกแบบแล้ว ยังไม่ implement)

| Schema / กฎ | กติกา |
|---|---|
| `trackingNoticeTiming` | `v.picklist(['ON_SAVE','ON_DISPATCH'])` · ค่านอกชุด = 400 `VALIDATION_ERROR` · DB CHECK อีกชั้น · body ของ `PATCH …/auto-notify/settings` = `{ dailyCapPerRoom?, trackingNoticeTiming? }` ต้องมีอย่างน้อย 1 คีย์ (คีย์ที่ไม่ส่ง = ไม่แตะ) |
| `ShipOrderSchema` | ไม่เปลี่ยน (`provider`/`trackingNo` ≥ 1 ตัวอักษร · `outboundShippingCost` optional) |
| `POST …/dispatch`, `POST …/delivered` | ไม่มี body · ขั้น/สิทธิ์ตัดสินที่ server ด้วย conditional `updateMany` (เงื่อนไขขั้นอยู่ใน WHERE) ไม่เชื่อสถานะจาก client |
| ขั้นที่กดได้ | `canMarkDispatched = ส่งเอง && status = PENDING` · `canMarkDelivered = ส่งเอง && status = SHIPPED` (ส่งเอง = มีแถว tracking && ไม่มี live iShip && `fulfillmentMode = SHIPPED`) |

### §10.22 จัดการ tag (feature 00083 — `src/lib/shop-tag-schemas.ts`)

| Field | กฎ |
|---|---|
| `name` | string · NFC · trim · **1-30 code point** · `nameKey` ไม่ซ้ำในร้าน (อังกฤษไม่สนตัวพิมพ์) |
| `keywords` | array **≤10** (นับก่อน dedupe) · แต่ละคำ clean (NFC + ยุบช่องว่าง + trim) **2-50 code point** และ `normalizeTriggerPhrase` แล้วยาว ≥2 · dedupe ด้วย `normalizeTriggerPhrase` เก็บสะกดตัวแรก |
| `removeOnOrderCreate` | boolean · ค่าเริ่มต้น `false` |
| body | `strictObject` (คีย์เกิน เช่น `shopId` = 400) · PATCH ต้องมี ≥1 คีย์ |
| `tagId` | uuid · ไม่ใช่ uuid = 404 `TAG_NOT_FOUND` |
| เพดานร้าน | ≤50 tag · ≤20 tag ที่มีคำ (ตรวจใน service ใต้ lock `Shop`) |

### §10.23 ปิดพัสดุที่มีปัญหา — `ParcelCloseBodySchema` (feature 00085 — `src/lib/validations.ts`)

| Field | กฎ |
|---|---|
| `reason` | `v.picklist(['FIRE','LOST','DAMAGED','OTHER'])` · จำเป็น |
| `note` | optional · `string` → `trim` → **5-200 ตัวอักษร** · **จำเป็นเมื่อ `reason='OTHER'`** (`v.forward(v.check(...), ['note'])` — ข้อความ error "OTHER ต้องมีข้อความ 5–200 ตัวอักษร" ชี้ที่ `note`) · เหตุผลอื่นที่ส่ง `note` มา: ผ่าน schema แต่ **service ทิ้ง เก็บ null** |
| `expectedOutcome` | `v.picklist(['DELIVERY_FAILED','LOST_ON_RETURN'])` · จำเป็น · เป็นโทเค็นกัน race ที่ server เทียบกับผลที่คำนวณเอง (ไม่ตรง = 409 `OUTCOME_CHANGED`) — **ไม่เคยใช้ตัดสินเงิน** |
| `refunded` | `v.optional(v.boolean())` · จำเป็นเฉพาะผลที่ `needsRefundAnswer` (`LOST_ON_RETURN` ∧ ไม่ใช่ COD) — ขาด = 400 `REFUND_ANSWER_REQUIRED` (ตรวจที่ service หลังเทียบ outcome) · กรณีไม่ต้องตอบแต่ส่งมา: **ทิ้ง เก็บ null** |
| route | `v.safeParse` → ไม่ผ่าน = 400 `VALIDATION` (ข้อความจาก issue แรก) · `POST` อ่าน body ผ่าน `readJson` · `GET`/`DELETE` ไม่มี body |
| `shopId` | query `?shopId=` ผ่าน `readIShipShopIdFromQuery` (แบบเดียวกับ `/api/seller/iship/**`) |
| DB | CHECK ตรงชุดค่าเดียวกัน (`reason` 4 ค่า · `outcome` 2 ค่า · `basis` 4 ค่า) + coherent (§6.76) — อีกชั้นกันค่านอกชุด |

### §10.24 ส่งยอดขายให้ Meta — `Capi*Schema` (feature 00089 — `src/lib/validations.ts` + `src/services/meta-capi-settings.service.ts`)

> ตรวจ 2 ชั้น: Valibot ตรวจ "รูปร่าง" ที่ route (ไม่ผ่าน = 400 `INVALID_INPUT` ข้อความจาก issue แรก) · service ตรวจ "ความหมาย" ซ้ำ (คีย์เหตุการณ์ · แท็กของร้านนี้ · เพดาน) · **ไม่มี CHECK ที่ DB**

| Schema / ฟิลด์ | กฎ |
|---|---|
| `CapiPageUpdateSchema.enabled` | `boolean` optional |
| `.purchaseAt` | `picklist(['CREATE','CONFIRM','PAYMENT'])` optional (service ตรวจซ้ำ) |
| `.countPromotedDraft` | `boolean` optional |
| `.eventOptions` | `record(string, object{ valueMode?: picklist(['NET','NO_VAT']), sendContents?: boolean, rules?: array(object{ tagId: string ≤64, valueBaht?: number }) })` · ฟิลด์ที่ไม่รู้จักถูกตัดทิ้ง · **service:** คีย์ต้องอยู่ใน 12 เหตุการณ์ · `rules` เฉพาะ `LEAD_SUBMITTED`/`QUALIFIED_LEAD` · ≤ **20** กฎ · `tagId` ไม่ว่างและทุกตัวเป็น `ShopTag` ของร้านนี้ (นับตรง `new Set`) · `valueBaht` จำกัด 0–**10,000,000** · ไม่ตรวจ `tagId` ซ้ำ (UI กัน) |
| `CapiDatasetCreateSchema` | `source` `picklist(['PAGE','MANUAL'])` · `datasetId?` string ≤32 · `token?` string ≤512 · `label` nullish string ≤60 · `events?` `array(string)` · **service:** MANUAL ต้อง `datasetId` ตรง `^\d{1,32}$` + token ไม่ว่าง ไม่มีช่องว่าง · `events` ทุกค่าอยู่ใน 12 เหตุการณ์ (ยุบซ้ำ · ตั้งต้น `["PURCHASE"]`) · `label` ตัดช่องว่าง ว่าง = null · ≥3 dataset = `DATASET_LIMIT` |
| `CapiDatasetUpdateSchema` | `label` nullish ≤60 · `events?` `array(string)` · `token?` ≤512 · **service:** `token` เฉพาะ `source='MANUAL'` (PAGE = `INVALID_INPUT`) · ไม่ว่าง ไม่มีช่องว่าง |
| `CapiDatasetTestSchema` | `testEventCode?` string 1–64 (ข้อความ "Test Event Code ต้องไม่ว่าง" / "…ยาวเกิน 64 ตัวอักษร") |
| `CapiLogQuerySchema` (query) | `status?` `picklist(PENDING\|SENT\|FAILED\|SKIPPED)` · `eventKey?` `picklist(CAPI_EVENTS)` · **00097:** `conversation?` `uuid` · `order?` string ≤64 (publicToken) · `cursor?` string ≤64 · `take?` string `^\d{1,3}$` → Number → service บีบ 1–50 (ค่าตั้งต้น 20) |
| path | `channelId` / `datasetRowId` ไม่ตรวจรูปแบบ — ใช้ใน `where` ร่วมกับ `shopId` (ไม่พบ = `NOT_FOUND`) |
| ฝั่ง UI | Yup (react-hook-form) ตอนเพิ่ม MANUAL: `datasetId` `^\d+$` · `token` ไม่ว่าง · `label` ≤60 · กฎแท็กตรวจด้วย `src/lib/meta-capi/ui.ts` (`parseRuleValue` `^\d+(\.\d{1,2})?$` 0–10,000,000 · แท็กซ้ำ/ไม่เลือก = ไม่ผ่าน) |

### 10.11 หมายเหตุ

- **Valibot (backend):** ใช้กับ API routes ทุกตัวที่มี mutation — `v.safeParse()` ก่อน service call
- **Yup (frontend):** ใช้กับ React Hook Form — validate ก่อน submit
- **ไม่มี email+password schema** — ตัดถาวร (FR-1.6)

### §10.25 Custom Audience — `AudienceUpdateSchema` · `AudienceConnectSchema` (feature 00092 — `src/lib/validations.ts`)

| schema | กฎ |
|---|---|
| `AudienceUpdateSchema` | `{enabled: boolean}` |
| `AudienceConnectSchema` | `v.variant('mode')`: `MANUAL` = `{adAccountId, token}` (`token` trim 10–512) · `OAUTH` = `{adAccountId}` · `adAccountId` ตัด `act_` นำหน้า แล้วต้อง `^[0-9]{5,20}$` |

### §10.26 บอทติดตามยอดขาย — Valibot (feature 00095 — `src/lib/sales-follow-bot/schemas.ts` · ตัวเลขทั้งหมดมาจาก `SALES_FOLLOW_LIMITS` ที่ `constants.ts` — ดู §8.22)

**2 ชั้น:** (ก) โครงชนิดข้อมูลด้วย Valibot → ผิดชนิด = issue เดียวต่อจุด (`mapStructuralIssue`) · (ข) ชนิดถูกแล้วตรวจ semantic ครบทุกข้อด้วย `validateBotFields`/`validateSteps` (คืน **ทุก** issue ไม่หยุดที่ข้อแรก) · `parseCreateBot` normalize ก่อน (trim ชื่อ/แท็ก/ข้อความ/`quickMessageId`) · ผิดทั้งสองชั้น = 400 `VALIDATION_ERROR` `{issues:[{code, path, stepIndex?, partIndex?, name?}]}` · `adOnly` ที่ client ส่งมาถูกทิ้ง (`v.object` ไม่เก็บคีย์เกิน — คำนวณฝั่งเซิร์ฟเวอร์เท่านั้น)

| schema | กฎ |
|---|---|
| `CreateBotSchema` (POST) | `{name, salesStatuses? (default []) ⊆ 7 key, tags? (default []) ชื่อแท็ก, tagMatch? (default 'ANY'), channelIds uuid[], steps}` — **ไม่รับ `status`** (บอทใหม่ `CLOSED`) **⚠ 2026-11-17 (00095 FR-FA-8): salesStatuses/tags/tagMatch ถูกแทนที่ด้วย conditionMatch + conditionRules — ดูหัวข้อท้ายไฟล์ "00095 FR-FA-8"** |
| `UpdateBotSchema` (PATCH) | ฟิลด์ข้างบนเป็น optional ทั้งหมด + `expectedUpdatedAt` (ISO timestamp · **บังคับ**) · ผลรวมกับบอทเดิมต้องผ่าน `validateBotFields` อีกรอบ (`NO_CONDITION` ข้ามฟิลด์) |
| `ChangeStatusSchema` (PUT status) | `{status ∈ CLOSED\|TESTING\|ACTIVE, testRoomIds? uuid[], expectedUpdatedAt}` · `testRoomsProblem`: `TESTING` ต้องมีห้องไม่ซ้ำ 1..20 — ขาด = `TEST_ROOMS_REQUIRED` · เกิน = `TEST_ROOMS_TOO_MANY` (400) · สถานะอื่นไม่ตรวจ |
| `ExpectedUpdatedAtQuerySchema` (DELETE) | query `expectedUpdatedAt` ISO |
| test-rooms query | `channelIds` คั่น comma → uuid ไม่ซ้ำ 1..50 (ผิด = `CHANNELS_REQUIRED`) |
| ชิ้น (`PartSchema` · `v.variant('kind')`) | `TEXT {text}` · `IMAGES {fileIds: string≤120[]}` · `QUICK_MESSAGE {quickMessageId: string≤120}` |

**`BotIssueCode` (19 ค่า):** ระดับบอท — `NAME_REQUIRED` · `NAME_TOO_LONG` (>60 code point) · `NO_CONDITION` (ไม่มีทั้งสถานะและแท็ก — แท็กอย่างเดียวบันทึกได้) · `TOO_MANY_TAGS` (>20) · `CHANNELS_REQUIRED` (<1 ช่อง) · `TOO_MANY_CHANNELS` (>50) · `INVALID_BODY` · ระดับรอบ (`stepIndex`) — `STEPS_COUNT` (นอก 1..10) · `STEP_DELAY_MIN` (`delayMin` ไม่ใช่จำนวนเต็ม ≥1) · `STEPS_TOTAL_TOO_LONG` (ผลรวม `delayMin` >10,020 — ชี้รอบที่ทำให้เกิน · ข้ามการตรวจนี้เมื่อมีรอบที่ `delayMin` ใช้ไม่ได้) · `PARTS_COUNT` (นอก 1..5) · ระดับชิ้น (`stepIndex`+`partIndex`) — `PART_KIND_INVALID` · `PART_TEXT_REQUIRED` · `PART_TEXT_TOO_LONG` (>1,000 code point) · `PART_TEXT_INVALID` (มี NUL หรือ surrogate เดี่ยว) · `PART_IMAGES_COUNT` (นอก 1..5 หรือ id ว่าง/ยาว >120) · `PART_IMAGE_NOT_FOUND` (รูปไม่ใช่ของร้าน — ตรวจที่ service หลังผ่านชั้นนี้ · §6.82) · `QUICK_MESSAGE_REQUIRED` (ว่าง/ยาวเกิน หรือไม่ใช่ของร้านตอนเลือกใหม่) · `UNKNOWN_VARIABLE` (+`name` · อนุญาตเฉพาะ `{ชื่อ}` · รายงานครั้งเดียวต่อชื่อต่อชิ้น)

**ตรวจที่ service (ไม่ใช่ Valibot):** quick message ต้องเป็นของร้าน — ตรวจเฉพาะ id ที่ **เพิ่งเลือกใหม่** (id ที่บอทเดิมถืออยู่แล้วแต่ถูกลบ ยังบันทึกได้ — รอบนั้นจะข้ามชิ้นนั้นตอนส่ง) · ชื่อแท็กต้องมีในร้าน (`TAG_NOT_FOUND`) แล้วแปลงเป็น `tagKeys` ด้วย `tagNameKey` · ช่องทางต้องเป็นของร้านและไม่ใช่ `DEEP` (`CHANNEL_NOT_FOUND`) · ชนช่องทาง (`CHANNEL_CONFLICT` — §7.37) · ห้องทดสอบต้องเป็นของร้านบนช่องทางของบอท (`TEST_ROOM_NOT_FOUND`)

---

_อัปเดต 2026-11-16 (HR11): sync feature 00095 บอทติดตามยอดขาย — **เขียนจากโค้ดบน worktree `safepay-00095`** (ไม่ได้รันเทส · เทียบกับร่าง `SYSTEM-SRS-SYNC.md` แล้วแก้จุดล้าสมัยตามโค้ด) — §3.4 (3 หน้า `/settings/sales-follow-bot/**`) · §5.7 (env `SALES_FOLLOW_BOT_SHOP_IDS`) · §6.82 (5 โมเดล `SalesFollow*` + migration 2 ตัว + ด่านเจ้าของรูปใน `/api/uploads/commit`) · §7.20 (cron `/api/cron/sales-follow-bot` ทุกนาที) · §7.37 (API 9 route file / 11 เมธอด + ฟิลด์ `followStep*` ในข้อความแชท) · §8.22 (enum/ค่าคงที่ + หน้าต่างส่ง Meta/กรอบโฆษณา 7 วัน) · §8.15 + §6.1 + §7.28 (`AUTO_FOLLOW` · `FOLLOW_BOT_NOTE`) · §9.19 (สิทธิ์ `H1`/`H2`) · §10.26 (Valibot) — รายละเอียด `docs/20 - Features/00095 - Sales Follow Bot/`._

_อัปเดต 2026-11-14 (HR11): sync feature 00092 ส่งรายชื่อลูกค้าที่ซื้อแล้วเข้า Custom Audience (ฝั่ง backend · UI ยังไม่ทำ) — **เขียนจากโค้ด** — §5.6 (env `OPEN_META_AUDIENCE` · `META_AUDIENCE_PILOT_SHOP_IDS`) · §6.80 (โมเดล `MetaAudienceConnection` · `MetaAudienceMember`) · §7.20 (cron `/api/cron/meta-audience` ทุก 5 นาที) · §7.36 (API 8 เมธอด) · §9.18 (สิทธิ์ X9) · §10.25 (Valibot) — รายละเอียด `docs/20 - Features/00092 - Purchaser Custom Audience Sync/`._

_อัปเดต 2026-11-11 (HR11): sync feature 00089 ส่งยอดขายให้ Meta (Conversions API) — **เขียนจากโค้ดบน working tree (ยังไม่ commit/merge · ไม่ได้รันเทส)** — §3.4 (3 หน้า `/settings/capis/**`) · §5.5 (env `OPEN_META_CAPI` · `META_CAPI_PILOT_SHOP_IDS` + หมายเหตุสิทธิ์ `page_events`) · §6.78 (โมเดล `MetaCapiPageSetting` · `MetaCapiDataset` · `MetaCapiEvent`) · §7.20 (cron `/api/cron/meta-capi` ทุกนาที) · §7.35 (API 9 เมธอด) · §8.14 + §8.21 (capability `X9` · enum/ค่าคงที่) · §9.17 (สิทธิ์) · §10.24 (Valibot) — จุดที่โค้ดไม่ตรง PRD/BRD บันทึกใน `docs/20 - Features/00089 - Meta Conversion API/SRS.md` §8.2._

_อัปเดต 2026-10-26 (HR11): sync feature 00085 ร้านปิดพัสดุที่มีปัญหา — **เขียนจากโค้ดที่ implement แล้ว** (worktree `safepay-sales-fix`, branch `feat/00085-close-problem-parcel`) — §2.1b (กอง `DELIVERY_FAILED`) · §6.2 OrderEvent (35 ค่า) · §6.76 (คอลัมน์ `OrderShipment.problemClose*` 8 ตัว + CHECK 4 + migration 2) · §7.13 (กติกายอดขาย) · §7.33 (API 3 เมธอด) · §8.1b + §8.19 (enum) · §9.15 (S1) · §10.23 (Valibot)._

_อัปเดต 2026-10-18 (HR11): sync **การออกแบบ** ของ feature 00080 ขั้นตอนจัดส่งแบบส่งเอง (ยังไม่ implement — เขียนจาก SDS/API 00080 + โค้ด `ship/route.ts` ปัจจุบัน) — §2.1a (state) · §6.2 ShipmentTracking.dispatchedAt + OrderEvent · §6.72 AutoNotifyConfig.trackingNoticeTiming · §7.29/§7.30 (API) · §8.1b + §8.16 (enum) · §9 (S1/X8) · §10.21 (validation). ตรวจกับ `prisma/schema.prisma` + โค้ดจริงเมื่อ dev เสร็จ แล้วลบคำว่า "ยังไม่ implement"._

_อัปเดต 2026-10-17 (HR11, Documentation-First): sync **การออกแบบที่อนุมัติแล้ว** ของ feature 00078 (ยังไม่ implement — เขียนจากเอกสาร 00078 ไม่ใช่จากโค้ด) —
§3.4 (route `/settings/auto-notify` + กลุ่มเมนู 7 กลุ่ม) · §5.3 (env `FB_CHAT_APP_ID`) · §6.2 (Order.serviceStartedAt · ShipmentTracking.outboundShippingCost · OrderEvent +3) · §6.72 (M1–M6) ·
§7.29 (API) · §8.1b + §8.15 (enum/ค่าคงที่) · §8.14 (X8) · §9.12 (สิทธิ์) · §10.20 (validation). ต้องตรวจกับ `prisma/schema.prisma` + โค้ดจริงอีกครั้งเมื่อ dev เสร็จ แล้วลบคำว่า "ยังไม่ implement" ออก._

_อัปเดต 2026-10-15: sync ตามโค้ดจริงของ feature 00070 ส่วนขยาย "หน้าสรุปรายละเอียดสาธารณะ" (EXT 2026-10-14, HR11) —
§3.4 (route `seller.*/lr/{token}` + แก้สถานะ `/template` ให้ตรงโค้ด: `page.tsx` มีแล้ว) · §3.6 · NFR-2.13 · §6.67 (โมเดล `LineReportSnapshot` + CHECK ×2 + ERD) ·
§7.20 (purge ทุก tick) · §7.24 (PUT template `confirmDetailLink`/`button.target` + หน้าสาธารณะ + `robots.txt` + error `DETAIL_LINK_CONFIRM_REQUIRED` / rule `DETAIL_NEEDS_METRIC` + rule `BUTTON_TARGET`) ·
§8.12 (เพดาน/อายุ/rate limit ของสำเนา) · §9.10 (หน้า public) · §10.19 (`button.target` + PUT body). เขียนจาก `prisma/schema.prisma` + migration `20261015090000` +
`src/lib/line-report/{detail-*,template,validations,errors,config}.ts` + `src/services/line-report-{detail,snapshot,group,sweep,send,command}.service.ts` + `src/proxy.ts` +
`src/app/(public-report)/**` + `public/robots.txt` — ไม่ได้ตรวจสถานะ commit/ผลรันเทส · ต่อสายเข้า 3 เส้นทางส่งยังมี dev ทำอยู่ (เขียนตามสเปก AC-LINK-01)._

_อัปเดต 2026-10-05 (EXT T13): ต่อยอดส่วน feature 00070 ตามโค้ดที่ commit แล้วของส่วนขยาย "ตัวจัดข้อความรายงาน + บล็อกกราฟ" (HR11) —
§3.4 (route `/template` = กำลังสร้าง · แก้ข้อความ "หน้ายังไม่ implement" ของ 3 หน้าแรกให้ตรงโค้ด) · §3.6 · §6.67 (`template`/`templateVersion` + CHECK ×2 → รวม ×7) ·
§7.24 (PUT/DELETE `…/template` + GET/PATCH/test + error ใหม่ 4 ตัว) · §8.12 (เพดานเทมเพลต/โทเคน/ระดับตัดทอน) · §9.10 (L2 ของ PUT/DELETE) · §10.19 (`TemplateSchema` + กฎข้ามฟิลด์).
เขียนจาก `prisma/schema.prisma` + migration `20261005200000` + `src/lib/line-report/{template,validations,report-config,availability,template-size,errors}.ts` +
`src/lib/line/flex-report-*.ts` + `src/services/line-report-group.service.ts` + `src/app/api/line-report/groups/[id]/template/route.ts` ·
🛑 ยังไม่ปิด: หน้า UI `/template` + การ์ด "ข้อความที่ส่งเข้ากลุ่ม" ยังไม่ commit._

_อัปเดต 2026-10-05: sync ตามโค้ดจริงของ feature 00070 (รายงานสรุปยอดเข้ากลุ่ม LINE, HR11) — backend/API/cron/เมนูเสร็จแล้ว
**หน้า `business/line-reports/**` ยังไม่ implement** เพิ่ม §3.4 · §3.6 · NFR-2.10–2.12 · §5.1 (env `LINE_REPORT_BOT_*`) · §6.1 ER lines ·
§6.67 (5 โมเดล + Prisma enum 5 ตัว + partial unique ×3 + CHECK ×5) · §7.20 (cron `*/30`) · §7.24 (endpoint 11 ตัว + error code) ·
§8.12 (enum/slotKey/reason/โค้ดผูก 8 ตัว Crockford/ค่าคงที่/บรรทัดฟีเจอร์ tier) · §9.10 · §10.19. เขียนจาก `prisma/schema.prisma` + migration
`20261005100000` + `src/app/api/line-report/**` + `src/lib/line-report/**` + `vercel.json` + `proxy.ts` + `seller-menu.ts` + `business-package.ts` —
ไม่ได้คัดจาก `00070/SRS.md` อย่างเดียว._

_อัปเดต 2026-09-29: sync ตามโค้ดจริงของ feature 00066 (ติดตามลูกค้า — Customer Follow-up Activities,
HR11) เพิ่ม §3.4 (route `/follow-ups`) · §6.1 ER lines · §6.66 (`CustomerFollowUp` + index/CHECK + index ใหม่บน
`ExternalContact`/`Conversation` + นิยาม cluster) · §7.20 (cron `follow-up-reminders` ทุก 5 นาที) · §7.22 (endpoint 10 ตัว +
query `followUp` ของ `GET /api/chat/conversations` + กติกาเวลา/การเตือน/error) · §8.10 (enum/ค่าคงที่) · §9.9 (สิทธิ์: ทุกคนในร้านทำได้ทุกอย่าง
· ร้านอื่น 404) · §10.18 (validation). เขียนจาก `prisma/schema.prisma` + migration 2 ไฟล์ + `src/app/api/follow-ups/**` +
`customer-follow-up.service` + `follow-up-*.ts` — ไม่ได้คัดจากเอกสารฟีเจอร์._

_อัปเดต 2026-09-24: sync ตามโค้ดจริงของ feature 00065 (พิมพ์ใบเสร็จรับเงิน — Service Receipt
Printing) ซึ่ง implement เสร็จครบทั้งฟีเจอร์แล้ว (HR11 — sync เอกสารระบบเมื่อแตะ data
model/API/enum/validation) เพิ่ม §6.65 (โมเดล 3 ตาราง) · §7.21 (2 endpoint — ไม่มี GET) · §8.9
(`ReceiptErrorCode`) · §10.17 (`UpdateReceiptProfileSchema`). เอกสารฟีเจอร์ต้นทาง 4 ไฟล์
(SRS/SDS/API/TestCase ของ 00065) ก็ถูกแก้ในรอบเดียวกันให้ตรงกับโค้ดจริง — ดราฟต์เดิมของทั้ง 4 ไฟล์
เขียนก่อน implement เสร็จ จึงมีจุดที่ implement เบี่ยงไปจริง (ไม่มี `GET /api/shops/receipt-profile`
· ไม่มี `src/lib/receipt-error.ts` แยก (`ReceiptError` อยู่ใน `receipt.service.ts`) · ไม่มี route
group `(print)` ใหม่ (หน้าพิมพ์อยู่ใต้ `(fullscreen)` เดิม) · ปุ่มพิมพ์ไม่ได้ wiring ผ่าน
`order-action-set.ts` (อยู่ในเมนู ⋯ ของ `OrderDetailClient.tsx` ตรง ๆ) · `getReceiptView` คืน
`ReceiptView | null` ไม่ใช่ 3-kind union)._

_อัปเดต 2026-08-29: sync ล่วงหน้าตามเอกสาร feature 00060 (แผนการตรวจสอบร้านค้า — Shop Inspection
Plan) ซึ่ง PRD/BRD/DATABASE/API ผ่าน draft รอบสุดท้ายแล้วแต่ **ยังไม่ implement โค้ดจริง** (Hard Rule 11
บังคับ sync เอกสารระบบแม้ก่อนขึ้นโค้ด กันเอกสารค้าง — บทเรียน 00033) เพิ่ม §6.z (โมเดล 6 ตาราง +
คอลัมน์ `User.isInspector`) · §6.1 ER lines · §7.19-7.20 (15 endpoint + คอลัมน์ cron ใหม่ — สร้างหัวข้อ
cron รวมครั้งแรก) · §8.8 (enum 5 ตัว + checkKey 18 คีย์) · §9.8 (บทบาทใหม่ "ผู้ตรวจ") · §10.16
(validation) · §3/§4 (route + NFR ที่เกี่ยวข้อง). **พบความไม่ตรงกันระหว่างเอกสารของ 00060 เอง**
(SRS-00060 ฉบับร่างต้นเทียบกับ DATABASE.md/API.md ฉบับล็อกล่าสุด) — ยึด DATABASE.md/API.md เป็นหลัก
ตามที่ผู้สั่งงานกำหนด และบันทึกจุดขัดแย้งไว้ในเนื้อหาแต่ละหัวข้อ (`operating_evidence.method`,
scope label `PROPERTY` vs `ROOM`, endpoint `PATCH /api/admin/users/[id]/inspector` ที่ไม่อยู่ใน
สัญญาสุดท้าย) — เมื่อ implement จริงต้องยืนยันกับ `prisma/schema.prisma` อีกครั้งแล้วตัดป้าย Draft ออก.

_เอกสาร SRS นี้ sync กับโค้ดจริง ณ 2026-08-08 (feature 00038 — ตอบกลับคอมเมนต์ (Comment Auto-Reply
& Private Reply); เพิ่ม model `CommentReplyLog` + entry เวอร์ชันย่อของ `ShopChannel`/`PageComment`
ครั้งแรก (เฉพาะคอลัมน์ที่ feature 00038 เพิ่ม — ตารางเต็มยังเป็นหนี้จาก feature 00018/00029 ตามเดิม)
+ 3 endpoint ใหม่ (GET/PATCH config นับเป็น 1 endpoint คู่, logs, private-reply) + enum/validation
ที่เกี่ยวข้อง). ก่อนหน้านี้ 2026-08-07 (feature 00035 — Shop Page
Builder ตัวจัดหน้าร้าน; เพิ่ม entry ของ `FacebookPost` แบบย่อครั้งแรก). เมื่อ schema/API/validation
เปลี่ยน ให้อัปเดต section ที่เกี่ยวข้องทันที._
_ลิงก์กลับ: `docs/PRD.md` (product-level)_


## 00095 FR-FA-8 — เงื่อนไขการเริ่มติดตามแบบแถว (2026-11-17)
รายละเอียดฉบับเต็ม: `docs/20 - Features/00095 - Sales Follow Bot/EXT-2026-11-16-final-action.md` ภาคผนวก FR-FA-8 / BR-FA-11
- **Data model:** `SalesFollowBot.conditionMatch` text NOT NULL default `'ALL'` CHECK `IN ('ALL','ANY')` · `SalesFollowBot.conditionRules` jsonb NOT NULL default `'[]'` CHECK array ≤10 · `salesStatuses`/`tagKeys`/`tagMatch` เก็บไว้ไม่ใช้อ่าน (backfill แล้ว) · ถอน CHECK `SalesFollowBot_condition_check` · migration `20261118130000_00095_ext_condition_rules`
- **Enum:** `SalesFollowRun.stopReason` เพิ่ม `CONDITION_UNMATCHED` (แทน `TAG_REMOVED` ที่เลิกส่งออกแต่ยังรับค่าเก่า) · `conditionMatch`: `ALL`·`ANY` · แถว `stage.op`: `is`·`is_not` · แถว `tag.op`: `has_any`·`has_all`·`has_none`
- **Validation (Valibot `CreateBotSchema`/`UpdateBotSchema`):** `conditionMatch? (default ALL)` · `rules` (POST default `[]` → `NO_CONDITION`) แถว 1..10 · ค่า 1..20 ต่อแถว (`RULES_COUNT` · `RULE_VALUES`+`ruleIndex`) · ต้องมีแถวจำกัดวง (`RULES_TOO_BROAD`) · ชื่อแท็กที่ร้านไม่มี = `TAG_NOT_FOUND`
- **API:** `POST/PATCH …/bots` รับ `conditionMatch`, `rules` แทน `salesStatuses/tags/tagMatch` · `BotDto` คืน `conditionMatch`, `rules[]` (แถวแท็ก `values:[{key,name,missing}]`)
- **UI โหมดง่าย/ขั้นสูง (2026-11-17 · UI เท่านั้น ไม่แตะ data model/API/enum):** ฟอร์มบอทมี 2 โหมดต่อเงื่อนไขเดียวกัน — **ง่าย** = "เริ่มติดตามเมื่อสถานะการขายเป็น …" (ช่องเดียว) + "หยุดเมื่อห้องมีแท็ก …" (ในการ์ดหยุดติดตาม) · **ขั้นสูง** = ตัวสร้างกฎแถวเดิมทั้งหมด. ตัวแปลง `src/lib/sales-follow-bot/ui.ts::toSimpleConditions/fromSimpleConditions`: แทนแบบง่ายได้เมื่อ `conditionMatch='ALL'` และกฎมีแค่ ≤1 แถว `stage·is` + ≤1 แถว `tag·has_none` → `{stages = values ของแถว stage, stopTags = values ของแถว tag}` ; นอกนั้น (`ANY` · `has_any` · `has_all` · `is_not` · แถวซ้ำชนิดเดียวกัน) = ขั้นสูงเท่านั้น. กลับเป็นกฎ: `conditionMatch='ALL'` + แถว `stage·is` (ถ้า stages ไม่ว่าง) + แถว `tag·has_none` (ถ้า stopTags ไม่ว่าง). payload บันทึกไม่เปลี่ยนเมื่อผู้ใช้ไม่แก้เงื่อนไข · ไม่เลือกสถานะเลยในโหมดง่าย = `NO_CONDITION` ตามกฎเดิม
