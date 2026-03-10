import { useRef, useState } from 'react'
import { useCategories, useCreateCategory } from '@/hooks/useCategories'
import { useAccounts } from '@/hooks/useAccounts'
import { useImportTransactions } from '@/hooks/useTransactions'
import { parseNubankCSV, predictCategory, normalizeDesc, type ParsedNubankRow } from '@/lib/nubank'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/authStore'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { formatCurrency } from '@/lib/utils'
import { Wand2 } from 'lucide-react'

type Step = 'idle' | 'checking' | 'preview' | 'importing' | 'done'

interface PreviewRow extends ParsedNubankRow {
  isDuplicate: boolean
  checked: boolean
  category_id: string  // '__none__' = sem categoria, or UUID
  predicted: boolean   // true = auto-predicted from history
}

interface Props {
  onClose: () => void
}

export function NubankImportDialog({ onClose }: Props) {
  const user = useAuthStore((s) => s.user)
  const { data: categories } = useCategories()
  const { data: accounts } = useAccounts()
  const importMutation = useImportTransactions()
  const createCategory = useCreateCategory()

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>('idle')
  const [error, setError] = useState<string | null>(null)
  const [rows, setRows] = useState<PreviewRow[]>([])
  const [bulkCategoryId, setBulkCategoryId] = useState<string>('__none__')
  const [paymentMethodId, setPaymentMethodId] = useState<string>('__none__')
  const [status, setStatus] = useState<'paid' | 'pending'>('paid')
  const [importedCount, setImportedCount] = useState(0)

  const paymentMethods =
    accounts?.flatMap((a) =>
      (a as { fin_payment_methods?: { id: string; name: string }[] }).fin_payment_methods?.map((pm) => ({
        ...pm,
        accountName: a.name,
      })) ?? []
    ) ?? []

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setError(null)
    setStep('checking')

    try {
      const text = await file.text()
      const parsed = parseNubankCSV(text)

      if (parsed.length === 0) {
        setError('Nenhuma transação válida encontrada no arquivo. Verifique se é um extrato Nubank.')
        setStep('idle')
        return
      }

      // Run duplicate check, semantic range check, and history query in parallel
      const sourceKeys = parsed.map((r) => r.sourceKey)
      const minDate = parsed.reduce((m, r) => (r.date < m ? r.date : m), parsed[0].date)
      const maxDate = parsed.reduce((m, r) => (r.date > m ? r.date : m), parsed[0].date)

      const [
        { data: existing, error: dbErr },
        { data: rangeData },
        { data: history },
      ] = await Promise.all([
        supabase
          .from('fin_transactions')
          .select('source')
          .eq('auth_uid', user!.id)
          .in('source', sourceKeys),
        supabase
          .from('fin_transactions')
          .select('date, amount, description')
          .eq('auth_uid', user!.id)
          .gte('date', minDate)
          .lte('date', maxDate),
        supabase
          .from('fin_transactions')
          .select('description, category_id')
          .eq('auth_uid', user!.id)
          .not('category_id', 'is', null),
      ])
      if (dbErr) throw dbErr

      const existingBySource = new Set((existing ?? []).map((r) => r.source))
      const rangeRows = rangeData ?? []
      const historyRows = (history ?? []) as { description: string; category_id: string }[]

      function isDuplicate(r: ParsedNubankRow): boolean {
        // 1. Exact source-key match (covers previous imports)
        if (existingBySource.has(r.sourceKey)) return true
        // 2. Semantic match: same date + same amount + same normalized description
        //    (covers manually added transactions with no source field)
        const normDesc = normalizeDesc(r.description)
        return rangeRows.some(
          (e) =>
            e.date === r.date &&
            Math.abs(Number(e.amount) - r.amount) < 0.005 &&
            normalizeDesc(e.description) === normDesc
        )
      }

      const preview: PreviewRow[] = parsed.map((r) => {
        const dup = isDuplicate(r)
        const predictedCat = predictCategory(r.description, historyRows)
        return {
          ...r,
          isDuplicate: dup,
          checked: !dup,
          category_id: predictedCat ?? '__none__',
          predicted: predictedCat !== null,
        }
      })

      setRows(preview)
      setStep('preview')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao processar o arquivo.')
      setStep('idle')
    }

    e.target.value = ''
  }

  function toggleRow(idx: number) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, checked: !r.checked } : r)))
  }

  function toggleAll(checked: boolean) {
    setRows((prev) => prev.map((r) => ({ ...r, checked })))
  }

  function updateRowCategory(idx: number, catId: string) {
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, category_id: catId, predicted: false } : r))
    )
  }

  function applyBulkCategory() {
    if (bulkCategoryId === '__none__') return
    setRows((prev) =>
      prev.map((r) =>
        r.category_id === '__none__' ? { ...r, category_id: bulkCategoryId, predicted: false } : r
      )
    )
  }

  async function handleImport() {
    const selected = rows.filter((r) => r.checked)
    if (selected.length === 0) return

    setStep('importing')
    try {
      await importMutation.mutateAsync(
        selected.map((r) => ({
          date: r.date,
          description: r.description,
          amount: r.amount,
          type: r.type,
          subtype: null,
          status,
          category_id: r.category_id === '__none__' ? null : r.category_id,
          payment_method_id: paymentMethodId === '__none__' ? null : paymentMethodId,
          source: r.sourceKey,
          place: null,
          total_plots: null,
          current_plot: null,
          due_date: null,
        }))
      )
      setImportedCount(selected.length)
      setStep('done')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao importar transações.')
      setStep('preview')
    }
  }

  const checkedCount = rows.filter((r) => r.checked).length
  const allChecked = rows.length > 0 && checkedCount === rows.length
  const someChecked = checkedCount > 0 && checkedCount < rows.length
  const predictedCount = rows.filter((r) => r.predicted).length

  function CategorySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
    const [adding, setAdding] = useState(false)
    const [newName, setNewName] = useState('')
    const [saving, setSaving] = useState(false)

    function handleSelectChange(v: string) {
      if (v === '__add_new__') {
        setAdding(true)
        return
      }
      onChange(v)
    }

    async function handleCreate() {
      const name = newName.trim()
      if (!name) return
      setSaving(true)
      try {
        const created = await createCategory.mutateAsync({ name, type: 'expense', color: null, show: true })
        onChange(created.id)
        setAdding(false)
        setNewName('')
      } finally {
        setSaving(false)
      }
    }

    if (adding) {
      return (
        <div className="flex items-center gap-1">
          <Input
            autoFocus
            className="h-7 text-xs"
            placeholder="Nome da categoria"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate()
              if (e.key === 'Escape') { setAdding(false); setNewName('') }
            }}
          />
          <Button
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={saving || !newName.trim()}
            onClick={handleCreate}
          >
            {saving ? '...' : 'OK'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => { setAdding(false); setNewName('') }}
          >
            ✕
          </Button>
        </div>
      )
    }

    return (
      <Select value={value} onValueChange={handleSelectChange}>
        <SelectTrigger className="h-7 min-w-0 text-xs">
          <SelectValue placeholder="Desconhecida" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">Desconhecida</SelectItem>
          {categories?.map((c) => (
            <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
          ))}
          <SelectItem value="__add_new__" className="text-primary font-medium">
            + Nova categoria...
          </SelectItem>
        </SelectContent>
      </Select>
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Importar extrato Nubank</DialogTitle>
        </DialogHeader>

        {/* Error banner */}
        {error && (
          <div className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div>
        )}

        {/* IDLE / file picker */}
        {(step === 'idle' || step === 'checking') && (
          <div className="flex flex-col items-center gap-4 py-6">
            <p className="text-sm text-muted-foreground text-center">
              Selecione o arquivo CSV exportado pelo app ou site do Nubank.
              <br />
              Linhas de "Pagamento de fatura" são ignoradas automaticamente.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleFileChange}
            />
            <Button
              onClick={() => fileInputRef.current?.click()}
              disabled={step === 'checking'}
            >
              {step === 'checking' ? 'Verificando...' : 'Selecionar arquivo CSV'}
            </Button>
          </div>
        )}

        {/* PREVIEW */}
        {step === 'preview' && (
          <div className="space-y-4">
            {/* Global fields: payment method + status */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Forma de pagamento (todas)</Label>
                <Select value={paymentMethodId} onValueChange={setPaymentMethodId}>
                  <SelectTrigger><SelectValue placeholder="Nenhuma" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Nenhuma</SelectItem>
                    {paymentMethods.map((pm) => (
                      <SelectItem key={pm.id} value={pm.id}>
                        {pm.name} ({pm.accountName})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Status (todas)</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as 'paid' | 'pending')}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="paid">Pago</SelectItem>
                    <SelectItem value="pending">Pendente</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Bulk category apply for uncategorized rows */}
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1">
                <Label>Aplicar categoria às sem categoria</Label>
                <Select value={bulkCategoryId} onValueChange={setBulkCategoryId}>
                  <SelectTrigger><SelectValue placeholder="Selecionar..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Selecionar...</SelectItem>
                    {categories?.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={bulkCategoryId === '__none__'}
                onClick={applyBulkCategory}
                className="shrink-0"
              >
                Aplicar
              </Button>
            </div>

            {/* Summary */}
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span>{rows.length} transações · {rows.filter((r) => r.isDuplicate).length} duplicadas</span>
              {predictedCount > 0 && (
                <span className="flex items-center gap-1">
                  <Wand2 className="h-3 w-3" />
                  {predictedCount} {predictedCount === 1 ? 'categoria prevista' : 'categorias previstas'} pelo histórico
                </span>
              )}
            </div>

            {/* Table */}
            <div className="overflow-hidden rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-2 py-2 text-left">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        ref={(el) => { if (el) el.indeterminate = someChecked }}
                        onChange={(e) => toggleAll(e.target.checked)}
                        className="cursor-pointer"
                      />
                    </th>
                    <th className="whitespace-nowrap px-2 py-2 text-left font-medium">Data</th>
                    <th className="px-2 py-2 text-left font-medium">Descrição</th>
                    <th className="w-[168px] px-2 py-2 text-left font-medium">Categoria</th>
                    <th className="px-2 py-2 text-right font-medium">Valor</th>
                    <th className="px-2 py-2 text-center font-medium">Novo?</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((row, idx) => (
                    <tr
                      key={idx}
                      className={`hover:bg-muted/30 ${!row.checked ? 'opacity-50' : ''}`}
                    >
                      <td className="px-2 py-1.5">
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={() => toggleRow(idx)}
                          className="cursor-pointer"
                        />
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-xs text-muted-foreground">
                        {row.date.split('-').reverse().join('/')}
                      </td>
                      <td className="max-w-[180px] truncate px-2 py-1.5" title={row.description}>
                        {row.description}
                      </td>
                      <td className="w-[168px] px-2 py-1.5">
                        <div className="flex items-center gap-1">
                          {row.predicted && (
                            <span title="Prevista automaticamente pelo histórico">
                              <Wand2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                            </span>
                          )}
                          <div className="flex-1">
                            <CategorySelect
                              value={row.category_id}
                              onChange={(v) => updateRowCategory(idx, v)}
                            />
                          </div>
                        </div>
                      </td>
                      <td className={`whitespace-nowrap px-2 py-1.5 text-right font-medium ${row.type === 'income' ? 'text-income' : 'text-expense'}`}>
                        {row.type === 'expense' ? '-' : '+'}{formatCurrency(row.amount)}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        {row.isDuplicate ? (
                          <Badge variant="expense" className="text-xs">Duplicata</Badge>
                        ) : (
                          <Badge variant="income" className="text-xs">Novo</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* DONE */}
        {step === 'done' && (
          <div className="flex flex-col items-center gap-3 py-6">
            <p className="text-sm font-medium text-income">
              {importedCount} {importedCount === 1 ? 'transação importada' : 'transações importadas'} com sucesso!
            </p>
          </div>
        )}

        <DialogFooter>
          {step === 'preview' && (
            <>
              <Button
                variant="outline"
                onClick={() => { setRows([]); setStep('idle') }}
              >
                Voltar
              </Button>
              <Button
                disabled={checkedCount === 0}
                onClick={handleImport}
              >
                Importar {checkedCount > 0 ? `${checkedCount} transaç${checkedCount === 1 ? 'ão' : 'ões'}` : ''}
              </Button>
            </>
          )}
          {(step === 'idle' || step === 'done' || step === 'checking') && (
            <Button variant={step === 'done' ? 'default' : 'outline'} onClick={onClose}>
              {step === 'done' ? 'Fechar' : 'Cancelar'}
            </Button>
          )}
          {step === 'importing' && (
            <Button disabled>Importando...</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
