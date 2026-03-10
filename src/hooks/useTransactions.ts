import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/authStore'
import { useFilterStore } from '@/store/filterStore'
import { format, startOfMonth, endOfMonth, addMonths, parseISO, isSameMonth } from 'date-fns'
import type { Transaction } from '@/types/database'

export function useTransactions() {
  const user = useAuthStore((s) => s.user)
  const { dateFrom, dateTo, type, status, categoryId, accountId } = useFilterStore()

  return useQuery({
    queryKey: ['transactions', user?.id, dateFrom, dateTo, type, status, categoryId, accountId],
    queryFn: async () => {
      let query = supabase
        .from('fin_transactions')
        .select(`
          *,
          fin_categories(*),
          fin_payment_methods(*, fin_accounts(*))
        `)
        .eq('auth_uid', user!.id)
        .gte('date', format(dateFrom, 'yyyy-MM-dd'))
        .lte('date', format(dateTo, 'yyyy-MM-dd'))
        .order('date', { ascending: false })

      if (type !== 'all') query = query.eq('type', type)
      if (status !== 'all') query = query.eq('status', status)
      if (categoryId) query = query.eq('category_id', categoryId)
      if (accountId) {
        // filter by account via payment_method join handled client-side
      }

      const { data, error } = await query
      if (error) throw error
      return data
    },
    enabled: !!user,
  })
}

export function useUpcomingDueDates() {
  const user = useAuthStore((s) => s.user)
  const now = new Date()
  return useQuery({
    queryKey: ['transactions-upcoming-due', user?.id, now.getMonth(), now.getFullYear()],
    queryFn: async () => {
      const today = format(now, 'yyyy-MM-dd')
      const endNextMonth = format(new Date(now.getFullYear(), now.getMonth() + 2, 0), 'yyyy-MM-dd')
      const { data, error } = await supabase
        .from('fin_transactions')
        .select('*, fin_categories(*), fin_payment_methods(*, fin_accounts(*))')
        .eq('auth_uid', user!.id)
        .eq('status', 'pending')
        .eq('type', 'expense')
        .gte('due_date', today)
        .lte('due_date', endNextMonth)
        .order('due_date')
      if (error) throw error
      return data
    },
    enabled: !!user,
  })
}

export function usePendingTransactions() {
  const user = useAuthStore((s) => s.user)
  const now = new Date()
  return useQuery({
    queryKey: ['transactions-pending', user?.id, now.getMonth(), now.getFullYear()],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('fin_transactions')
        .select('*, fin_categories(*), fin_payment_methods(*, fin_accounts(*))')
        .eq('auth_uid', user!.id)
        .eq('status', 'pending')
        .gte('date', format(new Date(now.getFullYear(), now.getMonth(), 1), 'yyyy-MM-dd'))
        .lte('date', format(new Date(now.getFullYear(), now.getMonth() + 1, 0), 'yyyy-MM-dd'))
        .order('date')
      if (error) throw error
      return data
    },
    enabled: !!user,
  })
}

export function useSmartPending() {
  const user = useAuthStore((s) => s.user)
  const now = new Date()
  return useQuery({
    queryKey: ['transactions-smart-pending', user?.id, now.getMonth(), now.getFullYear()],
    queryFn: async () => {
      const rangeStart = format(startOfMonth(now), 'yyyy-MM-dd')
      const rangeEnd = format(endOfMonth(addMonths(now, 1)), 'yyyy-MM-dd')
      const { data, error } = await supabase
        .from('fin_transactions')
        .select('*, fin_categories(*), fin_payment_methods(*, fin_accounts(*))')
        .eq('auth_uid', user!.id)
        .eq('status', 'pending')
        .eq('type', 'expense')
        .gte('due_date', rangeStart)
        .lte('due_date', rangeEnd)
        .order('due_date')
      if (error) throw error

      const rows = data ?? []
      const currentMonthRows = rows.filter(
        (t) => t.due_date && isSameMonth(parseISO(t.due_date), now),
      )
      const nextMonthRows = rows.filter(
        (t) => t.due_date && isSameMonth(parseISO(t.due_date), addMonths(now, 1)),
      )

      const targetRows = currentMonthRows.length > 0 ? currentMonthRows : nextMonthRows
      const targetMonth = currentMonthRows.length > 0 ? now : addMonths(now, 1)

      return {
        transactions: targetRows,
        totalAmount: targetRows.reduce((s, t) => s + Number(t.amount), 0),
        monthKey: format(startOfMonth(targetMonth), 'yyyy-MM'),
      }
    },
    enabled: !!user,
  })
}

export function useCreateTransaction() {
  const qc = useQueryClient()
  const user = useAuthStore((s) => s.user)
  return useMutation({
    mutationFn: async (values: Omit<Transaction, 'id' | 'created_at' | 'updated_at' | 'auth_uid'>) => {
      const { data, error } = await supabase
        .from('fin_transactions')
        .insert({ ...values, auth_uid: user!.id })
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transactions'] })
      qc.invalidateQueries({ queryKey: ['transactions-pending'] })
      qc.invalidateQueries({ queryKey: ['transactions-smart-pending'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export function useUpdateTransaction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...values }: Partial<Transaction> & { id: string }) => {
      const { data, error } = await supabase
        .from('fin_transactions')
        .update({ ...values, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transactions'] })
      qc.invalidateQueries({ queryKey: ['transactions-pending'] })
      qc.invalidateQueries({ queryKey: ['transactions-smart-pending'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export function useDeleteTransaction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('fin_transactions').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transactions'] })
      qc.invalidateQueries({ queryKey: ['transactions-pending'] })
      qc.invalidateQueries({ queryKey: ['transactions-smart-pending'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export type ImportTransactionRow = Omit<Transaction, 'id' | 'created_at' | 'updated_at' | 'auth_uid'>

export function useImportTransactions() {
  const qc = useQueryClient()
  const user = useAuthStore((s) => s.user)
  return useMutation({
    mutationFn: async (rows: ImportTransactionRow[]) => {
      const payload = rows.map((r) => ({ ...r, auth_uid: user!.id }))
      const { data, error } = await supabase
        .from('fin_transactions')
        .insert(payload)
        .select()
      if (error) throw error
      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transactions'] })
      qc.invalidateQueries({ queryKey: ['transactions-pending'] })
      qc.invalidateQueries({ queryKey: ['transactions-smart-pending'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}
