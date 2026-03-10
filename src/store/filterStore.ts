import { create } from 'zustand'
import { startOfMonth, endOfMonth } from 'date-fns'
import type { TransactionType, TransactionStatus } from '@/types/database'

interface FilterState {
  dateFrom: Date
  dateTo: Date
  type: TransactionType | 'all'
  status: TransactionStatus | 'all'
  categoryId: string | null
  accountId: string | null
  setDateRange: (from: Date, to: Date) => void
  setType: (type: TransactionType | 'all') => void
  setStatus: (status: TransactionStatus | 'all') => void
  setCategoryId: (id: string | null) => void
  setAccountId: (id: string | null) => void
  resetFilters: () => void
}

const now = new Date()

export const useFilterStore = create<FilterState>((set) => ({
  dateFrom: startOfMonth(now),
  dateTo: endOfMonth(now),
  type: 'all',
  status: 'all',
  categoryId: null,
  accountId: null,
  setDateRange: (dateFrom, dateTo) => set({ dateFrom, dateTo }),
  setType: (type) => set({ type }),
  setStatus: (status) => set({ status }),
  setCategoryId: (categoryId) => set({ categoryId }),
  setAccountId: (accountId) => set({ accountId }),
  resetFilters: () =>
    set({
      dateFrom: startOfMonth(new Date()),
      dateTo: endOfMonth(new Date()),
      type: 'all',
      status: 'all',
      categoryId: null,
      accountId: null,
    }),
}))
