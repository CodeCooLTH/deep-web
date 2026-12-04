/**
 * 00098 A — sendPackageReminders กับ DB local (A-2..A-10) · push mock
 * 🛑 HR13/HR14: รันเฉพาะ DATABASE_URL = localhost:5434 · สร้างข้อมูลด้วย prefix `pkr-<run>` · ลบ/ส่ง scope ด้วย id ที่เทสสร้างเท่านั้น
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { randomUUID } from 'node:crypto'

const push = vi.hoisted(() => ({ fn: vi.fn() }))
vi.mock('@/services/app-push.service', () => ({ pushToUsersWithStatus: push.fn }))

import { prisma } from '@/lib/prisma'
import { sendPackageReminders, deletionDate } from '@/services/package-reminder.service'
import { formatDate } from '@/lib/format-date'

const isLocal = /@(localhost|127\.0\.0\.1):5434\//.test(process.env.DATABASE_URL ?? '')
const run = randomUUID().slice(0, 8)
const ids = { users: [] as string[], shops: [] as string[] }
const DAY = 86_400_000
const EXPIRES = new Date('2026-12-30T02:55:40Z')
const at = (iso: string) => new Date(iso)

async function mkUser(tag: string) {
  const u = await prisma.user.create({ data: { displayName: `pkr ${tag}`, username: `pkr-${run}-${tag}` }, select: { id: true } })
  ids.users.push(u.id)
  return u.id
}
async function mkShop(ownerId: string, tag: string, extra: Record<string, unknown> = {}) {
  const s = await prisma.shop.create({
    data: { userId: ownerId, shopName: `ร้าน ${tag}`, kind: 'BUSINESS', ...extra },
    select: { id: true },
  })
  ids.shops.push(s.id)
  return s.id
}
async function mkSub(ownerId: string, over: Record<string, unknown> = {}) {
  await prisma.businessPackageSubscription.create({
    data: {
      ownerId, tier: 'PRO', status: 'ACTIVE', source: 'WALLET', nextRenewalAt: EXPIRES,
      activatedAt: new Date('2026-11-30T00:00:00Z'), currentPeriodStart: new Date('2026-11-30T00:00:00Z'), ...over,
    },
  })
}
const notifs = (userId: string) => prisma.notification.findMany({ where: { userId, kind: { in: ['package_expiry', 'package_expired'] } } })
const ledger = (shopId: string) => prisma.shopPackageReminder.findMany({ where: { shopId } })

describe.skipIf(!isLocal)('sendPackageReminders (DB)', () => {
  beforeEach(() => { push.fn.mockReset(); push.fn.mockResolvedValue('SENT') })
  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { userId: { in: ids.users } } })
    await prisma.businessPackageSubscription.deleteMany({ where: { ownerId: { in: ids.users } } })
    await prisma.shopMember.deleteMany({ where: { shopId: { in: ids.shops } } })
    await prisma.shop.deleteMany({ where: { id: { in: ids.shops } } })
    await prisma.user.deleteMany({ where: { id: { in: ids.users } } })
  })

  it('A-1/A-2: D7 · รันซ้ำวันเดียวกัน = กระดิ่ง 1 แถว · push 1 ครั้ง', async () => {
    const owner = await mkUser('a2'); await mkSub(owner); const shop = await mkShop(owner, 'a2')
    const now = at('2026-12-22T20:00:00Z') // 23 ธ.ค. 03:00 ไทย
    const r1 = await sendPackageReminders(now, { ownerIds: [owner] })
    const r2 = await sendPackageReminders(now, { ownerIds: [owner] })
    expect(r1).toMatchObject({ sent: 1, skippedAlreadySent: 0, errors: 0 })
    expect(r2).toMatchObject({ sent: 0, skippedAlreadySent: 1 })
    const n = await notifs(owner)
    expect(n).toHaveLength(1)
    expect(n[0]).toMatchObject({ kind: 'package_expiry', refId: shop, shopId: shop, title: 'ร้าน a2' })
    expect(push.fn).toHaveBeenCalledTimes(1)
    expect(push.fn.mock.calls[0][3]).toEqual({ type: 'package-expiry', url: '/business' })
    const l = await ledger(shop)
    expect(l).toHaveLength(1)
    expect(l[0].notificationId).toBe(n[0].id)
    expect(l[0].pushAttemptedAt).not.toBeNull()
  })

  it('A-1: 24-26 ธ.ค. ไม่ส่ง · 27 = D3 · 29 = D1', async () => {
    const owner = await mkUser('a1'); await mkSub(owner); const shop = await mkShop(owner, 'a1')
    expect((await sendPackageReminders(at('2026-12-22T20:00:00Z'), { ownerIds: [owner] })).sent).toBe(1) // 23 = D7
    for (const d of ['2026-12-23T20:00:00Z', '2026-12-24T20:00:00Z', '2026-12-25T20:00:00Z']) {
      expect((await sendPackageReminders(at(d), { ownerIds: [owner] })).sent).toBe(0) // 24-26 ledger กันซ้ำ
    }
    await sendPackageReminders(at('2026-12-26T20:00:00Z'), { ownerIds: [owner] })
    await sendPackageReminders(at('2026-12-28T20:00:00Z'), { ownerIds: [owner] })
    expect((await ledger(shop)).map((x) => x.kind).sort()).toEqual(['D1', 'D3', 'D7'])
  })

  it('A-3: ผู้รับ = OWNER ทุกคน + เจ้าของแพ็กเกจ · ADMIN ไม่ได้ · ปิดแจ้งเตือนแชทก็ยังได้', async () => {
    const owner = await mkUser('a3o'); const co = await mkUser('a3c'); const admin = await mkUser('a3a')
    await mkSub(owner); const shop = await mkShop(owner, 'a3')
    await prisma.shopMember.createMany({ data: [
      { shopId: shop, userId: co, role: 'OWNER' },
      { shopId: shop, userId: admin, role: 'ADMIN', roles: ['MANAGER'] },
    ] })
    await prisma.shopNotificationPref.create({ data: { shopId: shop, userId: co, chatEnabled: false } })
    await sendPackageReminders(at('2026-12-22T20:00:00Z'), { ownerIds: [owner] })
    expect(await notifs(owner)).toHaveLength(1)
    expect(await notifs(co)).toHaveLength(1)
    expect(await notifs(admin)).toHaveLength(0)
    expect(push.fn.mock.calls[0][0].sort()).toEqual([owner, co].sort())
    await prisma.shopNotificationPref.deleteMany({ where: { shopId: shop } })
  })

  it('A-4: APPLE_IAP ไม่ได้ D7 · ได้ EXPIRED ถ้าล็อก', async () => {
    const owner = await mkUser('a4'); await mkSub(owner, { source: 'APPLE_IAP', appleOriginalTransactionId: `pkr-${run}-a4` })
    const shop = await mkShop(owner, 'a4')
    expect((await sendPackageReminders(at('2026-12-22T20:00:00Z'), { ownerIds: [owner] })).sent).toBe(0)
    await prisma.businessPackageSubscription.update({ where: { ownerId: owner }, data: { status: 'LOCKED_RENEWAL_FAILED' } })
    await prisma.shop.update({ where: { id: shop }, data: { packageLockedAt: at('2026-12-30T20:00:00Z'), packageLockReason: 'RENEWAL_FAILED' } })
    await sendPackageReminders(at('2026-12-30T20:00:00Z'), { ownerIds: [owner] })
    const l = await ledger(shop)
    expect(l.map((x) => x.kind)).toEqual(['EXPIRED'])
    expect((await notifs(owner))[0].kind).toBe('package_expired')
  })

  it('A-5: ต่ออายุแล้ว (nextRenewalAt เลื่อน) ไม่ได้ D1 ของรอบเก่า', async () => {
    const owner = await mkUser('a5'); await mkSub(owner, { nextRenewalAt: new Date(EXPIRES.getTime() + 30 * DAY) }); const shop = await mkShop(owner, 'a5')
    expect((await sendPackageReminders(at('2026-12-28T20:00:00Z'), { ownerIds: [owner] })).sent).toBe(0)
    expect(await ledger(shop)).toHaveLength(0)
  })

  it('A-6/A-7: ล็อก RENEWAL_FAILED ได้ DELETE_D7 วันที่ 24 / D1 วันที่ 30 · QUOTA_* และร้านที่ลบแล้วไม่ได้', async () => {
    const owner = await mkUser('a6')
    const lockedAt = at('2027-01-01T20:00:00Z') // วันที่ 1 = 2 ม.ค. 03:00 ไทย
    const shop = await mkShop(owner, 'a6', { packageLockedAt: lockedAt, packageLockReason: 'RENEWAL_FAILED' })
    const quota = await mkShop(owner, 'a6q', { packageLockedAt: lockedAt, packageLockReason: 'QUOTA_EXCEEDED_BUSINESS_COUNT' })
    const gone = await mkShop(owner, 'a6d', { packageLockedAt: lockedAt, packageLockReason: 'RENEWAL_FAILED', deletedAt: new Date() })
    const day = (n: number) => new Date(lockedAt.getTime() + n * DAY)
    expect((await sendPackageReminders(day(0), { ownerIds: [owner] })).sent).toBe(0)
    await sendPackageReminders(day(23), { ownerIds: [owner] })
    await sendPackageReminders(day(29), { ownerIds: [owner] })
    expect((await ledger(shop)).map((x) => x.kind).sort()).toEqual(['DELETE_D1', 'DELETE_D7'])
    // ข้อความต้องบอกวันลบจริง (รอบ cron ที่ลบ) และอยู่ในกระดิ่งของร้าน ไม่ใช่กระดิ่งผู้ซื้อ
    const n = await prisma.notification.findMany({ where: { userId: owner, refId: shop }, select: { body: true, shopId: true } })
    expect(n).toHaveLength(2)
    for (const x of n) {
      expect(x.body).toContain(formatDate(deletionDate(lockedAt)))
      expect(x.shopId).toBe(shop)
    }
    expect(await ledger(quota)).toHaveLength(0)
    expect(await ledger(gone)).toHaveLength(0)
  })

  it('A-8: push ล้ม → กระดิ่งยังอยู่ · รอบถัดไปไม่ส่ง push ซ้ำ', async () => {
    const owner = await mkUser('a8'); await mkSub(owner); const shop = await mkShop(owner, 'a8')
    push.fn.mockResolvedValue('FAILED')
    const now = at('2026-12-22T20:00:00Z')
    const r1 = await sendPackageReminders(now, { ownerIds: [owner] })
    expect(r1).toMatchObject({ sent: 1, pushFailed: 1 })
    expect(await notifs(owner)).toHaveLength(1)
    expect((await ledger(shop))[0].pushAttemptedAt).not.toBeNull()
    await sendPackageReminders(now, { ownerIds: [owner] })
    expect(push.fn).toHaveBeenCalledTimes(1)
  })

  it('A-10: ร้านหนึ่ง throw → ร้านที่เหลือยังได้แจ้งเตือน', async () => {
    const o1 = await mkUser('a10a'); const o2 = await mkUser('a10b')
    await mkSub(o1); await mkSub(o2); await mkShop(o1, 'a10a'); const s2 = await mkShop(o2, 'a10b')
    // spyOn(prisma.$transaction) ใช้ไม่ได้ (client เป็น proxy คืน undefined) — ให้ push ของร้านแรกที่ถึงคิว throw แทน
    push.fn.mockRejectedValueOnce(new Error('boom'))
    const r = await sendPackageReminders(at('2026-12-22T20:00:00Z'), { ownerIds: [o1, o2] })
    expect(r.errors).toBe(1)
    expect(r.sent).toBe(2) // ร้านแรกกระดิ่งลงก่อน push ล้ม · ร้านที่สองไม่โดนลาก
    expect(await ledger(s2)).toHaveLength(1)
    expect(push.fn).toHaveBeenCalledTimes(2)
  })
})
