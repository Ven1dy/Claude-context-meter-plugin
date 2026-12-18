import { isAbsolute, slashes } from './linkify'

// A reply split for drawing: markdown text, and absolute paths standing alone on a line or alone in a fence.
// A card keeps the lines it came from, to go back into the text when no such file or folder exists.
export type Segment = { type: 'text'; text: string } | { type: 'card'; path: string; raw: string }

const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})(.*)$/
const MAX_PATH = 1024
const NOT_PATH = /[<>|*?"\x00-\x1f]|\]\(/

// An absolute path written alone on the line: bare or in one pair of backticks.
export const parseCardPath = (line: string): string | null => {
  let s = line.trim()
  const ticked = /^`([^`]+)`$/.exec(s)

  if (ticked !== null) s = (ticked[1] ?? '').trim()
  if (s.length < 2 || s.length > MAX_PATH || NOT_PATH.test(s)) return null

  return isAbsolute(slashes(s)) ? s : null
}

const closingFence = (marker: string) => new RegExp(`^\\s{0,3}\\${marker[0]}{${marker.length},}\\s*$`)

export const splitCards = (text: string): Segment[] => {
  const lines = text.split('\n')
  const out: Segment[] = []
  let buffer: string[] = []

  const flush = () => {
    if (buffer.length > 0) out.push({ type: 'text', text: buffer.join('\n') })
    buffer = []
  }

  const push = (path: string | null, raw: string) => {
    if (path === null) {
      buffer.push(raw)

      return
    }

    flush()
    out.push({ type: 'card', path, raw })
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    const open = FENCE_OPEN.exec(line)

    if (open === null) {
      push(parseCardPath(line), line)
      continue
    }

    const closing = closingFence(open[1] ?? '```')
    let end = i + 1

    while (end < lines.length && !closing.test(lines[end] ?? '')) end += 1

    const isClosed = end < lines.length
    const body = lines.slice(i + 1, end).filter(l => l.trim() !== '')
    const raw = lines.slice(i, isClosed ? end + 1 : end).join('\n')

    push(isClosed && body.length === 1 ? parseCardPath(body[0] ?? '') : null, raw)
    i = end
  }

  flush()

  return out
}

// Joins neighbouring text segments, drops the blank lines around each one and the segments left empty.
export const mergeText = <S extends Segment>(segments: readonly (S | { type: 'text'; text: string })[]) => {
  const out: (S | { type: 'text'; text: string })[] = []

  for (const segment of segments) {
    const last = out.at(-1)

    if (segment.type === 'text' && last?.type === 'text') {
      out[out.length - 1] = { type: 'text', text: `${last.text}\n${segment.text}` }
    } else {
      out.push(segment)
    }
  }

  return out
    .map(s => (s.type === 'text' ? { type: 'text' as const, text: s.text.replace(/^(?:[ \t]*\r?\n)+|(?:\r?\n[ \t]*)+$/g, '') } : s))
    .filter(s => s.type !== 'text' || s.text.trim() !== '')
}
