import { useSyncExternalStore } from 'react'
import { getNotices, subscribeNotices } from '../lib/notices'

// Lista da central de avisos e quantos chegaram depois da última vez que foi aberta
export function useNotices() {
  const { notices, seenAt } = useSyncExternalStore(subscribeNotices, getNotices)
  const unread = notices.filter((n) => n.at > seenAt).length
  return { notices, unread }
}
