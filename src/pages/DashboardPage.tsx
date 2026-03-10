import { useDashboard } from '@/hooks/useDashboard'
import { useAccountBalance } from '@/hooks/useAccounts'
import { useSmartPending, useUpcomingDueDates, useUpdateTransaction } from '@/hooks/useTransactions'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import { format, parseISO, startOfMonth, isSameMonth, addMonths } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { TrendingUp, TrendingDown, Clock, Wallet, CalendarClock, Calculator } from 'lucide-react'

const COLORS = [
  '#3b82f6', '#ef4444', '#f59e0b', '#10b981', '#8b5cf6',
  '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1',
]

export function DashboardPage() {
  const { data, isLoading } = useDashboard()
  const { data: accountBalance } = useAccountBalance()
  const { data: smartPending } = useSmartPending()
  const { data: upcoming } = useUpcomingDueDates()
  const updateTransaction = useUpdateTransaction()
  

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    )
  }

  // Build bar chart data (group by month)
  const monthlyMap: Record<string, { month: string; income: number; expense: number }> = {}
  data?.historical.forEach((t) => {
    const key = format(startOfMonth(parseISO(t.date)), 'yyyy-MM')
    const label = format(parseISO(t.date), 'MMM/yy', { locale: ptBR })
    if (!monthlyMap[key]) monthlyMap[key] = { month: label, income: 0, expense: 0 }
    if (t.type === 'income') monthlyMap[key].income += Number(t.amount)
    else monthlyMap[key].expense += Number(t.amount)
  })


  const barData = Object.entries(monthlyMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => v)

  // Build pie chart data
  const pieMap: Record<string, { name: string; value: number; color: string }> = {}
  data?.byCategory.forEach((t, i) => {
    const cat = (t as { fin_categories: { name: string; color: string | null } | null }).fin_categories
    const name = cat?.name ?? 'Sem categoria'
    if (!pieMap[name])
      pieMap[name] = { name, value: 0, color: cat?.color ?? COLORS[i % COLORS.length] }
    pieMap[name].value += Number(t.amount)
  })
  const pieData = Object.values(pieMap)

  const activeMonthLabel = data?.activeMonthKey
    ? format(parseISO(`${data.activeMonthKey}-01`), 'MMM/yy', { locale: ptBR })
    : ''

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Dashboard</h1>

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <SummaryCard
          title={`Saldo${activeMonthLabel ? ` — ${activeMonthLabel}` : ''}`}
          value={formatCurrency(data?.balance ?? 0)}
          icon={<Wallet className="h-5 w-5" />}
          className={data?.balance && data.balance >= 0 ? 'text-income' : 'text-expense'}
        />
        <SummaryCard
          title={`Receitas${activeMonthLabel ? ` — ${activeMonthLabel}` : ''}`}
          value={formatCurrency(data?.totalIncome ?? 0)}
          icon={<TrendingUp className="h-5 w-5 text-income" />}
          valueClass="text-income"
        />
        <SummaryCard
          title={`Despesas${activeMonthLabel ? ` — ${activeMonthLabel}` : ''}`}
          value={formatCurrency(data?.totalExpense ?? 0)}
          icon={<TrendingDown className="h-5 w-5 text-expense" />}
          valueClass="text-expense"
        />
        <SummaryCard
          title={`Pendentes${smartPending?.monthKey ? ` — ${format(parseISO(`${smartPending.monthKey}-01`), 'MMM/yy', { locale: ptBR })}` : ''}`}
          value={formatCurrency(smartPending?.totalAmount ?? 0)}
          icon={<Clock className="h-5 w-5 text-pending" />}
          valueClass="text-pending"
        />
        {(() => {
          const nextMonthLabel = format(addMonths(new Date(), 1), 'MMM/yy', { locale: ptBR })
          const projected = (data?.balance ?? 0) + (data?.totalIncome ?? 0) - (smartPending?.totalAmount ?? 0) 
          return (
            <SummaryCard
              title={`Projetado — ${nextMonthLabel}`}
              value={formatCurrency(projected)}
              icon={<Calculator className="h-5 w-5" />}
              className={projected >= 0 ? 'text-income' : 'text-expense'}
            />
          )
        })()}
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Receitas vs Despesas (6 meses)</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={barData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`} />
                <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                <Bar dataKey="income" name="Receitas" fill="hsl(142 76% 36%)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="Despesas" fill="hsl(0 84% 60%)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Despesas por Categoria</CardTitle>
          </CardHeader>
          <CardContent>
            {pieData.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Nenhuma despesa este mês</p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" outerRadius={90} dataKey="value" nameKey="name">
                    {pieData.map((entry, index) => (
                      <Cell key={index} fill={entry.color ?? COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Upcoming due dates */}
      {upcoming && upcoming.length > 0 && (() => {
        const now = new Date()
        const nextMonth = addMonths(now, 1)
        const thisMonthDues = upcoming.filter((t) => t.due_date && isSameMonth(parseISO(t.due_date), now))
        const nextMonthDues = upcoming.filter((t) => t.due_date && isSameMonth(parseISO(t.due_date), nextMonth))
        const groups = [
          { label: `Vencimentos — ${format(now, 'MMMM/yy', { locale: ptBR })}`, items: thisMonthDues },
          { label: `Vencimentos — ${format(nextMonth, 'MMMM/yy', { locale: ptBR })}`, items: nextMonthDues },
        ].filter((g) => g.items.length > 0)
        return (
          <div className="space-y-4">
            {groups.map((group) => (
              <Card key={group.label}>
                <CardHeader>
                  <CardTitle className="text-base flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <CalendarClock className="h-4 w-4 text-pending" />
                      {group.label} ({group.items.length})
                    </span>
                    <span className="text-sm font-normal text-expense">
                      Total: {formatCurrency(group.items.reduce((s, t) => s + Number(t.amount), 0))}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {group.items.map((t) => (
                      <div key={t.id} className="flex items-center justify-between rounded-md border p-3">
                        <div>
                          <p className="text-sm font-medium">{t.description}</p>
                          <p className="text-xs text-muted-foreground">
                            Vence: {t.due_date ? formatDate(t.due_date) : '—'}
                            {t.fin_categories && ` · ${t.fin_categories.name}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-expense">
                            {formatCurrency(Number(t.amount))}
                          </span>
                          <button
                            className="rounded border px-2 py-1 text-xs hover:bg-muted"
                            onClick={() => updateTransaction.mutate({ id: t.id, status: 'paid' })}
                          >
                            Pagar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      })()}

      {/* Pending — smart month */}
      {smartPending && smartPending.transactions.length > 0 && (() => {
        const monthLabel = smartPending.monthKey
          ? format(parseISO(`${smartPending.monthKey}-01`), 'MMMM/yy', { locale: ptBR })
          : ''
        return (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-pending" />
                  Pendentes — {monthLabel} ({smartPending.transactions.length})
                </span>
                <span className="text-sm font-normal text-expense">
                  Total: {formatCurrency(smartPending.totalAmount)}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {smartPending.transactions.map((t) => (
                  <div key={t.id} className="flex items-center justify-between rounded-md border p-3">
                    <div>
                      <p className="text-sm font-medium">{t.description}</p>
                      <p className="text-xs text-muted-foreground">
                        Vence: {t.due_date ? formatDate(t.due_date) : '—'}
                        {t.fin_categories && ` · ${t.fin_categories.name}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-expense">
                        {formatCurrency(Number(t.amount))}
                      </span>
                      <button
                        className="rounded border px-2 py-1 text-xs hover:bg-muted"
                        onClick={() => updateTransaction.mutate({ id: t.id, status: 'paid' })}
                      >
                        Pagar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )
      })()}
    </div>
  )
}

function SummaryCard({
  title,
  value,
  icon,
  valueClass,
  className,
}: {
  title: string
  value: string
  icon: React.ReactNode
  valueClass?: string
  className?: string
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-6">
        <div className="rounded-full bg-muted p-3">{icon}</div>
        <div>
          <p className="text-sm text-muted-foreground">{title}</p>
          <p className={`text-xl font-bold ${valueClass ?? ''} ${className ?? ''}`}>{value}</p>
        </div>
      </CardContent>
    </Card>
  )
}
