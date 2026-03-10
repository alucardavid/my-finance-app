import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/authStore'
import { format, subMonths, startOfMonth, endOfMonth, addMonths, parseISO } from 'date-fns'

export function useDashboard() {
  const user = useAuthStore((s) => s.user)
  const now = new Date()

  return useQuery({
    queryKey: ['dashboard', user?.id, now.getMonth(), now.getFullYear()],
    queryFn: async () => {
      const monthEnd = format(endOfMonth(now), 'yyyy-MM-dd')

      // Last 6 months for bar chart — includes category info for pie
      const sixMonthsAgo = format(startOfMonth(subMonths(now, 5)), 'yyyy-MM-dd')
      const { data: historical, error: e1 } = await supabase
        .from('fin_transactions')
        .select('date, type, amount, status, fin_categories(name, color)')
        .eq('auth_uid', user!.id)
        .gte('date', sixMonthsAgo)
        .lte('date', monthEnd)
      if (e1) throw e1

      const rows = historical ?? []

      // Determine the "active" month: current month if it has data, otherwise the most recent month with data
      const currentMonthKey = format(startOfMonth(now), 'yyyy-MM')
      const monthKeys = [...new Set(rows.map((t) => format(parseISO(t.date), 'yyyy-MM')))].sort()
      const activeMonthKey =
        monthKeys.includes(currentMonthKey) ? currentMonthKey : (monthKeys[monthKeys.length - 1] ?? currentMonthKey)

      const activeRows = rows.filter((t) => format(parseISO(t.date), 'yyyy-MM') === activeMonthKey)

      const totalIncome = activeRows
        .filter((t) => t.type === 'income')
        .reduce((s, t) => s + Number(t.amount), 0)

      const totalExpense = activeRows
        .filter((t) => t.type === 'expense')
        .reduce((s, t) => s + Number(t.amount), 0)

      const totalPending = activeRows
        .filter((t) => t.status === 'pending')
        .reduce((s, t) => s + Number(t.amount), 0)

      const pendingIncome = activeRows
        .filter((t) => t.status === 'pending' && t.type === 'income')
        .reduce((s, t) => s + Number(t.amount), 0)

      const pendingExpenses = activeRows
        .filter((t) => t.status === 'pending' && t.type === 'expense')
        .reduce((s, t) => s + Number(t.amount), 0)

      // Next month pending income & expenses (for projected balance card)
      const nextMonthStart = format(startOfMonth(addMonths(now, 1)), 'yyyy-MM-dd')
      const nextMonthEnd = format(endOfMonth(addMonths(now, 1)), 'yyyy-MM-dd')
      const { data: nextMonthTxns, error: e2 } = await supabase
        .from('fin_transactions')
        .select('type, amount')
        .eq('auth_uid', user!.id)
        .eq('status', 'pending')
        .gte('date', nextMonthStart)
        .lte('date', nextMonthEnd)
      if (e2) throw e2

      const nextMonthPendingIncome = (nextMonthTxns ?? [])
        .filter((t) => t.type === 'income')
        .reduce((s, t) => s + Number(t.amount), 0)

      const nextMonthPendingExpenses = (nextMonthTxns ?? [])
        .filter((t) => t.type === 'expense')
        .reduce((s, t) => s + Number(t.amount), 0)

      // By category for pie — expenses in the active month
      const byCategory = activeRows.filter((t) => t.type === 'expense')
      
      const { data: accounts, error: e3 } = await supabase
        .from('fin_accounts')
        .select('initial_value')
        .eq('auth_uid', user!.id)
        .eq('active', true)
      if (e3) throw e3

      const initialBalance = (accounts ?? []).reduce((s, a) => s + Number(a.initial_value), 0)

      return {
        totalIncome,
        totalExpense,
        totalPending,
        pendingIncome,
        pendingExpenses,
        nextMonthPendingIncome,
        nextMonthPendingExpenses,
        balance: initialBalance,
        activeMonthKey,
        historical: rows,
        byCategory,
      }
    },
    enabled: !!user,
  })
}
