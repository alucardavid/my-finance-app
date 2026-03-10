import { useState } from 'react'
import { useTransactions, useDeleteTransaction, useUpdateTransaction } from '@/hooks/useTransactions'
import { useCategories } from '@/hooks/useCategories'
import { useFilterStore } from '@/store/filterStore'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TransactionForm } from '@/components/transactions/TransactionForm'
import { NubankImportDialog } from '@/components/transactions/NubankImportDialog'
import { Pencil, Trash2, Plus, Filter, Download, Upload } from 'lucide-react'
import { format, startOfMonth, endOfMonth, subMonths, addMonths } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { exportToExcel, exportToPDF } from '@/lib/export'
import type { TransactionWithRefs } from '@/types/database'

export function TransactionsPage() {
  const [showForm, setShowForm] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [editing, setEditing] = useState<TransactionWithRefs | null>(null)
  const { data: transactions, isLoading } = useTransactions()
  const { data: categories } = useCategories()
  const deleteTransaction = useDeleteTransaction()
  const updateTransaction = useUpdateTransaction()
  const {
    dateFrom, type, status, categoryId,
    setDateRange, setType, setStatus, setCategoryId, resetFilters,
  } = useFilterStore()

  function prevMonth() {
    const prev = subMonths(dateFrom, 1)
    setDateRange(startOfMonth(prev), endOfMonth(prev))
  }
  function nextMonth() {
    const next = addMonths(dateFrom, 1)
    setDateRange(startOfMonth(next), endOfMonth(next))
  }

  async function handleMarkPaid(t: TransactionWithRefs) {
    await updateTransaction.mutateAsync({ id: t.id, status: 'paid' })
  }

  const totalIncome = transactions?.filter(t => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0) ?? 0
  const totalExpense = transactions?.filter(t => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0) ?? 0

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Transações</h1>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowImport(true)}
          >
            <Upload className="mr-1 h-4 w-4" /> Nubank
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportToExcel(transactions as TransactionWithRefs[])}
          >
            <Download className="mr-1 h-4 w-4" /> Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportToPDF(
                transactions as TransactionWithRefs[],
                format(dateFrom, 'MMMM yyyy', { locale: ptBR })
              )
            }
          >
            <Download className="mr-1 h-4 w-4" /> PDF
          </Button>
          <Button onClick={() => { setEditing(null); setShowForm(true) }}>
            <Plus className="mr-2 h-4 w-4" /> Nova Transação
          </Button>
        </div>
      </div>

      {/* Month navigator */}
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={prevMonth}>&lt;</Button>
        <span className="text-sm font-medium capitalize">
          {format(dateFrom, 'MMMM yyyy', { locale: ptBR })}
        </span>
        <Button variant="outline" size="sm" onClick={nextMonth}>&gt;</Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-wrap gap-3 p-4">
          <Filter className="mt-2 h-4 w-4 text-muted-foreground" />
          <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="income">Receitas</SelectItem>
              <SelectItem value="expense">Despesas</SelectItem>
            </SelectContent>
          </Select>

          <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="paid">Pago</SelectItem>
              <SelectItem value="pending">Pendente</SelectItem>
            </SelectContent>
          </Select>

          <Select value={categoryId ?? 'all'} onValueChange={(v) => setCategoryId(v === 'all' ? null : v)}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="Categoria" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas categorias</SelectItem>
              {categories?.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button variant="ghost" size="sm" onClick={resetFilters}>Limpar filtros</Button>
        </CardContent>
      </Card>

      {/* Summary row */}
      <div className="flex flex-wrap gap-4">
        <div className="text-sm">
          Receitas: <span className="font-semibold text-income">{formatCurrency(totalIncome)}</span>
        </div>
        <div className="text-sm">
          Despesas: <span className="font-semibold text-expense">{formatCurrency(totalExpense)}</span>
        </div>
        <div className="text-sm">
          Saldo: <span className={`font-semibold ${totalIncome - totalExpense >= 0 ? 'text-income' : 'text-expense'}`}>
            {formatCurrency(totalIncome - totalExpense)}
          </span>
        </div>
      </div>

      {/* Transaction list */}
      {isLoading ? (
        <div className="flex h-40 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : !transactions?.length ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Nenhuma transação encontrada.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{transactions.length} transações</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {transactions.map((t) => (
                <div key={t.id} className="flex items-center justify-between px-6 py-3 hover:bg-muted/30">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium">{t.description}</p>
                      {t.total_plots && t.total_plots > 1 && (
                        <span className="text-xs text-muted-foreground">
                          {t.current_plot}/{t.total_plots}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <p className="text-xs text-muted-foreground">{formatDate(t.date)}</p>
                      {t.fin_categories && (
                        <span className="text-xs text-muted-foreground">· {t.fin_categories.name}</span>
                      )}
                      {t.place && (
                        <span className="text-xs text-muted-foreground">· {t.place}</span>
                      )}
                    </div>
                  </div>
                  <div className="ml-4 flex shrink-0 items-center gap-3">
                    <Badge variant={t.status === 'pending' ? 'pending' : t.type === 'income' ? 'income' : 'expense'}>
                      {t.status === 'pending' ? 'Pendente' : 'Pago'}
                    </Badge>
                    <span className={`text-sm font-semibold ${t.type === 'income' ? 'text-income' : 'text-expense'}`}>
                      {t.type === 'expense' ? '-' : '+'}{formatCurrency(Number(t.amount))}
                    </span>
                    {t.status === 'pending' && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-xs"
                        onClick={() => handleMarkPaid(t as TransactionWithRefs)}
                      >
                        Pagar
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => { setEditing(t as TransactionWithRefs); setShowForm(true) }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive"
                      onClick={() => deleteTransaction.mutate(t.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {showForm && (
        <TransactionForm
          transaction={editing}
          onClose={() => { setShowForm(false); setEditing(null) }}
        />
      )}
      {showImport && (
        <NubankImportDialog onClose={() => setShowImport(false)} />
      )}
    </div>
  )
}
