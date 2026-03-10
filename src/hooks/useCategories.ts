import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/authStore'
import type { Category } from '@/types/database'

export function useCategories(type?: 'income' | 'expense') {
  const user = useAuthStore((s) => s.user)
  return useQuery({
    queryKey: ['categories', user?.id, type],
    queryFn: async () => {
      let query = supabase
        .from('fin_categories')
        .select('*')
        .eq('auth_uid', user!.id)
        .order('name')
      if (type) query = query.eq('type', type)
      const { data, error } = await query
      if (error) throw error
      return data
    },
    enabled: !!user,
  })
}

export function useCreateCategory() {
  const qc = useQueryClient()
  const user = useAuthStore((s) => s.user)
  return useMutation({
    mutationFn: async (values: Omit<Category, 'id' | 'created_at' | 'updated_at' | 'auth_uid'>) => {
      const { data, error } = await supabase
        .from('fin_categories')
        .insert({ ...values, auth_uid: user!.id })
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['categories'] }),
  })
}

export function useUpdateCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...values }: Partial<Category> & { id: string }) => {
      const { data, error } = await supabase
        .from('fin_categories')
        .update({ ...values, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['categories'] }),
  })
}

export function useDeleteCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('fin_categories').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['categories'] }),
  })
}
