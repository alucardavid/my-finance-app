export interface ParsedNubankRow {
  date: string        // YYYY-MM-DD
  amount: number      // always positive
  type: 'income' | 'expense'
  description: string
  externalId: string  // UUID (bank statement) or composite key (credit card)
  sourceKey: string   // "nubank:{id}"
}

// Lines whose description (case-insensitive) match any of these patterns are ignored.
const IGNORED_DESCRIPTIONS = /pagamento de fatura|pagamento recebido/i

/**
 * Detects the Nubank CSV format by inspecting the header row.
 *
 * Format A — bank account statement:
 *   Data,Valor,Identificador,Descrição
 *   DD/MM/YYYY,<valor_negativo>,<uuid>,<descrição com possíveis vírgulas>
 *
 * Format B — credit card statement:
 *   date,title,amount
 *   YYYY-MM-DD,<título>,<valor_positivo>
 */
function detectFormat(header: string): 'bank' | 'credit' | null {
  const h = header.toLowerCase()
  if (h.startsWith('date,title,amount')) return 'credit'
  if (h.startsWith('data,') || h.includes('identificador')) return 'bank'
  return null
}

export function parseNubankCSV(text: string): ParsedNubankRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  if (lines.length === 0) return []

  const format = detectFormat(lines[0])
  const rows: ParsedNubankRow[] = []

  if (format === 'credit') {
    // Format B: date,title,amount
    // The title may contain commas, but amount is always the last column.
    // Track occurrences of the same base key to handle duplicate rows (same date+title+amount).
    const seenKeys = new Map<string, number>()

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i]

      // date is first column (YYYY-MM-DD), amount is last column
      const firstComma = line.indexOf(',')
      if (firstComma === -1) continue
      const date = line.slice(0, firstComma).trim()

      // Validate ISO date
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue

      const lastComma = line.lastIndexOf(',')
      if (lastComma === firstComma) continue

      const description = line.slice(firstComma + 1, lastComma).trim()
      const rawAmount = line.slice(lastComma + 1).trim()

      if (IGNORED_DESCRIPTIONS.test(description)) continue

      const numericValue = parseFloat(rawAmount.replace(',', '.'))
      if (isNaN(numericValue)) continue

      // In the credit card export all purchases are positive (expenses).
      // Negative values are credits/refunds → treat as income.
      const type = numericValue >= 0 ? 'expense' : 'income'
      const amount = Math.abs(numericValue)

      // Build a unique key: append occurrence count to handle identical rows.
      const baseKey = `${date}:${description}:${amount}`
      const occurrence = (seenKeys.get(baseKey) ?? 0) + 1
      seenKeys.set(baseKey, occurrence)
      const externalId = occurrence === 1 ? baseKey : `${baseKey}:${occurrence}`

      rows.push({ date, amount, type, description, externalId, sourceKey: `nubank:${externalId}` })
    }
  } else if (format === 'bank') {
    // Format A: Data,Valor,Identificador,Descrição  (DD/MM/YYYY)
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i]

      const firstComma = line.indexOf(',')
      if (firstComma === -1) continue
      const rawDate = line.slice(0, firstComma).trim()

      const secondComma = line.indexOf(',', firstComma + 1)
      if (secondComma === -1) continue
      const rawValue = line.slice(firstComma + 1, secondComma).trim()

      const thirdComma = line.indexOf(',', secondComma + 1)
      if (thirdComma === -1) continue
      const externalId = line.slice(secondComma + 1, thirdComma).trim()
      const description = line.slice(thirdComma + 1).trim()

      if (IGNORED_DESCRIPTIONS.test(description)) continue

      // Parse date: DD/MM/YYYY → YYYY-MM-DD
      const dateParts = rawDate.split('/')
      if (dateParts.length !== 3) continue
      const [dd, mm, yyyy] = dateParts
      const date = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`

      const numericValue = parseFloat(rawValue.replace(',', '.'))
      if (isNaN(numericValue)) continue

      rows.push({
        date,
        amount: Math.abs(numericValue),
        type: numericValue >= 0 ? 'income' : 'expense',
        description,
        externalId,
        sourceKey: `nubank:${externalId}`,
      })
    }
  }

  return rows
}

export function normalizeDesc(s: string): string {
  return s
    .toLowerCase()
    .replace(/[*.,\-_/\\()"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Predicts the most likely category_id for a description based on transaction history.
 * Returns null when no confident match is found.
 *
 * Scoring:
 *   - Exact normalized match  → +10
 *   - Substring containment   → +5
 *   - Shared word (≥4 chars)  → +1 per word
 */
export function predictCategory(
  description: string,
  history: Array<{ description: string; category_id: string }>,
): string | null {
  if (history.length === 0) return null

  const norm = normalizeDesc(description)
  const words = norm.split(' ').filter((w) => w.length >= 4)

  const scores = new Map<string, number>()

  for (const h of history) {
    const hnorm = normalizeDesc(h.description)
    if (hnorm === norm) {
      scores.set(h.category_id, (scores.get(h.category_id) ?? 0) + 10)
    } else if (norm.includes(hnorm) || hnorm.includes(norm)) {
      scores.set(h.category_id, (scores.get(h.category_id) ?? 0) + 5)
    } else {
      const matched = words.filter((w) => hnorm.includes(w)).length
      if (matched > 0) {
        scores.set(h.category_id, (scores.get(h.category_id) ?? 0) + matched)
      }
    }
  }

  if (scores.size === 0) return null
  return [...scores.entries()].sort((a, b) => b[1] - a[1])[0][0]
}
