import ExcelJS from 'exceljs'
import { saveAs } from 'file-saver'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import type { TransactionWithRefs } from '@/types/database'

function formatCurrencyRaw(value: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
}

function getRows(transactions: TransactionWithRefs[]) {
  return transactions.map((t) => ({
    Data: format(new Date(t.date), 'dd/MM/yyyy'),
    Descrição: t.description,
    Tipo: t.type === 'income' ? 'Receita' : 'Despesa',
    Valor: Number(t.amount),
    Status: t.status === 'paid' ? 'Pago' : 'Pendente',
    Categoria: t.fin_categories?.name ?? '',
    'Forma de Pagamento': t.fin_payment_methods?.name ?? '',
    Local: t.place ?? '',
    Fonte: t.source ?? '',
    Parcelas:
      t.total_plots && t.current_plot
        ? `${t.current_plot}/${t.total_plots}`
        : '',
  }))
}

export async function exportToExcel(
  transactions: TransactionWithRefs[],
  filename = 'transacoes'
) {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Minhas Finanças'
  const ws = wb.addWorksheet('Transações')

  const rows = getRows(transactions)
  if (rows.length === 0) return

  ws.columns = Object.keys(rows[0]).map((key) => ({
    header: key,
    key,
    width: key === 'Descrição' ? 30 : 18,
  }))

  // Header styling
  ws.getRow(1).font = { bold: true }
  ws.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E40AF' },
  }
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }

  rows.forEach((row) => ws.addRow(row))

  const buffer = await wb.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  saveAs(blob, `${filename}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`)
}

export function exportToPDF(
  transactions: TransactionWithRefs[],
  period: string,
  filename = 'relatorio'
) {
  const doc = new jsPDF({ orientation: 'landscape' })

  doc.setFontSize(16)
  doc.text('Relatório Financeiro', 14, 16)
  doc.setFontSize(10)
  doc.setTextColor(100)
  doc.text(`Período: ${period}`, 14, 23)
  doc.text(`Gerado em: ${format(new Date(), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}`, 14, 29)

  const totalIncome = transactions
    .filter((t) => t.type === 'income')
    .reduce((s, t) => s + Number(t.amount), 0)
  const totalExpense = transactions
    .filter((t) => t.type === 'expense')
    .reduce((s, t) => s + Number(t.amount), 0)

  doc.setFontSize(11)
  doc.setTextColor(0)
  doc.text(`Receitas: ${formatCurrencyRaw(totalIncome)}`, 14, 38)
  doc.text(`Despesas: ${formatCurrencyRaw(totalExpense)}`, 80, 38)
  doc.text(`Saldo: ${formatCurrencyRaw(totalIncome - totalExpense)}`, 150, 38)

  const rows = getRows(transactions)

  autoTable(doc, {
    startY: 44,
    head: [['Data', 'Descrição', 'Tipo', 'Valor', 'Status', 'Categoria', 'Forma Pgto']],
    body: rows.map((r) => [
      r['Data'],
      r['Descrição'],
      r['Tipo'],
      formatCurrencyRaw(r['Valor']),
      r['Status'],
      r['Categoria'],
      r['Forma de Pagamento'],
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [30, 64, 175] },
    alternateRowStyles: { fillColor: [245, 247, 250] },
    didParseCell(data) {
      if (data.column.index === 2 && data.section === 'body') {
        data.cell.styles.textColor =
          data.cell.text[0] === 'Receita' ? [16, 185, 129] : [239, 68, 68]
      }
    },
  })

  doc.save(`${filename}_${format(new Date(), 'yyyy-MM-dd')}.pdf`)
}
