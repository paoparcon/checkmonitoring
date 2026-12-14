import { describe, it, expect } from 'vitest'
import { LIST_PAGE_SIZE, pageHref, pageWindow, parsePage } from '@/lib/list-page'

describe('parsePage', () => {
  it.each([
    [undefined, 1], ['', 1], ['1', 1], ['3', 3], [' 7 ', 7], ['0', 1], ['-2', 1], ['2.5', 1], ['abc', 1],
    ['9999999', 1], [['4', '9'], 4],
  ] as const)('%j -> %d', (raw, want) => {
    expect(parsePage(raw as string | readonly string[] | undefined)).toBe(want)
  })
})

describe('pageWindow', () => {
  it('is 200 a page', () => expect(LIST_PAGE_SIZE).toBe(200))

  it('says which rows a page holds', () => {
    expect(pageWindow(1, 450)).toEqual({ page: 1, lastPage: 3, offset: 0, from: 1, to: 200, matching: 450 })
    expect(pageWindow(3, 450)).toEqual({ page: 3, lastPage: 3, offset: 400, from: 401, to: 450, matching: 450 })
  })

  it('clamps a page past the end to the last page', () => {
    expect(pageWindow(9, 450).page).toBe(3)
    expect(pageWindow(2, 200).page).toBe(1)
  })

  it('is one empty page when nothing matches', () => {
    expect(pageWindow(4, 0)).toEqual({ page: 1, lastPage: 1, offset: 0, from: 0, to: 0, matching: 0 })
  })
})

describe('pageHref', () => {
  it('keeps the list parameters and sets the page', () => {
    expect(pageHref({ scope: 'all', company: 'c1', page: '2' }, 3)).toBe('/?scope=all&company=c1&page=3')
  })

  it('writes no page parameter for page 1', () => {
    expect(pageHref({ status: 'SIGNED', page: '4' }, 1)).toBe('/?status=SIGNED')
  })

  it('drops a confirmation step and keeps repeated values', () => {
    expect(pageHref({ status: 'SIGNED', confirm: 'sign-all', 'f.status': ['A', 'B'] }, 2))
      .toBe('/?status=SIGNED&f.status=A&f.status=B&page=2')
  })
})
