import { describe, it, expect } from 'vitest'
import { bkkCalendarDaysUntil } from '@/lib/business-package'
import { preExpiryKind, deleteKind, deletionDate, buildReminderCopy } from '@/services/package-reminder.service'

// 00098 A — A-1: ร้าน BT หมดอายุ 30 ธ.ค. 09:55 ไทย (02:55:40Z) · cron รัน 03:00 ไทย = 20:00Z ของวันก่อนหน้า
const EXPIRES = new Date('2026-12-30T02:55:40Z')
const cron = (isoUtc: string) => new Date(isoUtc)

describe('bkkCalendarDaysUntil', () => {
  it('นับวันปฏิทินไทย ไม่ใช่ชั่วโมง: 03:00 ของ D-7 ได้ 7 (ceil ของชั่วโมงจะได้ 8)', () => {
    expect(bkkCalendarDaysUntil(EXPIRES, cron('2026-12-22T20:00:00Z'))).toBe(7)
  })
  it('ข้ามเที่ยงคืนไทย (17:00Z) เปลี่ยนวัน', () => {
    expect(bkkCalendarDaysUntil(EXPIRES, cron('2026-12-22T16:59:59Z'))).toBe(8)
    expect(bkkCalendarDaysUntil(EXPIRES, cron('2026-12-22T17:00:00Z'))).toBe(7)
  })
  it('วันเดียวกัน = 0 · ผ่านไปแล้ว < 0', () => {
    expect(bkkCalendarDaysUntil(EXPIRES, cron('2026-12-29T20:00:00Z'))).toBe(0)
    expect(bkkCalendarDaysUntil(EXPIRES, cron('2026-12-30T20:00:00Z'))).toBe(-1)
  })
})

describe('A-1 ชนิดตามวัน cron', () => {
  const kindAt = (iso: string) => preExpiryKind(bkkCalendarDaysUntil(EXPIRES, cron(iso)))
  it.each([
    ['2026-12-22T20:00:00Z', 'D7'], // 23 ธ.ค.
    // 24-26: kind ยังเป็น D7 (ช่วง 4..7) — "ไม่ส่งอะไร" มาจาก ledger กันซ้ำ ไม่ใช่จากการเลือก kind (ดู db test)
    ['2026-12-23T20:00:00Z', 'D7'],
    ['2026-12-24T20:00:00Z', 'D7'],
    ['2026-12-25T20:00:00Z', 'D7'],
    ['2026-12-26T20:00:00Z', 'D3'], // 27 ธ.ค.
    ['2026-12-28T20:00:00Z', 'D1'], // 29 ธ.ค.
    ['2026-12-29T20:00:00Z', 'D1'], // 30 ธ.ค. (วันนี้)
    ['2026-12-30T20:00:00Z', null], // เลยแล้ว
  ])('%s → %s', (iso, kind) => expect(kindAt(iso)).toBe(kind))

  it('ขอบช่วงไม่ซ้อนกัน', () => {
    expect([8, 7, 4, 3, 2, 1, 0, -1].map(preExpiryKind)).toEqual([null, 'D7', 'D7', 'D3', 'D3', 'D1', 'D1', null])
  })
})

describe('A-6 ก่อนลบ', () => {
  const lockedAt = new Date('2027-01-01T20:00:00Z') // 2 ม.ค. 03:00 ไทย (วันที่ 1 ของการล็อก)
  const kindOn = (offsetDays: number) =>
    deleteKind(bkkCalendarDaysUntil(deletionDate(lockedAt), new Date(lockedAt.getTime() + offsetDays * 86_400_000)))
  it('วันที่ 1 ไม่ส่ง · วันที่ 24 = D7 · วันที่ 30 = D1 · ตรงวันลบ = D1', () => {
    expect(kindOn(0)).toBeNull()
    expect(kindOn(22)).toBeNull() // เหลือ 8
    expect(kindOn(23)).toBe('DELETE_D7') // วันที่ 24 · เหลือ 7
    expect(kindOn(28)).toBe('DELETE_D7') // เหลือ 2
    expect(kindOn(29)).toBe('DELETE_D1') // วันที่ 30 · เหลือ 1
    expect(kindOn(30)).toBe('DELETE_D1') // วันลบ (ledger กันซ้ำ)
    expect(kindOn(31)).toBeNull()
  })
})

describe('A-9 ข้อความไม่มีตัวเลขเงิน', () => {
  const kinds = ['D7', 'D3', 'D1', 'EXPIRED', 'DELETE_D7', 'DELETE_D1'] as const
  it.each(kinds)('%s', (k) => {
    for (const days of [0, 1, 3, 7]) {
      const { title, body } = buildReminderCopy(k, 'ร้านทดสอบ', days, EXPIRES)
      expect(`${title} ${body}`).not.toMatch(/\d[\d,]*\s*(บาท|฿)/)
    }
  })
  it('แยก kind กระดิ่ง: เตือนล่วงหน้า = package_expiry · หมดแล้ว/ก่อนลบ = package_expired', () => {
    expect(buildReminderCopy('D3', 'x', 3, EXPIRES).notificationKind).toBe('package_expiry')
    expect(buildReminderCopy('EXPIRED', 'x', 0, EXPIRES).notificationKind).toBe('package_expired')
    expect(buildReminderCopy('DELETE_D1', 'x', 1, EXPIRES).notificationKind).toBe('package_expired')
  })
  it('D1 = พรุ่งนี้/วันนี้ · ใช้ formatDate', () => {
    expect(buildReminderCopy('D1', 'x', 1, EXPIRES).body).toBe('แพ็กเกจหมดอายุพรุ่งนี้ (30-12-2569) แตะเพื่อดูรายละเอียด')
    expect(buildReminderCopy('D1', 'x', 0, EXPIRES).body).toContain('วันนี้')
  })
})

describe('deletionDate = รอบ cron ที่ลบจริง (เงื่อนไข autoSoftDeleteLapsedShops: now - 30d >= lockedAt)', () => {
  const GRACE = 30 * 86_400_000
  // จำลอง cron 20:00Z ทุกวัน แล้วหาวันแรกที่เงื่อนไขลบเป็นจริง
  const realDeletionRun = (lockedAt: Date) => {
    let run = Date.UTC(lockedAt.getUTCFullYear(), lockedAt.getUTCMonth(), lockedAt.getUTCDate(), 20)
    while (run - GRACE < lockedAt.getTime()) run += 86_400_000
    return new Date(run)
  }
  it.each([
    ['ล็อกโดย cron (ช้ากว่า 20:00Z ไม่กี่วินาที — เคสร้าน BT 2026-10-31)', '2026-10-31T20:00:10.703Z', '2026-12-01T20:00:00.000Z'],
    ['ล็อกตรง 20:00:00Z', '2027-01-01T20:00:00.000Z', '2027-01-31T20:00:00.000Z'],
    ['เจ้าของกดยกเลิกกลางวันไทย (07:00Z)', '2027-01-10T07:00:00.000Z', '2027-02-09T20:00:00.000Z'],
    ['ล็อกหลังเที่ยงคืนไทย (18:00Z)', '2027-01-10T18:00:00.000Z', '2027-02-09T20:00:00.000Z'],
  ])('%s', (_label, locked, expected) => {
    const lockedAt = new Date(locked)
    expect(deletionDate(lockedAt).toISOString()).toBe(expected)
    expect(deletionDate(lockedAt).toISOString()).toBe(realDeletionRun(lockedAt).toISOString())
  })
})
