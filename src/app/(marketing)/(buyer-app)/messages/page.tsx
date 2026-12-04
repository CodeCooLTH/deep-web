'use client'

/**
 * Buyer Inbox — /messages (feature 00011 Deep Chat, S-9)
 * REWORK (copy className verbatim จาก theme — เดิมใช้ sx ล้วนดู generic ไม่เหมือน chat demo จริง)
 *
 * Base: theme/vuexy/typescript-version/full-version/src/views/apps/chat/SidebarLeft.tsx
 *   (renderChat `<li>` L66-122) — copy className โครง `flex items-start gap-4 pli-3 plb-2 rounded mbe-1`
 *   / `min-is-0 flex-auto` / `flex flex-col items-end justify-start` verbatim, สลับแค่ data source
 *   (theme ใช้ Redux chatStore → เราใช้ ConversationListItem จาก API); ตัด Drawer/search-Autocomplete/
 *   UserProfileLeft/isChatActive-highlight ออกทั้งหมด เพราะหน้านี้เป็น standalone inbox page (ไม่ใช่
 *   split-pane chat app) — page shell ใช้ BuyerAppLayout เดียวกับ /orders (ดู (buyer-app)/layout.tsx)
 *   unread indicator: theme ใช้ CustomChip นับ unseenMsgs — เราไม่มี count (มีแค่ boolean) จึงแทนด้วย
 *   dot (bg-primary) ตามที่ปรับไว้เดิม
 * Empty-state: theme ChatContent.tsx:93-111 (CustomAvatar circular + tabler-message-2)
 * Cursor-pagination pattern: AuctionBidHistoryModal.tsx (sentinel + IntersectionObserver)
 *
 * client fetch-based (ไม่ใช่ RSC) ตาม UX-Design-Spec.md S-9 — GET /api/chat/conversations
 * คืน counterparty (B1 route enrich) = shop { shopName, logo } เพราะหน้านี้เป็น buyer surface
 */
import { previewPrefix } from '@/lib/preview-attribution'
import { buyerHasUnreadFromShop } from '@/lib/buyer-unread'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'

import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'

import classnames from 'classnames'
import { RawIcon as Icon } from '@/components/wrappers/Icon'

import CustomAvatar from '@core/components/mui/Avatar'
import { getInitials } from '@/utils/getInitials'
import { formatDateTH, formatTimeHM } from '@/lib/format-date'
import PageHeader from '@/app/(marketing)/(buyer-app)/_components/PageHeader'

type SenderRole = 'BUYER' | 'SHOP'

type ConversationListItem = {
  id: string
  shopId: string
  lastMessageAt: string
  lastMessagePreview: string | null
  lastSenderRole: SenderRole | null
  buyerLastReadAt: string | null
  lastShopMessageAt?: string | null
  lastMessageIsSystem?: boolean
  shopLastReadAt: string | null
  counterparty: { shopName: string; logo: string | null } | null
}

type ListResponse = { items: ConversationListItem[]; nextCursor: string | null }

/** เวลาแถวรายการ — วันนี้โชว์เวลา HH:mm (formatTimeHM), อื่น ๆ โชว์วันที่ไทย (formatDateTH); ใช้ format-date.ts เท่านั้น
 *  (ห้าม toLocaleDateString/Intl.DateTimeFormat เองตาม convention — Date.toDateString() ที่นี่ใช้แค่เทียบ "วันนี้ไหม") */
function formatInboxTime(iso: string): string {
  const d = new Date(iso)
  const isToday = d.toDateString() === new Date().toDateString()
  return isToday ? formatTimeHM(d) : formatDateTH(d)
}

function isUnread(item: ConversationListItem): boolean {
  return buyerHasUnreadFromShop(item)
}

export default function BuyerMessagesPage() {
  const [items, setItems] = useState<ConversationListItem[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [initialLoading, setInitialLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(false)

  const sentinelRef = useRef<HTMLDivElement | null>(null)

  const load = useCallback(async (cursor?: string) => {
    const qs = new URLSearchParams()
    if (cursor) qs.set('cursor', cursor)
    const res = await fetch(`/api/chat/conversations?${qs.toString()}`)
    if (!res.ok) throw new Error('load failed')
    return (await res.json()) as ListResponse
  }, [])

  // โหลดหน้าแรก
  useEffect(() => {
    let cancelled = false
    setInitialLoading(true)
    setError(false)
    load()
      .then((data) => {
        if (cancelled) return
        setItems(data.items)
        setNextCursor(data.nextCursor)
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
      .finally(() => {
        if (!cancelled) setInitialLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [load])

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return
    setLoadingMore(true)
    setError(false)
    try {
      const data = await load(nextCursor)
      setItems((prev) => [...prev, ...data.items])
      setNextCursor(data.nextCursor)
    } catch {
      setError(true)
    } finally {
      setLoadingMore(false)
    }
  }, [nextCursor, loadingMore, load])

  // infinite scroll — sentinel ท้ายลิสต์, root = viewport (หน้า standalone ไม่มีกล่อง scroll ของตัวเอง)
  useEffect(() => {
    if (!nextCursor) return
    const el = sentinelRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !error) loadMore()
      },
      { threshold: 0.1 },
    )
    io.observe(el)
    return () => io.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ผูก sentinel/nextCursor/error เท่านั้น
  }, [nextCursor, error, loadMore])

  const retryInitial = () => {
    setError(false)
    setInitialLoading(true)
    load()
      .then((data) => {
        setItems(data.items)
        setNextCursor(data.nextCursor)
      })
      .catch(() => setError(true))
      .finally(() => setInitialLoading(false))
  }

  return (
    <>
      <PageHeader title='ข้อความ' subtitle='ข้อความจากร้านค้าที่คุณติดต่อ' />

      <Card>
      {initialLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress size={28} />
        </Box>
      ) : error && items.length === 0 ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, py: 8 }}>
          <Typography color='text.secondary'>โหลดข้อความไม่สำเร็จ</Typography>
          <Box
            component='button'
            type='button'
            onClick={retryInitial}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              color: 'primary.main',
              fontWeight: 700,
              fontSize: 14,
            }}
          >
            <Icon icon='tabler-refresh' fontSize={16} />
            ลองใหม่
          </Box>
        </Box>
      ) : items.length === 0 ? (
        <div className='flex flex-col items-center justify-center gap-3 plb-16 text-center'>
          <CustomAvatar variant='rounded' size={52} color='secondary' skin='light'>
            <Icon icon='tabler-message-2' fontSize={30} />
          </CustomAvatar>
          <div>
            <Typography className='font-medium'>ยังไม่มีข้อความ</Typography>
            <Typography color='text.secondary' variant='body2'>
              เริ่มแชทกับร้านค้าได้จากหน้าโปรไฟล์ร้านค้า
            </Typography>
          </div>
        </div>
      ) : (
        <ul className='p-0 m-0 flex flex-col [&>li:last-child>a]:border-b-0'>
          {items.map((item) => {
            const shopName = item.counterparty?.shopName ?? 'ร้านค้า'
            const logo = item.counterparty?.logo
            const preview =
              item.lastMessagePreview === null
                ? 'ยังไม่มีข้อความ'
                : previewPrefix('BUYER', { lastSenderRole: item.lastSenderRole, lastMessageIsSystem: item.lastMessageIsSystem, hasPreview: true }) === 'YOU'
                  ? `คุณ: ${item.lastMessagePreview}`
                  : item.lastMessagePreview
            const unread = isUnread(item)

            return (
              <li key={item.id}>
                <Link
                  href={`/messages/${item.shopId}`}
                  className='flex items-start gap-4 pli-5 plb-4 no-underline text-inherit border-b border-[var(--mui-palette-divider)] hover:bg-[var(--mui-palette-action-hover)] transition-colors'
                >
                  <CustomAvatar src={logo ? `/api/files/${logo}` : undefined} skin='light' size={44}>
                    {getInitials(shopName)}
                  </CustomAvatar>
                  <div className='min-is-0 flex-auto'>
                    <Typography className={classnames('truncate', { 'font-bold': unread })}>
                      {shopName}
                    </Typography>
                    <Typography
                      variant='body2'
                      color={unread ? 'text.primary' : 'text.secondary'}
                      className='truncate'
                    >
                      {preview}
                    </Typography>
                  </div>
                  <div className='flex flex-col items-end justify-start gap-1.5'>
                    <Typography
                      variant='body2'
                      color={unread ? 'text.primary' : 'text.disabled'}
                      className='truncate'
                    >
                      {formatInboxTime(item.lastMessageAt)}
                    </Typography>
                    {unread && <span className='bs-2 is-2 rounded-full bg-primary' />}
                  </div>
                </Link>
              </li>
            )
          })}

          {nextCursor && (
            <Box ref={sentinelRef} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', py: '14px' }}>
              {error ? (
                <Box
                  component='button'
                  type='button'
                  onClick={loadMore}
                  sx={{
                    border: 'none',
                    background: 'none',
                    cursor: 'pointer',
                    color: 'error.main',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Icon icon='tabler-refresh' fontSize={14} />
                  โหลดไม่สำเร็จ ลองใหม่
                </Box>
              ) : (
                <>
                  <CircularProgress size={16} />
                  <Typography sx={{ fontSize: 12, color: 'text.disabled' }}>กำลังโหลดเพิ่ม…</Typography>
                </>
              )}
            </Box>
          )}
        </ul>
      )}
      </Card>
    </>
  )
}
