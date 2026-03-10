import { useState } from 'react'
import { useBudgets, useUpsertBudget, useDeleteBudget } from '@/hooks/useBudgets'
import { useCategories } from '@/hooks/useCategories'
import { useTransactions } from '@/hooks/useTransactions'
import { formatCurrency } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Plus, Trash2, AlertTriangle } from 'lucide-react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { format, addMonths, subMonths } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useFilterStore } from '@/store/filterStore'

const schema = z.object({
  category_id: z.string().min(1, 'Obrigatório'),
  amount_limit: z.string().min(1, 'Obrigatório'),
})

type FormData = z.infer<typeof schema>

export function BudgetsPage() {
  const [showForm, setShowForm] = useState(false)
  const [refDate, setRefDate] = useState(new Date())
  const month = refDate.getMonth() + 1
  const year = refDate.getFullYear()

  const { data: budgets } = useBudgets(month, year)
  const { data: categories } = useCategories('expense')
  const upsert = useUpsertBudget()
  const remove = useDeleteBudget()

  // Get current month expenses from filter store via transactions
  useFilterStore()
  const { data: transactions } = useTransactions()

  // Compute spent per category for this month
  const spentByCategory: Record<string, number> = {}
  transactions?.forEach((t) => {
    if (t.type === 'expense' && t.category_id) {
      spentByCategory[t.category_id] = (spentByCategory[t.category_id] ?? 0) + Number(t.amount)
    }
  })

  const { register, handleSubmit, control, reset, formState: { errors, isSubmitting } } =
    useForm<FormData>({ resolver: zodResolver(schema) })

  function prevMonth() {
    setRefDate(subMonths(refDate, 1))
  }
  function nextMonth() {
    setRefDate(addMonths(refDate, 1))
  }

  async function onSubmit(data: FormData) {
    await upsert.mutateAsync({
      category_id: data.category_id,
      amount_limit: parseFloat(data.amount_limit.replace(',', '.')),
      month,
      year,
    })
    setShowForm(false)
    reset()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Metas / Orçamento</h1>
        <Button onClick={() => { reset(); setShowForm(true) }}>
          <Plus className="mr-2 h-4 w-4" /> Nova Meta
        </Button>
      </div>

      {/* Month navigator */}
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={prevMonth}>&lt;</Button>
        <span className="text-sm font-medium capitalize">
          {format(refDate, 'MMMM yyyy', { locale: ptBR })}
        </span>
        <Button variant="outline" size="sm" onClick={nextMonth}>&gt;</Button>
      </div>

      {!budgets?.length ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Nenhuma meta cadastrada para este mês.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {budgets.map((budget) => {
            const spent = spentByCategory[budget.category_id] ?? 0
            const pct = Math.min((spent / budget.amount_limit) * 100, 100)
            const over = spent > budget.amount_limit
            const cat = (budget as { fin_categories?: { name: string; color: string | null } }).fin_categories

            return (
              <Card key={budget.id} className={over ? 'border-expense' : ''}>
                <CardContent className="p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {over && <AlertTriangle className="h-4 w-4 text-expense" />}
                      <span className="font-medium">{cat?.name ?? 'Categoria'}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm text-muted-foreground">
                        {formatCurrency(spent)} / {formatCurrency(budget.amount_limit)}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive hover:text-destructive"
                        onClick={() => remove.mutate(budget.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <Progress
                    value={pct}
                    className={over ? '[&>div]:bg-expense' : pct > 80 ? '[&>div]:bg-pending' : ''}
                  />
                  <p className={`mt-1 text-right text-xs ${over ? 'text-expense font-semibold' : 'text-muted-foreground'}`}>
                    {over
                      ? `Excedido em ${formatCurrency(spent - budget.amount_limit)}`
                      : `${Math.round(pct)}% utilizado`}
                  </p>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <Dialog open={showForm} onOpenChange={(o) => !o && setShowForm(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova Meta — {format(refDate, 'MMMM yyyy', { locale: ptBR })}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1">
              <Label>Categoria de Despesa</Label>
              <Controller
                control={control}
                name="category_id"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger><SelectValue placeholder="Selecionar..." /></SelectTrigger>
                    <SelectContent>
                      {categories?.map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.category_id && <p className="text-xs text-destructive">{errors.category_id.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="amount_limit">Limite (R$)</Label>
              <Input id="amount_limit" placeholder="0,00" {...register('amount_limit')} />
              {errors.amount_limit && <p className="text-xs text-destructive">{errors.amount_limit.message}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>Cancelar</Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Salvando...' : 'Salvar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
