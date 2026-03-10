import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/authStore'
import type { Account } from '@/types/database'

export function useAccounts() {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: ['accounts', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('fin_accounts')
        .select('*, fin_payment_methods(*)')
        .eq('auth_uid', user!.id)
        .order('name')
      if (error) throw error
      return data
    },
    enabled: !!user,
  })
}

export function useCreateAccount() {
  const qc = useQueryClient()
  const user = useAuthStore((s) => s.user)
  return useMutation({
    mutationFn: async (values: Omit<Account, 'id' | 'created_at' | 'updated_at' | 'auth_uid'>) => {
      const { data, error } = await supabase
        .from('fin_accounts')
        .insert({ ...values, auth_uid: user!.id })
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounts'] }),
  })
}

export function useUpdateAccount() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...values }: Partial<Account> & { id: string }) => {
      const { data, error } = await supabase
        .from('fin_accounts')
        .update({ ...values, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounts'] }),
  })
}

export function useDeleteAccount() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('fin_accounts').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounts'] }),
  })
}

/** Returns the real balance across all active accounts:
 *  sum(initial_value) + sum(paid incomes) - sum(paid expenses), all-time. */
export function useAccountBalance() {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: ['account-balance', user?.id],
    queryFn: async () => {
      const [{ data: accounts, error: e1 }, { data: txns, error: e2 }] = await Promise.all([
        supabase
          .from('fin_accounts')
          .select('initial_value')
          .eq('auth_uid', user!.id)
          .eq('active', true),
        supabase
          .from('fin_transactions')
          .select('type, amount')
          .eq('auth_uid', user!.id)
          .eq('status', 'paid'),
      ])
      if (e1) throw e1
      if (e2) throw e2

      const initialSum = (accounts ?? []).reduce((s, a) => s + Number(a.initial_value), 0)
      const paidIncome = (txns ?? []).filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0)
      const paidExpense = (txns ?? []).filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0)

      return { realBalance: initialSum + paidIncome - paidExpense }
    },
    enabled: !!user,
  })
}
