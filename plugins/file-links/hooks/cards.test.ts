import { test, expect } from 'claude-code/testing'
import { mergeText, parseCardPath, splitCards } from './cards'
import { fileUrl, fileUrlPath } from './linkify'
import { nativePath } from './open'

const SHOT = 'C:\\Users\\me\\AppData\\Local\\Temp\\shots\\pc-card.png'

test('a path alone on a line is a card candidate', () => {
  expect(parseCardPath(SHOT)).toBe(SHOT)
  expect(parseCardPath(`  \`${SHOT}\`  `)).toBe(SHOT)
  expect(parseCardPath('C:/Work/Проект Один/a b.md')).toBe('C:/Work/Проект Один/a b.md')
  expect(parseCardPath('/home/me/notes.md')).toBe('/home/me/notes.md')
})

test('prose, relative paths and links are not cards', () => {
  expect(parseCardPath(`Файл: ${SHOT}`)).toBe(null)
  expect(parseCardPath('src/app.ts')).toBe(null)
  expect(parseCardPath('/')).toBe(null)
  expect(parseCardPath(`[pc-card.png](${SHOT})`)).toBe(null)
  expect(parseCardPath('C:\\a\\*.png')).toBe(null)
})

test('a reply splits into text and cards in order', () => {
  const text = ['**ПК, картка:**', SHOT, '', 'Далі текст.', '```', SHOT, '```', 'Кінець'].join('\n')

  expect(splitCards(text)).toEqual([
    { type: 'text', text: '**ПК, картка:**' },
    { type: 'card', path: SHOT, raw: SHOT },
    { type: 'text', text: '\nДалі текст.' },
    { type: 'card', path: SHOT, raw: ['```', SHOT, '```'].join('\n') },
    { type: 'text', text: 'Кінець' },
  ])
})

test('a fence with more than a path, or left open, stays text', () => {
  const many = ['```text', SHOT, SHOT, '```'].join('\n')
  const open = ['```', SHOT].join('\n')

  expect(splitCards(many)).toEqual([{ type: 'text', text: many }])
  expect(splitCards(open)).toEqual([{ type: 'text', text: open }])
})

test('a path inside a longer fence is not a card', () => {
  const text = ['```bash', 'ls', SHOT, '```'].join('\n')

  expect(splitCards(text).some(s => s.type === 'card')).toBe(false)
})

test('merged text drops the blank lines around it', () => {
  expect(
    mergeText([
      { type: 'text', text: 'a\n' },
      { type: 'text', text: SHOT },
      { type: 'text', text: '\n\n' },
    ]),
  ).toEqual([{ type: 'text', text: `a\n\n${SHOT}` }])
})

test('file URLs go there and back', () => {
  const url = fileUrl('C:/Work/Проект Один/a (1).md')

  expect(url.startsWith('file:///C:/Work/')).toBe(true)
  expect(url.includes(' ')).toBe(false)
  expect(url.includes('(')).toBe(false)
  expect(fileUrlPath(url)).toBe('C:/Work/Проект Один/a (1).md')
  expect(fileUrlPath('https://example.com/a')).toBe(null)
  expect(fileUrlPath(fileUrl('/home/me/a.md'))).toBe('/home/me/a.md')
})

test('Windows paths are shown with backslashes', () => {
  expect(nativePath('C:/Users/me/a.png')).toBe('C:\\Users\\me\\a.png')
  expect(nativePath('/home/me/a.png')).toBe('/home/me/a.png')
})
