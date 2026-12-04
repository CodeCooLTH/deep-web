/**
 * OrderCard — mobile/tablet order card (v11 redesign 2026-07-06: อ่านง่าย + scan เร็ว)
 *
 * v11 (2026-07-06 — spec docs/superpowers/specs/2026-07-06-seller-order-card-redesign-design.*):
 *  - แถบสีซ้ายการ์ดตามสถานะ (border-s-3 border-{semantic}) — กวาดตาแยกออเดอร์ด้วยสี
 *  - หัว: ซ้าย = อวตาร(size-9)+ชื่อลูกค้า(หนา)+verified · ขวา(stack) = #ID(เทาเล็ก) เหนือ status badge
 *  - meta ใต้ชื่อ = โลโก้ช่องทางสีจริง(FB/LINE self-host)+ชื่อ · icon+ป้ายวิธีชำระ (แทนเบอร์โทร — เบอร์อยู่หน้า detail)
 *  - item row: ตัด label ประเภท "สินค้า" ออก (expand หลายรายการคงเดิม)
 *  - footer: ฿ยอดรวม(หนา) + เวลาย่อ relative ("วันนี้ 16:07") · ปุ่ม action ย้ายไป icon-only ใน OrderActions
 *  - payment ย้ายจาก footer → meta row; badge ใช้ .badge rounded-full (ลด arbitrary)
 *
 * Base: theme/paces/Admin/TS/src/assets/css/custom/_card.css (card + border-dashed + left accent)
 *       theme/paces/Admin/TS/src/app/(admin)/ui/cards/page.tsx (CardColoredBorder — border-s accent)
 *       theme/paces/Admin/TS/src/app/(admin)/apps/ecommerce/(orders)/order-details/components/OrderSummary.tsx (item row)
 */

'use client'

import { RawIcon as Icon } from '@/components/wrappers/Icon'
import Link from 'next/link'
import { formatDateTH, formatDayMonthTimeTH, formatRelativeDayTime } from '@/lib/format-date'
import { APPOINTMENT_STAGE_META } from '@/lib/appointment-stage'
import { cn } from '@/utils/helpers'
import { formatOrderNo } from '@/lib/order-no'
import type { OrderVocab } from '@/lib/seller-menu'
import { useEffect, useRef, useState } from 'react'
import HighlightText from './HighlightText'
import AssigneeWhoLine from '@/components/safepay/appointment-board/AssigneeWhoLine'
import {
  PAYMENT_ICONS,
  PAYMENT_LABELS,
  SALES_CHANNEL_ICONS,
  SALES_CHANNEL_LABELS,
  type OrderRow,
} from './data'
import { SALES_CHANNEL_LOGO } from '@/lib/sales-channel-logo'
import BuyerAvatar from './BuyerAvatar'
import AdThumb from '@/components/safepay/AdThumb'
import { adDisplayName } from '@/lib/ad-attribution'
import { useT } from '@/i18n/LocaleProvider'
import MiniShipmentTimeline from './MiniShipmentTimeline'
import OrderActions from './OrderActions'
import { courierInitials, courierLogoUrl } from '@/lib/iship/courier'
import { shipmentSourceLabel } from '@/lib/shipping/provider'
import { ORDER_STATUS_TONE_BORDER } from '@/lib/order-display'
import { resolveOrderStatusBadge } from '@/lib/order-stage'

import { formatBaht } from '@/lib/format-money'
// ── status badge — อ่านจาก SSOT ตัวเดียวกับตารางเดสก์ท็อปและหน้ารายละเอียด (lib/order-display.ts)
//    เดิมประกาศเองที่นี่ ทำให้ CANCELLED เป็นเทา (bg-default-100) ขณะที่ตารางเป็นแดง ทั้งที่
//    DESIGN.md กำหนด Error Coral ให้ "ยกเลิก" ตรงตัว — และได้ text-{semantic}-ink ที่ผ่าน AA มาด้วย
// ── แถบสีซ้ายการ์ดตามสถานะ — pattern เดียวกับ theme "card border-{color} border-s-3"
//    (.card ไม่มี border เอง มีแต่ shadow → border-{color} ให้สี, border-s-3 ให้เฉพาะซ้ายกว้าง 3px)
//    Base: theme/paces/Admin/TS/src/app/(admin)/ui/cards/page.tsx (`card border-primary border-s-3`)
//
//    2026-08-06: เลิกคีย์ตาม status แล้วคีย์ตาม tone ที่ป้ายคืนมา — ตั้งแต่ป้ายเริ่มรวม
//    สถานะพัสดุเข้ามาด้วย ใบ COD ที่ส่งถึงแล้วจะได้ป้ายเหลือง "รอเงิน COD" ถ้าแถบยังคีย์
//    ตาม status=SHIPPED มันจะฟ้า = การ์ดใบเดียวมีสองสีที่ขัดกันเอง

// ── โลโก้ช่องทางสีจริง — SSOT: lib/sales-channel-logo (เดิมประกาศซ้ำที่นี่กับ OrderSourceLogo) ──
const CHANNEL_LOGO = SALES_CHANNEL_LOGO

// ช่องทางการขาย: รูปเพจที่ทักมา(ถ้ารู้) → โลโก้สีแพลตฟอร์ม → tabler mono icon
// (รูปเพจ: user สั่ง 2026-08-06 "mobile ด้วย" — sourceLogoUrl มาจาก page.tsx)
function ChannelBadge({ channel, pageLogoUrl }: { channel: string; pageLogoUrl?: string | null }) {
  // แยก failed ราย src — รูปเพจโหลดพัง (URL ของ Meta หมดอายุได้) ต้องตกไปโลโก้แพลตฟอร์มต่อ
  // ไม่ใช่ข้ามไป icon เลย
  const [pageFailed, setPageFailed] = useState(false)
  const [platformFailed, setPlatformFailed] = useState(false)
  const label = SALES_CHANNEL_LABELS[channel] ?? channel
  const pageSrc = !pageFailed && pageLogoUrl ? pageLogoUrl : null
  const logo = pageSrc ?? (!platformFailed ? CHANNEL_LOGO[channel] : undefined)
  if (logo) {
    return (
      <span className="inline-flex items-center gap-1 text-default-700">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logo}
          alt=""
          className={pageSrc ? 'size-3.5 rounded-full object-cover' : 'size-3.5 rounded-sm'}
          onError={() => (pageSrc ? setPageFailed(true) : setPlatformFailed(true))}
        />
        {label}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 text-default-700">
      <Icon icon={`tabler:${SALES_CHANNEL_ICONS[channel] ?? 'world'}`} className="size-3.5 text-default-400" />
      {label}
    </span>
  )
}

// รูปสินค้า + fallback placeholder
function ProductImage({ src, alt }: { src?: string; alt: string }) {
  const fallbackRef = useRef(false)
  const [failed, setFailed] = useState(false)
  if (!src || failed || fallbackRef.current) {
    return (
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-default-200 bg-default-100 text-default-400">
        <Icon icon="solar:box-bold-duotone" className="text-lg" />
      </span>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      className="size-10 shrink-0 rounded-lg border border-default-200 bg-default-100 object-cover"
      onError={() => {
        fallbackRef.current = true
        setFailed(true)
      }}
    />
  )
}

interface OrderCardProps {
  order: OrderRow
  onCancelRequest: (token: string) => void
  /** คลังคำผันตามประเภทกิจการ (feature 00030) — ส่งต่อมาจาก OrdersList */
  vocab: OrderVocab
  /** คำค้นที่กำลังใช้อยู่ (feature 00058) — undefined = ไม่ได้กำลังค้นหา ไม่มีอะไรถูกเน้น */
  searchQuery?: string
  /** ใบนี้ตรง "เต็มค่า" ของตัวระบุเฉพาะ — ถูกยกขึ้นบนสุด จึงต้องมีสัญญาณบอกว่าทำไม */
  isExactSearchMatch?: boolean
  /** สินค้าชิ้นที่ตรงคำค้น — ใช้ตัดสินว่าต้องกางรายการที่ยุบไว้ไหม */
  matchedItemIndexes?: number[]
  /** คำของร้านบริการ (ส่งเฉพาะ SERVICE_QUEUE) — ส่งต่อจาก OrdersList ลง QR/SMS · ไม่ส่ง = คำเดิม */
  serviceVocab?: { noun: string; buyerNoun: string }
  /**
   * false (ค่าตั้งต้น) = ผู้ดูระดับเงิน NONE (ช่าง) — ไม่มี ฿ราคา/ยอดรวม/วิธีชำระ, ป้ายสถานะไม่อ่านแกนเงิน,
   * ไม่มีปุ่ม action (00071 P3 · S-15) · ผู้เรียกที่ลืมส่ง = ปิดเงิน ไม่ใช่เปิด
   */
  showMoney?: boolean
}

export default function OrderCard({
  order,
  onCancelRequest,
  vocab,
  searchQuery,
  isExactSearchMatch = false,
  matchedItemIndexes,
  serviceVocab,
  showMoney = false,
}: OrderCardProps) {
  const t = useT()
  const [expanded, setExpanded] = useState(false)

  /**
   * ตรงกับสินค้าที่ถูกยุบซ่อนไว้ → กางให้ (feature 00058)
   *
   * 🛑 ทางเดียว: บังคับ "เปิด" เท่านั้น ไม่มีทางบังคับ "ปิด" — ผู้ใช้ที่กดย่อเองแล้วต้องย่อได้จริง
   * ถ้าเขียนเป็น `setExpanded(shouldOpen)` ปุ่มย่อจะกดไม่ลงตราบใดที่คำค้นยังอยู่
   * (คลาสเดียวกับ `docs/conventions/measurement-must-not-decide-what-it-measures.md`:
   * อย่าให้ผลลัพธ์ที่ effect เป็นคนตั้ง ย้อนกลับมาเป็นเงื่อนไขของ effect นั้นเอง)
   *
   * dep เป็นสตริง ไม่ใช่ตัว array — `matchedItemIndexes` เป็น array ใหม่ทุกครั้งที่ผลค้นหา
   * คำนวณใหม่ ใส่ทั้งก้อนลง deps จะยิงซ้ำทุก render (`hook-return-identity-in-deps.md`)
   */
  const hiddenMatchKey = (matchedItemIndexes ?? []).filter((i) => i > 0).join(',')
  useEffect(() => {
    if (hiddenMatchKey) setExpanded(true)
  }, [hiddenMatchKey])

  // เลขคำสั่งซื้อ DP… (user 2026-07-25) — derive จาก publicToken+createdAt (ตรงกับ orderNo ใน DB)
  const displayId = formatOrderNo(order.publicToken, order.createdAtISO)
  const isVerifiedBuyer = Boolean(order.buyerUsername)

  const itemCount = order.items.length
  const visibleItems = expanded ? order.items : order.items.slice(0, 1)

  /* ป้ายสถานะ — ร้านบริการ: ป้ายชุดเดียว (feature 00073 · service-status.ts) ที่ server derive มาแล้ว
     `order.serviceStatus` มีค่าเฉพาะร้านบริการ ⇒ ไม่ต้องเช็ค vertical ซ้ำที่นี่ และร้านอื่นไม่มีทางเปลี่ยนป้าย
     (ยอดค้างในป้ายใส่มาเฉพาะผู้เห็นเงิน — คิดที่ server) */
  const statusCfg = order.serviceStatus
    ? order.serviceStatus
    : // ส่ง carrierStatus ด้วย เพื่อให้กอง PROBLEM แยกได้ว่า "ยังติดปัญหา" หรือ "เคยมีปัญหา ส่งใหม่"
      // — ในการ์ดใบเดียวกันมีแถบไทม์ไลน์ที่พูดความจริงสด ๆ อยู่ข้างล่าง ต้องไม่ขัดกันเอง
      resolveOrderStatusBadge(order.status, order.shippingStage, order.shipment?.carrierStatus ?? null)
  const strip = ORDER_STATUS_TONE_BORDER[statusCfg.tone] ?? 'border-default-300'
  // sourceChannel ผูกกับ sourceLogoUrl แหล่งเดียวกัน (ไม่ใช่ salesChannel ดิบ) — ผสมกันจะได้รูป
  // ช่องทางหนึ่งคู่กับ badge อีกช่องทางหนึ่ง (2026-08-10)
  const channel = order.sourceChannel ?? order.salesChannel
  const hasChannel = Boolean(channel && SALES_CHANNEL_LABELS[channel])
  // null = ยังไม่มีไฟล์โลโก้ของขนส่งเจ้านี้ → ตกไปใช้ตัวย่อ (ดู lib/iship/courier.ts)
  const courierLogo = courierLogoUrl(order.shipment?.courierCode, order.shipment?.courierName)
  const hasPayment = showMoney && Boolean(order.paymentMethod)
  /**
   * เบอร์ลูกค้า (D-13, 2026-08-24) — การ์ดนี้เคยมีเบอร์แล้วถูกถอดออกตอน v11 เพื่อเอาช่องทาง
   * กับวิธีชำระมาแทน ผลคือฝั่งมือถือเป็นจอเดียวในระบบที่ผู้ขายมองไม่เห็นเบอร์ลูกค้าตัวเองเลย
   * เอากลับมาเป็น "สมาชิกในแถว meta" ที่เบาที่สุด — ห้ามยกน้ำหนักขึ้นจนแข่งกับชื่อลูกค้า
   */
  const hasPhone = Boolean(order.buyerPhone)

  return (
    /* ring บาง ๆ = สัญญาณเดียวที่บอกว่า "ใบนี้ถูกยกขึ้นบนสุดเพราะตรงเต็มค่า" (feature 00058)
       ไม่ใช้ badge ข้อความเพิ่ม เพราะการ์ดนี้มีป้ายอยู่แล้ว 3-4 ตัว และตัวไฮไลต์ในเนื้อหา
       ก็เป็นหลักฐานในตัวอยู่แล้ว — แต่ปล่อยให้ลำดับเปลี่ยนเงียบ ๆ ผู้ใช้จะอ่านว่าแอปมีบั๊ก */
    <div className={cn('card border-s-3', strip, isExactSearchMatch && 'ring-1 ring-primary/30')}>
      {/* ── กดที่การ์ด = เปิดหน้ารายละเอียด (user สั่ง 2026-08-04) ──────────────────
          ใช้ "stretched link" คือ <a> โปร่งใสทับทั้งการ์ด ไม่ใช่ห่อทั้งการ์ดด้วย <a>
          เพราะในการ์ดมีปุ่มจริงอยู่ (ดูเพิ่มเติม / SMS / QR / คัดลอก / ⋮) ซึ่ง HTML ห้ามซ้อนใน <a>
          และไม่ใช้ onClick+router.push เพราะจะเสีย href จริง — กดค้างเพื่อเปิดแท็บใหม่/คัดลอกลิงก์
          และการโฟกัสด้วยคีย์บอร์ดจะหายไปทั้งหมด
          .card มี position:relative อยู่แล้ว (assets/css/custom/_card.css) จึงไม่ต้องเติม
          ปุ่มที่ต้องกดได้ต้องถูกยกขึ้นเหนือแผ่นนี้ด้วย relative z-10 (ดูจุดที่กำกับไว้ข้างล่าง) */}
      <Link
        href={`/orders/${order.publicToken}`}
        aria-label={`ดูรายละเอียด${vocab.noun} ${displayId}`}
        className="absolute inset-0 rounded transition-colors active:bg-default-500/10"
      />

      <div className="card-body !py-3 !px-4">

        {/* ── หัว: ซ้าย = อวตาร+ชื่อ(+meta) · ขวา = #ID + status badge (stack) ── */}
        <div className="flex items-start justify-between gap-3">
          {/* ซ้าย */}
          <div className="flex min-w-0 items-center gap-2.5">
            <BuyerAvatar src={order.buyerAvatar} name={order.buyerName ?? 'ลูกค้า'} className="size-9" />
            <div className="min-w-0">
              <p className="flex min-w-0 items-center gap-1 text-sm font-bold text-default-900">
                {isVerifiedBuyer && (
                  <Icon icon="solar:verified-check-bold-duotone" className="shrink-0 text-base text-primary" />
                )}
                <span className="truncate">
                  <HighlightText text={order.buyerName ?? 'ลูกค้า'} query={searchQuery} />
                </span>
              </p>
              {/* บรรทัดรอง: ชื่อบัญชีของลูกค้าที่ล็อกอินแล้ว — ชื่อหลักข้างบนเป็นชื่อที่ร้านกรอกเสมอ
                  (มติ user 2026-10-04 · null = ไม่มีบัญชี/ชื่อซ้ำ/ชื่อที่ระบบตั้งให้ — ดู lib/buyer-name.ts) */}
              {order.buyerAccountLabel && (
                <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-default-700">
                  <Icon icon="tabler:user" className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="truncate">
                    <span className="sr-only">บัญชีลูกค้า: </span>
                    <HighlightText text={order.buyerAccountLabel} query={searchQuery} />
                  </span>
                </p>
              )}
              {/* meta: ช่องทาง(โลโก้สี) · วิธีชำระ · เบอร์โทร */}
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-default-500">
                {hasChannel && (
                  <ChannelBadge
                    channel={channel as string}
                    pageLogoUrl={order.sourceLogoUrl ?? null}
                  />
                )}
                {hasChannel && hasPayment && <span className="text-default-300">·</span>}
                {hasPayment && (
                  <span className="inline-flex items-center gap-1">
                    <Icon icon={`tabler:${PAYMENT_ICONS[order.paymentMethod as string] ?? 'wallet'}`} className="size-3.5 text-default-400" />
                    {PAYMENT_LABELS[order.paymentMethod as string] ?? order.paymentMethod}
                  </span>
                )}
                {(hasChannel || hasPayment) && hasPhone && <span className="text-default-300">·</span>}
                {hasPhone && (
                  /* tabular-nums: ตัวเลขต้องเรียงคอลัมน์เวลาไล่สายตาหลายการ์ด
                     ไม่ทำเป็นลิงก์ tel: — การ์ดมีแผ่นลิงก์ทับทั้งใบอยู่แล้ว ถ้าจะให้กดโทรได้
                     ต้องยก z-index เฉพาะจุด แล้วผู้ใช้จะเดาไม่ออกว่าแตะตรงไหนได้อะไร
                     (ปุ่มโทรจริงอยู่ในหน้ารายละเอียดและใน ⋮ อยู่แล้ว) */
                  <span className="tabular-nums">
                    <HighlightText text={order.buyerPhone as string} query={searchQuery} />
                  </span>
                )}
                {order.isFromAuction && (
                  <>
                    {(hasChannel || hasPayment || hasPhone) && <span className="text-default-300">·</span>}
                    <span className="badge bg-warning/15 text-warning inline-flex items-center gap-0.5" title="จากการประมูล">
                      <Icon icon="tabler:gavel" className="size-3" />
                      ประมูล
                    </span>
                  </>
                )}
              </div>
              {/* 00086 P3 (FR-008) — ผู้รับผิดชอบ · มีคีย์เฉพาะร้านบริการ (undefined = ร้านอื่น ไม่มีบรรทัดนี้) */}
              {order.assigneeName !== undefined && (
                <AssigneeWhoLine name={order.assigneeName} className="mt-0.5" />
              )}
            </div>
          </div>

          {/* ขวา: #ID เทาเล็ก(+badge นัดรับ) เหนือ status badge */}
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="flex items-center gap-1">
              {/* ห้าม font-mono: Anuphan ไม่มี glyph mono → fallback Courier ผิดธีม (HR feedback) */}
              <span className="text-2xs font-semibold text-default-500">
                <HighlightText text={displayId} query={searchQuery} />
              </span>
              {/* "นัดรับ" (feature 00062 U18) — คนละ badge กับ status ข้างล่าง: status ตอบว่า
                  ออเดอร์นี้ถึงขั้นไหน ส่วนตัวนี้ตอบว่า "วิธีส่งมอบ" ซึ่งไม่เปลี่ยนตามสถานะเลย
                  primary tone เดียวกับ FULFILLMENT_BADGE_CLS.PICKUP ในตารางเดสก์ท็อป (HR16) */}
              {order.pickupStage && (
                <span className="badge bg-primary/15 text-primary-ink inline-flex items-center gap-0.5 rounded-full">
                  <Icon icon="tabler:building-store" className="size-3" aria-hidden="true" />
                  นัดรับ
                </span>
              )}
            </span>
            {/* icon มาจาก SSOT เดียวกับตารางเดสก์ท็อป — ป้ายใบเดียวกันต้องหน้าตาเหมือนกันทุกจอ
                (ไฟล์นี้ import Icon จาก @iconify/react ตรง ๆ ไม่ผ่าน wrapper จึงต้องเติม tabler: เอง) */}
            <span className={`badge rounded-full ${statusCfg.cls}`}>
              <Icon icon={`tabler:${statusCfg.icon}`} aria-hidden="true" />
              {statusCfg.label}
            </span>
          </div>
        </div>

        {/* 00091 — แอดที่มา: แถวเต็มกว้างใต้บล็อกหัว (คอลัมน์ซ้าย 390px เหลือ ~168px ใส่ในแถว meta ไม่พอ)
            ข้อความล้วน ไม่ใส่ relative z-10 — แตะ = ไปหน้ารายละเอียดซึ่งมีชื่อเต็ม · ไม่มีแอด = ไม่ render */}
        {order.ad && (
          <div className="bg-default-100 text-default-700 mt-2 flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-xs">
            <AdThumb photoFileId={order.ad.adPhotoFileId} className="size-7 rounded" />
            <div className="min-w-0">
              <p className="text-default-600 flex items-center gap-1 text-2xs">
                <Icon icon="tabler:speakerphone" className="size-3" aria-hidden="true" />
                {t.adAttribution.fromAd}
              </p>
              <p className="text-default-900 line-clamp-2 break-words font-medium">
                {adDisplayName(order.ad.adTitle, order.ad.adId, t.inbox.contextBar.adIdFallback)}
              </p>
            </div>
          </div>
        )}

        {/* ── item: thumb + ชื่อ + qty/ราคา, dashed divider — expand เดิมยังอยู่ ── */}
        <div className="mt-2.5 border-t border-dashed border-default-200 pt-2.5">
          <div className="divide-y divide-dashed divide-default-200">
            {/* items-start ไม่ใช่ items-center — ราคา/จำนวนเป็นคอลัมน์ขวาแยก (ต่างจากตาราง
                เดสก์ท็อปที่ราคาซ้อนใต้ชื่อ) พอชื่อยาวหลายบรรทัด center จะดันรูปย่อกับบล็อก
                ราคาให้ลอยกลางจนหลุดแนว */}
            {visibleItems.map((item) => (
              <div key={item.id} className="flex items-start gap-2.5 py-2 first:pt-0">
                <ProductImage src={item.imageUrl ?? undefined} alt={item.name} />
                <div className="min-w-0 flex-1">
                  {/* ห้าม line-clamp/truncate ที่ชื่อสินค้า (user สั่ง 2026-08-08: "ห้าม ... เด็ดขาด
                  ต้องแสดงเต็มเสมอ ถ้ายาวก็ขึ้นบรรทัดใหม่") — ชื่อที่ถูกตัดทำให้แยกสินค้า
                  ที่ชื่อคล้ายกันไม่ออก ("โช๊คหน้า" vs "โช๊คหลัง" ตัดที่ตัวเดียวกัน) ซึ่งเป็น
                  จอที่ผู้ขายใช้ยืนยันก่อนแพ็กของ · break-words กันชื่อยาวที่ไม่มีวรรคเลย
                  ล้นกรอบ — OrderItem.name ที่พิมพ์เองตอนสร้างออเดอร์ไม่มีเพดานความยาว */}
                  <p className="break-words text-xs font-medium text-default-900">
                    <HighlightText text={item.name} query={searchQuery} />
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-2xs text-default-400">x{item.qty}</p>
                  {showMoney && item.price !== undefined && (
                    <p className="text-xs font-semibold tabular-nums text-default-900">
                      {formatBaht(item.price)}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* ── ดูเพิ่มเติม / ย่อ — expand รายการใน card (ไม่ไป detail) — คงเดิม ── */}
          {itemCount > 1 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              /* relative z-10: ต้องอยู่เหนือแผ่นลิงก์ที่ทับการ์ด ไม่งั้นกด "ดูเพิ่มเติม" แล้วเด้งไปหน้า detail */
              className="relative z-10 mt-1 flex w-full items-center justify-center min-h-11 lg:min-h-0 gap-1 border-t border-dashed border-default-300 pt-2 text-xs font-medium text-primary"
            >
              {expanded ? 'ย่อ' : `ดูเพิ่มเติม (อีก ${itemCount - 1} รายการ)`}
              <Icon
                icon={expanded ? 'solar:alt-arrow-up-linear' : 'solar:alt-arrow-down-linear'}
                className="text-sm"
              />
            </button>
          )}
        </div>

        {/* ── พัสดุ: โลโก้แพลตฟอร์ม + ขนส่ง + เลขพัสดุ (user สั่ง 2026-08-04) ─────────────
            "กดจากไทล์สถานะเข้ามาแล้วต้องเห็นเลขพัสดุชัดเจน ว่าจากขนส่งไหน และเปิดผ่านแพลตฟอร์มไหน"
            ขึ้นเฉพาะออเดอร์ที่มีพัสดุจริง — ใบที่ยังไม่มีเลขไม่ต้องมีบรรทัดว่าง ๆ ให้ตากลับไปอ่านซ้ำ
            tabular-nums: เลขพัสดุคือของที่คนเอาไปเทียบทีละหลัก ต้องเรียงคอลัมน์ตรงกัน */}
        {order.shipment?.trackingNo && (
          <div className="mt-2.5 flex items-center gap-2 border-t border-dashed border-default-200 pt-2.5">
            {/* แพลตฟอร์มที่เปิดพัสดุ — ตอนนี้มี iShip เจ้าเดียว แต่เช็ค provider ไว้ ไม่ hardcode */}
            {/* MANUAL = ร้านส่งเองแล้วมากรอกเลข ไม่ได้เปิดผ่านแพลตฟอร์มไหน จึงไม่มีไอคอนแพลตฟอร์ม */}
            {order.shipment.provider === 'ISHIP' && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/images/logos/iship.jpeg"
                alt="iShip"
                title="เปิดพัสดุผ่าน iShip"
                className="ring-default-200 size-5 shrink-0 rounded object-contain ring-1"
              />
            )}

            {/* ขนส่ง — ตัวย่อบนพื้นกลาง ๆ ระหว่างรอไฟล์โลโก้จริง (user: "ถ้าไม่มีให้ใส่ตัวย่อไปก่อน")
                ไม่ใส่สีแบรนด์เพราะต้องเดาเอง ซึ่งชนกฎห้าม hardcode สีนอก token — วันที่ได้โลโก้มา
                เติมใน COURIER_LOGO (lib/iship/courier.ts) ที่เดียว บรรทัดนี้ไม่ต้องแก้ */}
            {courierLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={courierLogo}
                alt={order.shipment.courierName ?? ''}
                /* object-contain ไม่ใช่ cover: โลโก้ที่ได้มาส่วนใหญ่เป็นจัตุรัสซึ่ง contain ก็เต็มกรอบ
                   เท่ากัน แต่ Fuze Post เป็น 600x300 (2:1) — cover จะครอปซ้าย-ขวาทิ้งจนเหลือแต่
                   ตัวอักษรกลางคำ อ่านไม่ออก. contain ยอมให้เหลือที่ว่างบน-ล่างแทน ซึ่งอ่านออก
                   ring-1: โลโก้พื้นขาว (ไปรษณีย์ไทย, Best) จะกลืนไปกับการ์ดขาวจนไม่เห็นขอบ */
                className="ring-default-200 size-5 shrink-0 rounded object-contain ring-1"
              />
            ) : (
              <span
                className="bg-default-100 text-default-700 flex size-5 shrink-0 items-center justify-center rounded text-2xs font-bold"
                title={order.shipment.courierName ?? order.shipment.courierCode ?? 'ขนส่ง'}
              >
                {courierInitials(order.shipment.courierName, order.shipment.courierCode)}
              </span>
            )}

            <span className="truncate text-xs text-default-700">
              {/* 00084: Flash ตรง / Flash ผ่าน iShip แยกกันด้วยป้ายเดียวกับตาราง desktop */}
              {shipmentSourceLabel(order.shipment.provider === 'MANUAL' ? { courierName: order.shipment.courierName, courierCode: order.shipment.courierCode } : order.shipment)}
            </span>
            <span className="ms-auto truncate text-xs font-semibold tabular-nums text-default-900">
              <HighlightText text={order.shipment.trackingNo} query={searchQuery} />
            </span>
          </div>
        )}

        {/* นัดรับ (feature 00062 U18) — ทดแทนบล็อกพัสดุข้างบน (ใบนัดรับไม่มีเลขพัสดุให้ขึ้นเลย)
            ตำแหน่งเดียวกับบล็อกพัสดุ เพราะตอบคำถามชุดเดียวกัน "ของ/บริการไปถึงไหนแล้ว"
            ซ่อนตอนยกเลิกเหมือนบล็อกพัสดุ — ยกเลิกแล้วไม่มีอะไรต้องมอบอีก */}
        {order.pickupStage && order.status !== 'CANCELLED' && (
          <div className="mt-2.5 border-t border-dashed border-default-200 pt-2.5">
            <MiniShipmentTimeline pickupStage={order.pickupStage} parcelClose={null} inline />
          </div>
        )}

        {/* mini timeline สถานะพัสดุ (icon ล้วน — user สั่ง 2026-08-06 "mobile ด้วย")
            เงื่อนไขเดียวกับบรรทัดพัสดุข้างบน: มีเลขจริงค่อยขึ้น ไม่วาดแถบเทาลอย ๆ */}
        {order.shipment?.trackingNo && order.status !== 'CANCELLED' && order.shippingStage && (
          <div className="mt-2">
            <MiniShipmentTimeline
              stage={order.shippingStage}
              carrierStatus={order.shipment.carrierStatus}
              shipmentStatus={order.shipment.status}
              returnStartedAt={order.shipment.returnStartedAt}
              returnedAt={order.shipment.returnedAt}
              returnDispatchedAt={order.shipment.returnDispatchedAt}
              parcelClose={order.shipment.problemCloseOutcome}
              hasShipment
              cancelled={false}
              /* มือถือไม่มี hover — ต้องวาดแถบเต็มลงในการ์ดเลย ไม่งั้นแตะยังไงก็ไม่ขึ้น
                 (บั๊กที่มีอยู่ก่อนงานนี้: ที่นี่เรียกโดยไม่ส่ง plain ⇒ ได้โหมด HoverPanel
                  ซึ่งเปิดได้ด้วย hover เท่านั้น จุดโชว์อยู่แต่กดยังไงก็ไม่ขึ้น) */
              inline
            />
          </div>
        )}

        {/* ── นัดหมาย (feature 00036) — ตำแหน่งเดียวกับบล็อกพัสดุข้างบน เพราะตอบคำถามชุดเดียวกัน
            ของโดเมนคิวงาน: "งานนี้เมื่อไหร่ ใครรับ ถึงขั้นไหน"
            ขึ้นเฉพาะใบที่มีนัดจริง — ใบ walk-in ในร้านเดียวกันไม่มีบล็อกนี้เลย ไม่ใช่บล็อกว่าง
            (AC-6.2 — เกณฑ์เดียวกับที่บรรทัดพัสดุใช้ `shipment?.trackingNo`) */}
        {order.appointment && (
          <div className="mt-2.5 flex items-center gap-2 border-t border-dashed border-default-200 pt-2.5">
            {/* ไฟล์นี้ใช้ Icon ดิบจาก @iconify/react (ไม่ใช่ wrapper) จึงต้องเขียน namespace เอง —
                ชื่อเปล่าจะได้ไอคอนว่างเปล่าเงียบ ๆ ไม่มี error · ชื่อใน APPOINTMENT_STAGE_META
                เก็บแบบเปล่าตาม convention ของ wrapper จึงต้องเติม tabler: ที่นี่ */}
            <Icon icon="tabler:calendar-event" className="shrink-0 text-base text-default-500" aria-hidden="true" />
            <span className="truncate text-xs font-medium text-default-800">
              {order.appointment.allDay
                ? `${formatDateTH(order.appointment.startISO)} · ทั้งวัน`
                : formatDayMonthTimeTH(order.appointment.startISO)}
            </span>
            {order.appointment.resourceName && (
              <span className="truncate text-xs text-default-500">
                · {order.appointment.resourceName}
              </span>
            )}
            <span
              className={cn(
                'ms-auto inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium',
                (order.appointment.badge ?? APPOINTMENT_STAGE_META[order.appointment.stage]).cls,
              )}
            >
              <Icon
                icon={`tabler:${(order.appointment.badge ?? APPOINTMENT_STAGE_META[order.appointment.stage]).icon}`}
                className="shrink-0 text-sm"
                aria-hidden="true"
              />
              {(order.appointment.badge ?? APPOINTMENT_STAGE_META[order.appointment.stage]).label}
            </span>
          </div>
        )}

        {/* ── footer: ฿ยอดรวม + เวลาย่อ (ซ้าย) + OrderActions icon-only (ขวา) ── */}
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-dashed border-default-200 pt-2.5">
          <div className="min-w-0">
            {showMoney && order.total !== undefined && (
              <span className="text-base font-bold tabular-nums text-default-900">
                {formatBaht(order.total)}
              </span>
            )}
            <p className="mt-0.5 text-2xs text-default-400">{formatRelativeDayTime(order.createdAtISO)}</p>
          </div>

          {/* ขวา: OrderActions icon-only [SMS][QR][copy][⋮]
              relative z-10: ยกทั้งกลุ่มขึ้นเหนือแผ่นลิงก์ — .btn ของ Paces มี z-index:10 ในตัวอยู่แล้ว
              แต่เมนู ⋮ กางออกมาเป็น panel ที่ไม่ใช่ .btn จึงต้องยกที่ระดับกลุ่ม ไม่ใช่รายปุ่ม */}
          <div className="relative z-10 shrink-0">
            <OrderActions order={order} onCancelRequest={onCancelRequest} variant="card" orderNoun={vocab.noun} serviceVocab={serviceVocab} showMoney={showMoney} />
          </div>
        </div>

      </div>
    </div>
  )
}
