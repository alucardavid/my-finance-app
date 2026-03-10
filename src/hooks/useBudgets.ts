import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/authStore'
import type { Budget } from '@/types/database'

export function useBudgets(month: number, year: number) {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: ['budgets', user?.id, month, year],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('fin_budgets')
        .select('*, fin_categories(*)')
        .eq('auth_uid', user!.id)
        .eq('month', month)
        .eq('year', year)
      if (error) throw error
      return data
    },
    enabled: !!user,
  })
}

export function useUpsertBudget() {
  const qc = useQueryClient()
  const user = useAuthStore((s) => s.user)
  return useMutation({
    mutationFn: async (values: Omit<Budget, 'id' | 'created_at' | 'updated_at' | 'auth_uid'>) => {
      const { data, error } = await supabase
        .from('fin_budgets')
        .upsert({ ...values, auth_uid: user!.id }, { onConflict: 'auth_uid,category_id,month,year' })
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['budgets', undefined, v.month, v.year] }),
  })
}

export function useDeleteBudget() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('fin_budgets').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['budgets'] }),
  })
}
