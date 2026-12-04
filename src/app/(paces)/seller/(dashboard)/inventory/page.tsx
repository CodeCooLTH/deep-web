/**
 * InventoryPage — S-16 (feature 00009 Deep Stock Pro), extend เป็น 2-package gate (BASIC/PRO)
 *
 * Base เดิม (S-12, feature 00003): docs/20 - Features/00003 - Inventory Add-on/SDS.md §5.1
 * Base ส่วนขยาย (S-16, feature 00009): docs/20 - Features/00009 - Deep Stock Pro/SDS.md §3.2
 *   call-site sync + UX-Design-Spec.md ส่วน S-16 (4 states)
 * ประกอบจาก component ที่ source มาจาก theme แล้ว:
 *   - PackageSelector (S-15) — แทน InventoryGate สำหรับ NOT_SUBSCRIBED/LOCKED (Base: pricing/page.tsx)
 *   - UpgradeToProCard (S-16 ใหม่ — Base: AdvanceWarningBanner.tsx โครงการ์ด + SubscribeButton.tsx confirm)
 *   - AdvanceWarningBanner (Base: WalletCard.tsx low-balance chip ขยายเป็น banner)
 *   - InventoryManagementTable (Base: theme/paces/Admin/TS/.../product-stocks/components/ProductStockTable.tsx +
 *     src/app/(paces)/seller/(dashboard)/wallet/components/WalletTransactionTable.tsx)
 *   - CsvImportModal (S-18, committed แล้ว) — เปิดจากปุ่ม "นำเข้า CSV" ใน PRO section
 * "no-shop" card: pattern เดียวกับ src/app/(paces)/seller/(fullscreen)/products/new-v2/page.tsx:40-60
 * page shell (session guard + PageBreadcrumb): pattern เดียวกับ .../wallet/page.tsx
 *
 * TFR-007 (gate ไม่ leak data): เมื่อ status !== 'ACTIVE' — return ก่อนถึง Promise.all
 * ด้านล่างเสมอ ไม่มี query stock/product เพิ่มเติมใด ๆ ในสาขานี้
 *
 * InventoryGate.tsx (S-12 เดิม) — deleted (spec Open Q1: dead-code, แทนที่ด้วย PackageSelector
 * เต็มรูปแล้ว ไม่มี import ที่อื่นเหลือ นอกจาก page.tsx นี้ที่แก้ไปแล้ว)
 */

import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { RawIcon as IconifyIcon } from '@/components/wrappers/Icon'
import type { Metadata } from 'next'
import { authOptions } from '@/lib/auth'
import { shouldHidePaidFeatures, shouldHidePayments } from '@/lib/app-shell-server'
import { requireActiveShop } from '@/lib/shop-context'
import { prisma } from '@/lib/prisma'
import { isShopOwnerRole } from '@/lib/shop-owner'
import { getBalance } from '@/services/wallet.service'
import {
  getEntitlementInfo,
  shouldWarnAdvance,
} from '@/services/inventory-entitlement.service'
import {
  PACKAGE_PRICE,
  PACKAGE_LABEL_TH,
  type EntitlementStatus,
  type InventoryPackage,
} from '@/lib/inventory-addon'
import { formatDateTime } from '@/lib/format-date'
import PageBreadcrumb from '@/components/PageBreadcrumb'
import Icon from '@/components/wrappers/Icon'
import PackageSelector from './components/PackageSelector'
import UpgradeToProCard from './components/UpgradeToProCard'
import AdvanceWarningBanner from './components/AdvanceWarningBanner'
import InventoryManagementTable, {
  type InventoryProductRow,
} from './components/InventoryManagementTable'
import InventoryProTools from './components/InventoryProTools'
import { gatePage } from '@/lib/shop-capability'
import { viewerRolesOf } from '@/lib/viewer-roles'
import NoPermissionCard from '@/app/(paces)/seller/(dashboard)/_shared/NoPermissionCard'

export const metadata: Metadata = { title: 'จัดการสต็อก' }

export default async function InventoryPage() {
  const session = await getServerSession(authOptions)
  // 00071 P3 (P2): บทบาทที่ไม่มีสิทธิ์เห็นการ์ดบอกเหตุผล ไม่ใช่หน้าว่าง/404 เงียบ — ตัดก่อน query ข้อมูลของหน้า
  const gate = await gatePage(session, 'P2')
  if (!gate.ok && gate.reason === 'FORBIDDEN_ROLE') {
    return (
      <>
        <PageBreadcrumb title="จัดการสต็อก" />
        <NoPermissionCard capability="P2" viewerRoles={await viewerRolesOf(session)} />
      </>
    )
  }
  const user = (session as any)?.user
  if (!user) redirect('/auth/sign-in')

  // entitlement ผูก active shop.id (Personal หรือ Business ตาม session.activeShopId)
  let shop: { id: string } | null = null
  let isOwner = false
  try {
    const active = await requireActiveShop(session as unknown as { user: { id: string; activeShopId?: string | null } })
    shop = active?.shop ?? null
    isOwner = active ? isShopOwnerRole(active.role, active.roles) : false
  } catch {
    shop = null
  }

  if (!shop) {
    // ไม่มีร้าน — pattern เดียวกับ products/new-v2/page.tsx:40-60
    return (
      <div className="card mx-auto max-w-2xl rounded-xl p-10 text-center">
        <IconifyIcon
          icon="tabler:building-store"
          width={64}
          height={64}
          className="text-warning mx-auto mb-4"
        />
        <h2 className="text-dark mb-2 text-xl font-bold">ยังไม่มีร้านค้า</h2>
        <p className="text-default-400 mb-6">เปิดร้านก่อนนะคะ ถึงจะจัดการสต็อกได้</p>
        <Link
          href="/shop"
          className="btn bg-primary hover:bg-primary-hover inline-flex items-center gap-2 px-6 py-3 font-semibold text-white"
        >
          <IconifyIcon icon="tabler:plus" width={18} height={18} />
          เปิดร้าน
        </Link>
      </div>
    )
  }

  // fail-closed (TFR-007) — error ใด ๆ ระหว่าง resolve entitlement ถือว่า NOT_SUBSCRIBED
  // (SDS §3.2 — ใช้ getEntitlementInfo แทน getEntitlementStatus เดิม เพื่อได้ package ในควอรี่เดียว
  // สำหรับ branch ACTIVE ด้านล่าง; branch นี้ (NOT_SUBSCRIBED/LOCKED) ไม่ต้องใช้ package)
  let status: EntitlementStatus = 'NOT_SUBSCRIBED'
  try {
    status = (await getEntitlementInfo(shop.id)).status
  } catch {
    status = 'NOT_SUBSCRIBED'
  }

  /**
   * 🛑 เปิดจากในแอป iOS + ยังไม่ได้สมัคร = ห้ามเข้า (App Store Guideline 3.1.1)
   *
   * สาขา `status !== 'ACTIVE'` ด้านล่างเรนเดอร์ PackageSelector ซึ่งเป็นหน้าเลือก/สมัครแพ็กเกจ
   * พร้อมราคา = ช่องทางจ่ายเงินเต็มตัว จึงต้องตัดก่อนถึงตรงนั้น
   *
   * 🛑 **แก้ 2026-09-01 (feature 00064)** — เดิมบรรทัดล่างเขียนว่า ร้านที่สมัครแล้ว (ACTIVE)
   * ยังใช้หน้านี้ได้ครบ โดยให้เหตุผลว่า Apple ห้าม "ขายในแอป" ไม่ได้ห้าม "ใช้ของที่ซื้อไปแล้ว"
   * — ถูกตามข้อ 3.1.1 แต่ **ขัดข้อ 3.1.3(b)** ซึ่งยอมให้ใช้ของที่ซื้อจากที่อื่นได้
   * *ก็ต่อเมื่อของชิ้นนั้นมีขายเป็น IAP ในแอปด้วย*
   *
   * user เคาะ 2026-09-01: ขาย IAP เฉพาะ Business Package · **ไม่ขาย Deep Stock**
   * (สิทธิ์เป็น "ต่อร้าน" แต่ Apple ขาย auto-renewable ได้ใบเดียวต่อ Apple ID)
   * ⇒ เมื่อไม่ขาย ก็เปิดให้ใช้ในแอปไม่ได้ ต้องปิดทั้งหน้าไม่ว่าสถานะไหน
   *
   * คนกลุ่มนี้ยังใช้ได้เต็มบนเว็บ — นับบน prod 2026-09-01 **ยังไม่มีใครสมัครเลยสักราย**
   */
  const hidePayments = await shouldHidePayments()
  if (status !== 'ACTIVE' && hidePayments) redirect('/dashboard')
  if (await shouldHidePaidFeatures()) redirect('/dashboard')

  if (status !== 'ACTIVE') {
    // ⚠️ TFR-007 — ห้าม query stock/product เพิ่มเติมในสาขานี้ (gate ไม่ leak data)
    let lockedAt: string | null = null
    if (status === 'LOCKED') {
      try {
        const row = await prisma.inventoryEntitlement.findUnique({
          where: { shopId: shop.id },
          select: { lockedAt: true },
        })
        lockedAt = row?.lockedAt ? formatDateTime(row.lockedAt) : null
      } catch {
        lockedAt = null
      }
    }
    // S-15/S-16: PackageSelector แทน InventoryGate เดิม — mode ผูกกับ status
    // (NOT_SUBSCRIBED → subscribe, LOCKED → reactivate + banner ในตัว component เอง)
    return (
      <>
        <PageBreadcrumb title="จัดการสต็อก" trail={[{ label: 'การขาย' }]} />
        <PackageSelector mode={status === 'LOCKED' ? 'reactivate' : 'subscribe'} lockedAt={lockedAt} />
      </>
    )
  }

  // ACTIVE — โหลด entitlement (สำหรับ warn banner + package) + balance + รายการสินค้า PHYSICAL พร้อมกัน
  // SDS §3.2 call-site: select เพิ่ม package: true
  const [entitlement, balance, products] = await Promise.all([
    prisma.inventoryEntitlement.findUnique({
      where: { shopId: shop.id },
      select: { status: true, package: true, nextRenewalAt: true },
    }),
    // 00071 F3: ผู้ไม่ใช่เจ้าของไม่อ่านยอดกระเป๋าเลย (ไม่ใช่อ่านแล้วซ่อน)
    isOwner ? getBalance(shop.id).catch(() => 0) : Promise.resolve(null),
    prisma.product.findMany({
      where: { shopId: shop.id, type: 'PHYSICAL', isActive: true },
      select: { id: true, name: true, images: true, stockQty: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    }),
  ])

  // fail-closed เพิ่มเติม — ถ้า package หาย (ไม่ควรเกิดเพราะ ACTIVE row ต้องมี package เสมอ) ถือเป็น BASIC
  const activePackage: InventoryPackage = (entitlement?.package as InventoryPackage) ?? 'BASIC'
  const isPro = activePackage === 'PRO'

  // SDS §3.2 call-site: shouldWarnAdvance({status, package, nextRenewalAt}, balance)
  const warn = balance != null && shouldWarnAdvance(
    entitlement
      ? { status: entitlement.status as EntitlementStatus, package: activePackage, nextRenewalAt: entitlement.nextRenewalAt }
      : null,
    balance,
  )

  // serialize ก่อนข้าม RSC boundary — Date→ISO string (ตารางจัดรูปเอง), images(Json)→image (string|null)
  const rows: InventoryProductRow[] = products.map((p) => ({
    id: p.id,
    name: p.name,
    image: Array.isArray(p.images) && p.images.length > 0 ? (p.images[0] as string) : null,
    stockQty: p.stockQty,
    // ISO ดิบ — ตารางต้องเรียงจากค่านี้ (ข้อความ วัน-เดือน-ปี เรียงเป็นสตริงไม่ได้) แล้วค่อยจัดรูปตอนแสดง
    updatedAt: p.updatedAt.toISOString(),
  }))

  return (
    <>
      <PageBreadcrumb title="จัดการสต็อก" trail={[{ label: 'การขาย' }]} />

      {/* badge แพ็กเกจปัจจุบัน — Base markup: admin/(dashboard)/topups/[id]/page.tsx:253-258
          (badge span ใน card-header pattern) ปรับมาแปะเดี่ยวใต้ breadcrumb แทนใน card-header
          เพราะหน้านี้ไม่มี card-header ครอบทั้งหน้า */}
      <div className="mb-4 flex items-center gap-2">
        <span
          className={`badge inline-flex items-center gap-1 ${
            // Pro badge ใช้ warning token แทน gold (Paces ไม่มี gold token) — UX-Design-Spec.md
            // §Design Decision #5 + S-16: bg-warning/15 text-warning + icon crown
            isPro ? 'bg-warning/15 text-warning' : 'bg-primary/15 text-primary'
          }`}
        >
          {isPro && <Icon icon="crown" className="size-3.5" aria-hidden="true" />}
          {PACKAGE_LABEL_TH[activePackage]}
        </span>
      </div>

      {/* แถบเตือน "ยอดเงินไม่พอตัดรอบหน้า" — ในแอป iOS ซ่อน เพราะเนื้อหาคือการบอกให้ไปเติมเงิน */}
      {balance != null && warn && entitlement && !hidePayments && (
        <AdvanceWarningBanner
          nextRenewalAt={formatDateTime(entitlement.nextRenewalAt)}
          shortfall={PACKAGE_PRICE[activePackage] - balance}
        />
      )}

      {/* BASIC ACTIVE → การ์ดโปรโมทอัพเกรด / PRO ACTIVE → เครื่องมือ Pro (CSV export/import) */}
      {/* การ์ดชวนอัปเกรดเป็น Pro — ในแอป iOS ซ่อน (เป็นคำเชิญให้ซื้อตรง ๆ) */}
      {!isPro && !hidePayments && <UpgradeToProCard />}
      {isPro && <InventoryProTools />}

      <InventoryManagementTable products={rows} isPro={isPro} />
    </>
  )
}
