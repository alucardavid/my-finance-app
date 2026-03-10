import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useCreateTransaction, useUpdateTransaction } from '@/hooks/useTransactions'
import { useCategories } from '@/hooks/useCategories'
import { useAccounts } from '@/hooks/useAccounts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { format } from 'date-fns'
import type { TransactionWithRefs } from '@/types/database'

const schema = z.object({
  type: z.enum(['income', 'expense']),
  subtype: z.enum(['fixed', 'variable']).nullable().optional(),
  description: z.string().min(1, 'Obrigatório'),
  amount: z.string().min(1, 'Obrigatório'),
  date: z.string().min(1, 'Obrigatório'),
  status: z.enum(['paid', 'pending']),
  category_id: z.string().nullable().optional(),
  payment_method_id: z.string().nullable().optional(),
  place: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  total_plots: z.string().nullable().optional(),
  current_plot: z.string().nullable().optional(),
  due_date: z.string().nullable().optional(),
})

type FormData = z.infer<typeof schema>

interface Props {
  transaction: TransactionWithRefs | null
  onClose: () => void
}

export function TransactionForm({ transaction, onClose }: Props) {
  const create = useCreateTransaction()
  const update = useUpdateTransaction()
  const { data: categories } = useCategories()
  const { data: accounts } = useAccounts()

  // Flatten payment methods from all accounts
  const paymentMethods = accounts?.flatMap((a) =>
    (a as { fin_payment_methods?: { id: string; name: string }[] }).fin_payment_methods?.map((pm) => ({
      ...pm,
      accountName: a.name,
    })) ?? []
  ) ?? []

  const {
    register,
    handleSubmit,
    control,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: transaction
      ? {
          type: transaction.type,
          subtype: transaction.subtype ?? undefined,
          description: transaction.description,
          amount: String(transaction.amount),
          date: format(new Date(transaction.date), 'yyyy-MM-dd'),
          status: transaction.status,
          category_id: transaction.category_id ?? undefined,
          payment_method_id: transaction.payment_method_id ?? undefined,
          place: transaction.place ?? undefined,
          source: transaction.source ?? undefined,
          total_plots: transaction.total_plots ? String(transaction.total_plots) : undefined,
          current_plot: transaction.current_plot ? String(transaction.current_plot) : undefined,
          due_date: transaction.due_date ? format(new Date(transaction.due_date), 'yyyy-MM-dd') : undefined,
        }
      : {
          type: 'expense',
          status: 'paid',
          date: format(new Date(), 'yyyy-MM-dd'),
        },
  })

  const txType = watch('type')
  const subtype = watch('subtype')

  async function onSubmit(data: FormData) {
    const payload = {
      type: data.type,
      subtype: data.subtype ?? null,
      description: data.description,
      amount: parseFloat(data.amount.replace(',', '.')),
      date: data.date,
      status: data.status,
      category_id: data.category_id ?? null,
      payment_method_id: data.payment_method_id ?? null,
      place: data.place ?? null,
      source: data.source ?? null,
      total_plots: data.total_plots ? parseInt(data.total_plots) : null,
      current_plot: data.current_plot ? parseInt(data.current_plot) : null,
      due_date: data.due_date ?? null,
    }

    if (transaction) {
      await update.mutateAsync({ id: transaction.id, ...payload })
    } else {
      await create.mutateAsync(payload)
    }
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{transaction ? 'Editar Transação' : 'Nova Transação'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Type */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Tipo</Label>
              <Controller
                control={control}
                name="type"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="income">Receita</SelectItem>
                      <SelectItem value="expense">Despesa</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            {txType === 'expense' && (
              <div className="space-y-1">
                <Label>Subtipo</Label>
                <Controller
                  control={control}
                  name="subtype"
                  render={({ field }) => (
                    <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v || null)}>
                      <SelectTrigger><SelectValue placeholder="Nenhum" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">Nenhum</SelectItem>
                        <SelectItem value="fixed">Fixo</SelectItem>
                        <SelectItem value="variable">Variável</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            )}
          </div>

          {/* Description */}
          <div className="space-y-1">
            <Label htmlFor="description">Descrição</Label>
            <Input id="description" {...register('description')} />
            {errors.description && <p className="text-xs text-destructive">{errors.description.message}</p>}
          </div>

          {/* Amount + Date */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="amount">Valor (R$)</Label>
              <Input id="amount" placeholder="0,00" {...register('amount')} />
              {errors.amount && <p className="text-xs text-destructive">{errors.amount.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="date">Data</Label>
              <Input id="date" type="date" {...register('date')} />
              {errors.date && <p className="text-xs text-destructive">{errors.date.message}</p>}
            </div>
          </div>

          {/* Status */}
          <div className="space-y-1">
            <Label>Status</Label>
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="paid">Pago</SelectItem>
                    <SelectItem value="pending">Pendente</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {/* Category */}
          <div className="space-y-1">
            <Label>Categoria</Label>
            <Controller
              control={control}
              name="category_id"
              render={({ field }) => (
                <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v || null)}>
                  <SelectTrigger><SelectValue placeholder="Selecionar..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Sem categoria</SelectItem>
                    {categories
                      ?.filter((c) => c.type === txType || true)
                      .map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {/* Payment method */}
          <div className="space-y-1">
            <Label>Forma de Pagamento</Label>
            <Controller
              control={control}
              name="payment_method_id"
              render={({ field }) => (
                <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v || null)}>
                  <SelectTrigger><SelectValue placeholder="Selecionar..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Nenhuma</SelectItem>
                    {paymentMethods.map((pm) => (
                      <SelectItem key={pm.id} value={pm.id}>
                        {pm.name} ({pm.accountName})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {/* Place (variable expenses) */}
          {txType === 'expense' && subtype !== 'fixed' && (
            <div className="space-y-1">
              <Label htmlFor="place">Local / Estabelecimento</Label>
              <Input id="place" {...register('place')} />
            </div>
          )}

          {/* Source (income) */}
          {txType === 'income' && (
            <div className="space-y-1">
              <Label htmlFor="source">Fonte</Label>
              <Input id="source" placeholder="Ex: Salário, Gov, Freelance..." {...register('source')} />
            </div>
          )}

          {/* Plots (fixed expenses) */}
          {subtype === 'fixed' && (
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="total_plots">Total de Parcelas</Label>
                <Input id="total_plots" type="number" min={1} {...register('total_plots')} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="current_plot">Parcela Atual</Label>
                <Input id="current_plot" type="number" min={1} {...register('current_plot')} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="due_date">Vencimento</Label>
                <Input id="due_date" type="date" {...register('due_date')} />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Salvando...' : transaction ? 'Salvar' : 'Criar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
