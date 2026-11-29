// Сжатие переписки: как его распознать по строке session.append и какую строку истории оно даёт.
import type { TurnEntry } from '../types'

// Подтип системной строки, которую движок пишет в переписку, когда сжатие состоялось.
export const COMPACT_BOUNDARY = 'compact_boundary'

type AppendedRow = { agentId?: string; message: { type: string; name?: string } }

// Отметка сжатия главной сессии; сжатия субагентов в историю не попадают.
export const isMainCompaction = (e: AppendedRow) => e.agentId === undefined && e.message.type === 'system' && e.message.name === COMPACT_BOUNDARY

// Строка истории «было → стало», лишь когда оценка /context после сжатия упала.
export const compactEntry = (before: number | undefined, total: number | undefined): TurnEntry | null =>
  before !== undefined && total !== undefined && total < before ? { text: '', before, after: total, compact: true } : null
