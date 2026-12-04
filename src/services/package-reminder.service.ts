// package-reminder.service — แจ้งเตือนแพ็กเกจใกล้หมดอายุ / หมดอายุ / ก่อนลบร้าน (00098 ช่วง A)
// SRS: docs/20 - Features/00098 - Per-Shop Package Billing/SRS.md §2-§5, §9
import { randomUUID } from 'crypto'
import { prisma } from '@/lib/prisma'
import {
  BUSINESS_LOCK_GRACE_DAYS,
  GRACE_ELIGIBLE_LOCK_REASONS,
  bkkCalendarDaysUntil,
} from '@/lib/business-package'
import { SUBSCRIPTION_SOURCE } from '@/lib/subscription-source'
import { formatDate } from '@/lib/format-date'
import { pushToUsersWithStatus } from './app-push.service'

export type PackageReminderKind = 'D7' | 'D3' | 'D1' | 'EXPIRED' | 'DELETE_D7' | 'DELETE_D1'

/** ชนิดก่อนหมดอายุจากจำนวนวันปฏิทินที่เหลือ — ช่วงไม่ซ้อนกัน · <0 / >7 = ไม่ส่ง */
export function preExpiryKind(days: number): 'D7' | 'D3' | 'D1' | null {
  if (days >= 0 && days <= 1) return 'D1'
  if (days > 1 && days <= 3) return 'D3'
  if (days > 3 && days <= 7) return 'D7'
  return null
}

/** ชนิดก่อนลบร้านจากจำนวนวันที่เหลือถึงวันลบ */
export function deleteKind(days: number): 'DELETE_D7' | 'DELETE_D1' | null {
  if (days >= 0 && days <= 1) return 'DELETE_D1'
  if (days >= 2 && days <= 7) return 'DELETE_D7'
  return null
}

/** ชั่วโมง (UTC) ที่ cron business-package-lifecycle รัน — ต้องตรงกับ vercel.json "0 20 * * *" */
export const LIFECYCLE_CRON_UTC_HOUR = 20

/**
 * วันลบจริง = รอบ cron แรกที่ now >= packageLockedAt + grace (เงื่อนไขของ autoSoftDeleteLapsedShops)
 * ไม่ใช่ lockedAt + 30 วันตรง ๆ — ร้านที่ล็อกกลางวัน (เช่นเจ้าของกดยกเลิก) ถูกลบรอบ 20:00Z ถัดไป
 * ใช้ค่าเดิมจะบอกวันลบเร็วไป 1 วัน และ DELETE_D1 ออกก่อนวันลบจริง 2 วัน
 */
export function deletionDate(packageLockedAt: Date): Date {
  const due = packageLockedAt.getTime() + BUSINESS_LOCK_GRACE_DAYS * 86_400_000
  const d = new Date(due)
  let run = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), LIFECYCLE_CRON_UTC_HOUR)
  if (run < due) run += 86_400_000
  return new Date(run)
}

const whenWord = (days: number) => (days <= 0 ? 'วันนี้' : days === 1 ? 'พรุ่งนี้' : `ในอีก ${days} วัน`)

/** ข้อความตาม SRS §4 — ห้ามมีตัวเลขเงิน/คำสั่งให้จ่าย (กฎ App Store 3.1.1) */
export function buildReminderCopy(kind: PackageReminderKind, shopName: string, days: number, date: Date) {
  const d = formatDate(date)
  let body: string
  if (kind === 'EXPIRED') body = 'ระบบหมดอายุแล้ว ร้านใช้งานไม่ได้จนกว่าจะต่ออายุ'
  else if (kind.startsWith('DELETE_')) body = `ร้านจะถูกลบ${whenWord(days)} (${d}) ถ้ายังไม่ต่ออายุ`
  else body = `แพ็กเกจหมดอายุ${whenWord(days)} (${d}) แตะเพื่อดูรายละเอียด`
  // kind ของกระดิ่ง: เตือนล่วงหน้า = warning · หมดแล้ว/ก่อนลบ = danger (ไอคอนต่างสีใน NotificationDropdownPeople)
  const notificationKind = kind === 'D7' || kind === 'D3' || kind === 'D1' ? 'package_expiry' : 'package_expired'
  return { title: shopName, body, notificationKind }
}

export type ReminderCounters = {
  candidates: number
  sent: number
  skippedAlreadySent: number
  pushFailed: number
  errors: number
}

type Target = {
  shopId: string
  shopName: string
  ownerId: string
  kind: PackageReminderKind
  cycleEndsAt: Date
  days: number
  /** วันที่ที่แสดงในข้อความ (วันหมดอายุ / วันลบ) */
  shownDate: Date
}

/** รวบรวมเป้าหมาย (ร้าน × ชนิด) ที่เข้าเกณฑ์ ณ now */
async function collectTargets(now: Date, ownerIds?: string[]): Promise<Target[]> {
  const owner = ownerIds ? { in: ownerIds } : undefined
  const targets: Target[] = []

  const subs = await prisma.businessPackageSubscription.findMany({
    where: { status: { in: ['ACTIVE', 'LOCKED_RENEWAL_FAILED'] }, ...(owner ? { ownerId: owner } : {}) },
    select: { ownerId: true, status: true, source: true, nextRenewalAt: true },
  })
  for (const sub of subs) {
    const days = bkkCalendarDaysUntil(sub.nextRenewalAt, now)
    let kind: PackageReminderKind | null = null
    // APPLE_IAP: Apple ต่ออายุเอง — เตือนเรื่องกระเป๋าจะผิดความจริง (ได้เฉพาะ EXPIRED)
    if (sub.status === 'ACTIVE' && sub.source === SUBSCRIPTION_SOURCE.WALLET) kind = preExpiryKind(days)
    else if (sub.status === 'LOCKED_RENEWAL_FAILED') kind = 'EXPIRED'
    if (!kind) continue
    const shops = await prisma.shop.findMany({
      where: {
        userId: sub.ownerId, kind: 'BUSINESS', deletedAt: null, purgedAt: null,
        // EXPIRED: เฉพาะร้านที่ยังล็อกอยู่จริง
        ...(kind === 'EXPIRED' ? { packageLockedAt: { not: null } } : {}),
      },
      select: { id: true, shopName: true },
    })
    for (const s of shops) {
      targets.push({ shopId: s.id, shopName: s.shopName, ownerId: sub.ownerId, kind, cycleEndsAt: sub.nextRenewalAt, days, shownDate: sub.nextRenewalAt })
    }
  }

  const locked = await prisma.shop.findMany({
    where: {
      kind: 'BUSINESS', deletedAt: null, purgedAt: null,
      packageLockReason: { in: [...GRACE_ELIGIBLE_LOCK_REASONS] },
      packageLockedAt: { not: null },
      ...(owner ? { userId: owner } : {}),
    },
    select: { id: true, shopName: true, userId: true, packageLockedAt: true },
  })
  for (const s of locked) {
    const delAt = deletionDate(s.packageLockedAt as Date)
    const days = bkkCalendarDaysUntil(delAt, now)
    const kind = deleteKind(days)
    if (!kind) continue
    targets.push({ shopId: s.id, shopName: s.shopName, ownerId: s.userId, kind, cycleEndsAt: s.packageLockedAt as Date, days, shownDate: delAt })
  }
  return targets
}

/** ผู้รับ = ShopMember OWNER ของร้าน ∪ เจ้าของแพ็กเกจ (ไม่ผ่านสวิตช์ปิดแจ้งเตือนแชท — BR-PSB-08) */
async function recipientsOf(shopId: string, ownerId: string): Promise<string[]> {
  const owners = await prisma.shopMember.findMany({ where: { shopId, role: 'OWNER' }, select: { userId: true } })
  return [...new Set([ownerId, ...owners.map((o) => o.userId)])]
}

async function remindOne(t: Target, c: ReminderCounters): Promise<void> {
  const copy = buildReminderCopy(t.kind, t.shopName, t.days, t.shownDate)
  const newlySent: string[] = []
  for (const userId of await recipientsOf(t.shopId, t.ownerId)) {
    c.candidates += 1
    const ledgerId = randomUUID()
    const inserted = await prisma.$transaction(async (tx) => {
      // ON CONFLICT DO NOTHING — ไม่ใช้ insert-then-catch P2002 (จะเขียน ERROR ลง log Postgres ทุกครั้งที่ซ้ำ)
      const rows = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO "ShopPackageReminder" ("id","shopId","userId","kind","cycleEndsAt")
        VALUES (${ledgerId}, ${t.shopId}, ${userId}, ${t.kind}, ${t.cycleEndsAt})
        ON CONFLICT ("shopId","userId","kind","cycleEndsAt") DO NOTHING
        RETURNING "id"`
      if (rows.length === 0) return false
      const n = await tx.notification.create({
        // shopId = ร้าน: ไม่โผล่ในกระดิ่งฝั่งผู้ซื้อ (personalOnly) และคนที่ไม่ได้เป็นเจ้าของแล้วไม่เห็นแถวเดิม (visibleShopRow)
        data: { userId, shopId: t.shopId, kind: copy.notificationKind, title: copy.title, body: copy.body, refId: t.shopId },
        select: { id: true },
      })
      await tx.shopPackageReminder.update({ where: { id: ledgerId }, data: { notificationId: n.id } })
      return true
    })
    if (inserted) { c.sent += 1; newlySent.push(userId) } else c.skippedAlreadySent += 1
  }
  if (newlySent.length === 0) return
  // push หลัง commit — ล้ม = กระดิ่งยังอยู่ และเซ็ต pushAttemptedAt ต่อไป (ไม่ส่งซ้ำ)
  const status = await pushToUsersWithStatus(newlySent, copy.title, copy.body, { type: 'package-expiry', url: '/business' })
  if (status === 'FAILED') c.pushFailed += 1
  await prisma.shopPackageReminder.updateMany({
    where: { shopId: t.shopId, userId: { in: newlySent }, kind: t.kind, cycleEndsAt: t.cycleEndsAt },
    data: { pushAttemptedAt: new Date() },
  })
}

/** `scope.ownerIds` = จำกัดวงให้เฉพาะเจ้าของที่ระบุ (ใช้ในเทสบนฐานแชร์ — cron จริงไม่ส่ง) */
export async function sendPackageReminders(
  now: Date = new Date(),
  scope?: { ownerIds: string[] },
): Promise<ReminderCounters> {
  const c: ReminderCounters = { candidates: 0, sent: 0, skippedAlreadySent: 0, pushFailed: 0, errors: 0 }
  let targets: Target[]
  try {
    targets = await collectTargets(now, scope?.ownerIds)
  } catch (e) {
    c.errors += 1
    console.error('[package-reminder] collect failed', e)
    return c
  }
  for (const t of targets) {
    try {
      await remindOne(t, c)
    } catch (e) {
      c.errors += 1
      console.error(`[package-reminder] shopId=${t.shopId} kind=${t.kind} failed`, e)
    }
  }
  return c
}
