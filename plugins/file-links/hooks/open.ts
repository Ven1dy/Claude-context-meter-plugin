import type { EngineInterface } from 'claude-code'

const isWindowsPath = (p: string) => /^[A-Za-z]:[\\/]/.test(p)

// cmd.exe reads these as its own syntax even inside a quoted argument.
const CMD_UNSAFE = /[&|<>^%!"]/

export const nativePath = (p: string) => (isWindowsPath(p) ? p.replaceAll('/', '\\') : p)

async function run($: EngineInterface, argv: string[]) {
  return $.process.run(argv, { timeoutMs: 15_000 }).catch(() => null)
}

// A file opens in VS Code (`code -r`, the last active window); a folder in the system file manager.
// On Windows `code` is code.cmd, which runs only through cmd.exe.
export async function openPath($: EngineInterface, path: string, kind: 'file' | 'dir'): Promise<boolean> {
  const p = nativePath(path)
  const isWindows = isWindowsPath(p)

  if (kind === 'dir') {
    // explorer.exe exits with 1 even when the window opened.
    if (isWindows) return (await run($, ['explorer.exe', p])) !== null

    return (await run($, ['open', p]))?.exitCode === 0 || (await run($, ['xdg-open', p]))?.exitCode === 0
  }

  if (isWindows && CMD_UNSAFE.test(p)) return false

  const result = await run($, isWindows ? ['cmd.exe', '/d', '/c', 'code', '-r', p] : ['code', '-r', p])

  return result?.exitCode === 0
}
