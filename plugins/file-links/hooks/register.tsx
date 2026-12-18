import { update } from 'claude-code'
import type { ElementTable, EngineInterface, Register, RenderSurface } from 'claude-code'

import { mergeText, splitCards } from './cards'
import { fileUrlPath, linkify, MAX_TRACKED, normalize, resolveFile } from './linkify'
import type { Env, LinkStyle, Options, Resolve, StatKind } from './linkify'
import { nativePath, openPath } from './open'

const filesRef = { plugin: 'file-links', key: 'files' } as const
const dirsRef = { plugin: 'file-links', key: 'dirs' } as const
// The Desktop file pane resolves links from the folder the session started in, not from a cwd moved later by `cd`.
const baseRef = { plugin: 'file-links', key: 'base' } as const
const askedRef = { plugin: 'file-links', key: 'asked' } as const

const REQUEST_DIRECTORY = 'mcp__ccd_directory__request_directory'
const MAX_FOLDERS_PER_TURN = 3

const TRACKED_TOOLS = new Set(['Read', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
const MAX_STATS_PER_BLOCK = 20
const MAX_CACHE = 1000
const FOUND_TTL_MS = 60_000
const MISSING_TTL_MS = 10_000
const SETTINGS_TTL_MS = 30_000
const MAX_COPY_BUTTONS = 12
const MAX_CARDS = 12
const CARD_HINT = /(?:^|\n)[ \t]*(?:`{3,}|~{3,}|`?)[ \t]*(?:[A-Za-z]:[\\/]|\/)/

type CacheEntry = { file: string | null; stamp: string; at: number }

const cache = new Map<string, CacheEntry>()
const kinds = new Map<string, { kind: StatKind | null; at: number }>()
let settingsDirs: { at: number; dirs: string[] } = { at: -Infinity, dirs: [] }

const readSettingsDirs = async ($: EngineInterface, now: number, cwd: string) => {
  if (now - settingsDirs.at < SETTINGS_TTL_MS) return settingsDirs.dirs

  const settings = await $.settings.read().catch(() => ({}) as Record<string, unknown>)
  const permissions = settings.permissions as { additionalDirectories?: unknown } | undefined
  const listed = permissions?.additionalDirectories
  const dirs = Array.isArray(listed)
    ? listed.filter((d): d is string => typeof d === 'string').map(d => normalize(/^([A-Za-z]:|[\\/])/.test(d) ? d : `${cwd}/${d}`))
    : []

  settingsDirs = { at: now, dirs }

  return dirs
}

const track = async ($: EngineInterface, path: string) => {
  const abs = normalize(path)
  const lower = abs.toLowerCase()

  await update($, filesRef, files => {
    const list = files ?? []

    return list.some(f => f.toLowerCase() === lower) ? list : [...list, abs].slice(-MAX_TRACKED)
  })
}

type Extra = Pick<Options, 'collect' | 'outside' | 'linked'>

const rewrite = async ($: EngineInterface, text: string, style: LinkStyle, extra: Extra = {}) => {
  const now = await $.clock.now()
  const current = normalize(await $.session.cwd())
  const { value: base } = await $.state.get(baseRef)
  const cwd = base ? normalize(base) : current
  const { value: files = [] } = await $.state.get(filesRef)
  const { value: added = [] } = await $.state.get(dirsRef)
  const fromSettings = await readSettingsDirs($, now, cwd)
  const dirs = [...new Set([current, ...added, ...fromSettings].map(normalize))].filter(d => d.toLowerCase() !== cwd.toLowerCase())

  let used = 0
  let isExhausted = false

  const stat = async (abs: string): Promise<StatKind | null> => {
    if (used >= MAX_STATS_PER_BLOCK) {
      isExhausted = true

      return null
    }

    used += 1

    const found = await $.fs.stat(abs).catch(() => null)

    return found?.kind === 'file' ? 'file' : found?.kind === 'dir' ? 'dir' : null
  }

  const env: Env = { cwd, dirs, tracked: files, stat }
  const stamp = `${files.length}|${files.at(-1) ?? ''}|${dirs.join(';')}`

  const resolve: Resolve = async (path, mode) => {
    const k = `${cwd}\0${mode}\0${path}`
    const hit = cache.get(k)

    if (hit !== undefined && hit.stamp === stamp && now - hit.at < (hit.file === null ? MISSING_TTL_MS : FOUND_TTL_MS)) {
      return hit.file
    }

    const file = await resolveFile(path, env, mode)

    if (!isExhausted) {
      if (cache.size >= MAX_CACHE) cache.clear()
      cache.set(k, { file, stamp, at: now })
    }

    return file
  }

  return linkify(text, { cwd, dirs, style, resolve, ...extra })
}

const folderOf = (file: string) => {
  const dir = normalize(file).replace(/\/[^/]*$/, '')

  return /^[A-Za-z]:/.test(dir) ? dir.replaceAll('/', '\\') : dir
}

// Asks Desktop to add the folders of answer files that lie outside the session; every folder once per session.
const requestFolders = async ($: EngineInterface, text: string, style: LinkStyle) => {
  const outside = new Map<string, string>()

  await rewrite($, text, style, {
    collect: file => {
      const dir = folderOf(file)

      outside.set(normalize(dir).toLowerCase(), dir)
    },
  })

  if (outside.size === 0) return

  const { value: asked = [] } = await $.state.get(askedRef)
  const seen = new Set(asked.map(d => normalize(d).toLowerCase()))
  const todo = [...outside].filter(([k]) => !seen.has(k)).slice(0, MAX_FOLDERS_PER_TURN)

  if (todo.length === 0) return
  if (!(await $.tool.list()).some(t => t.name === REQUEST_DIRECTORY)) return

  for (const [, dir] of todo) {
    await update($, askedRef, list => [...(list ?? []), dir])

    const granted = await $.tool.call({ tool: REQUEST_DIRECTORY, path: dir }).catch(() => null)

    if (granted === null || granted.deny !== undefined || granted.isError === true) continue

    const added = normalize(dir)

    await update($, dirsRef, list => {
      const current = list ?? []

      return current.includes(added) ? current : [...current, added]
    })
  }
}

const statKind = async ($: EngineInterface, path: string): Promise<StatKind | null> => {
  const abs = normalize(path)
  const k = abs.toLowerCase()
  const now = await $.clock.now()
  const hit = kinds.get(k)

  if (hit !== undefined && now - hit.at < (hit.kind === null ? MISSING_TTL_MS : FOUND_TTL_MS)) return hit.kind

  const found = await $.fs.stat(abs).catch(() => null)
  const kind: StatKind | null = found?.kind === 'file' ? 'file' : found?.kind === 'dir' ? 'dir' : null

  if (kinds.size >= MAX_CACHE) kinds.clear()
  kinds.set(k, { kind, at: now })

  return kind
}

const copyPath = async ($: EngineInterface, file: string, surface: RenderSurface) => {
  const path = nativePath(file)
  const done = await $.ui.copy({ text: path, surface })

  $.ui.toast(done.isCopied ? `Скопійовано: ${path}` : 'Не вдалося скопіювати шлях')
}

const openFile = async ($: EngineInterface, file: string, known?: StatKind) => {
  const kind = known ?? (await statKind($, file))
  const isOpened = kind !== null && (await openPath($, file, kind))

  if (!isOpened) $.ui.toast(`Не вдалося відкрити: ${nativePath(file)}`)
}

const copyRow = ($: EngineInterface, { Box, Button }: Pick<ElementTable, 'Box' | 'Button'>, files: string[]) => (
  <Box key="copy-row" flexDirection="row" flexWrap="wrap" columnGap={1}>
    {files.map((file, i) => (
      <Button
        key={`copy:${i}`}
        plain
        dimColor
        label={`⧉ ${file.split('/').at(-1) ?? file}`}
        onPress={press => copyPath($, file, press.surface)}
      />
    ))}
  </Box>
)

type Card = { type: 'card'; path: string; raw: string; kind: StatKind }
type Prose = { type: 'text'; text: string }

const FILE_LINK = /\]\((file:[^)\s]+)\)/g

// A reply with absolute paths standing alone (a line or a fence): drawn as markdown blocks and a framed card for every
// such path, with "Відкрити" and "Копіювати". The tree replaces the engine's row, so only replies with a card take it.
const drawCards = async ($: EngineInterface, ui: ElementTable<'vscode'>, text: string) => {
  if (!CARD_HINT.test(text)) return null

  const parts = splitCards(text)

  if (!parts.some(p => p.type === 'card')) return null

  const settled: (Card | Prose)[] = []
  let count = 0

  for (const part of parts) {
    if (part.type === 'card' && count < MAX_CARDS) {
      const kind = await statKind($, part.path)

      if (kind !== null) {
        count += 1
        settled.push({ ...part, kind })
        continue
      }
    }

    settled.push(part.type === 'card' ? { type: 'text', text: part.raw } : part)
  }

  if (count === 0) return null

  const segments = mergeText<Card>(settled)
  const cardFiles = new Set(segments.flatMap(s => (s.type === 'card' ? [normalize(s.path).toLowerCase()] : [])))
  const linked = new Map<string, string>()
  const { Box, Text, Button, Markdown } = ui
  const children = []

  for (const [i, s] of segments.entries()) {
    if (s.type === 'card') {
      const file = normalize(s.path)

      children.push(
        <Box key={`card:${i}`} borderStyle="round" borderDimColor paddingX={1} flexDirection="row" alignItems="center" columnGap={2}>
          <Box flexGrow={1} flexShrink={1}>
            <Text mono>{nativePath(file)}</Text>
          </Box>
          <Button key={`open:${i}`} plain label="Відкрити" onPress={() => openFile($, file, s.kind)} />
          <Button key={`copy-card:${i}`} plain label="⧉ Копіювати" onPress={press => copyPath($, file, press.surface)} />
        </Box>,
      )
      continue
    }

    const body = await rewrite($, s.text, 'file', {
      outside: 'link',
      linked: file => {
        const k = file.toLowerCase()

        if (!cardFiles.has(k) && linked.size < MAX_COPY_BUTTONS) linked.set(k, file)
      },
    }).catch(() => s.text)
    const hrefs = [...body.matchAll(FILE_LINK)].map(m => m[1] ?? '').filter(h => h !== '' && h.length <= 2048).slice(0, 256)

    children.push(
      hrefs.length === 0 ? (
        <Markdown key={`text:${i}`} text={body} />
      ) : (
        <Markdown
          key={`text:${i}`}
          text={body}
          pressableLinks={hrefs}
          onLinkPress={async link => {
            const file = fileUrlPath(link.href)

            if (file !== null) await openFile($, file)
          }}
        />
      ),
    )
  }

  if (linked.size > 0) children.push(copyRow($, ui, [...linked.values()]))

  return (
    <Box flexDirection="column" rowGap={1}>
      {children}
    </Box>
  )
}

export const register: Register = (on, options) => {
  const style: LinkStyle = options.linkStyle === 'angle' ? 'angle' : 'percent'

  // A hot reload fires session.start again with the current cwd, so keep the first value.
  on('session.start', async ($, e, next) => {
    await update($, baseRef, base => base ?? normalize(e.cwd)).catch(() => undefined)

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    if (TRACKED_TOOLS.has(e.tool)) {
      const input = e as unknown as { file_path?: unknown; notebook_path?: unknown }
      const path = typeof input.file_path === 'string' ? input.file_path : input.notebook_path

      if (typeof path === 'string' && path !== '') {
        await track($, path).catch(() => undefined)
      }
    }

    return next(e)
  })

  on('classic.DirectoryAdded', async ($, e, next) => {
    const dir = normalize(e.directory)

    await update($, dirsRef, dirs => {
      const list = dirs ?? []

      return list.includes(dir) ? list : [...list, dir]
    }).catch(() => undefined)

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined && !e.isAborted) {
      // The hook budget is ~10 s and the grant waits for the user, so the request runs detached.
      $.clock.after(0, async () => {
        await requestFolders($, e.answer, style).catch(() => undefined)
      })
    }

    return next(e)
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const text = e.props.text

    if (e.surface === 'vscode' && e.props.isSummary !== true) {
      const cards = await drawCards($, $.ui.resolve(e), text).catch(() => null)

      if (cards !== null) return cards
    }

    if (!text.includes('`') && !text.includes('](')) return next(e)

    // Only the Desktop file pane cannot open a file outside the session folders; elsewhere it gets an absolute link.
    const outside = e.surface === 'desktop' ? 'note' : 'link'
    const files = new Map<string, string>()
    let linked = text

    try {
      linked = await rewrite($, text, style, {
        outside,
        linked: file => {
          if (files.size < MAX_COPY_BUTTONS) files.set(file.toLowerCase(), file)
        },
      })
    } catch {
      return next(e)
    }

    const message = linked === text ? e : { ...e, props: { ...e.props, text: linked } }

    if (files.size === 0) return next(message)

    const ui = $.ui.resolve(e)
    const row = await next(message)

    return (
      <ui.Box flexDirection="column">
        {row}
        {copyRow($, ui, [...files.values()])}
      </ui.Box>
    )
  })
}
