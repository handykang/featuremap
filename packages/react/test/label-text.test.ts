import { describe, expect, it } from 'vitest'
import { breakLabel, fitLabel } from '../src/model/label-text'

describe('breakLabel', () => {
  it.each([
    { language: 'English', text: 'Use a social account', lines: ['Use a social', 'account'] },
    { language: 'Korean', text: '소셜 계정 사용', lines: ['소셜 계정', '사용'] },
    { language: 'Japanese', text: 'パスワード誤り', lines: ['パスワード', '誤り'] },
    { language: 'mixed', text: 'Google アカウントを使う', lines: ['Google', 'アカウントを使う'] },
  ])('breaks a name in $language between its words', ({ text, lines }) => {
    expect(breakLabel(text, 2)).toEqual(lines)
  })

  it('never starts a line with a Japanese particle', () => {
    expect(breakLabel('ソーシャルアカウントを使う', 3)).toEqual(['ソーシャル', 'アカウントを', '使う'])
  })

  it('keeps a single word on one line', () => {
    expect(breakLabel('비밀번호틀림', 2)).toEqual(['비밀번호틀림'])
  })
})

describe('fitLabel', () => {
  it('adds lines until a long Japanese name fits', () => {
    expect(fitLabel({ edge: { from: 'a', to: 'b', label: 'ソーシャルアカウントを使う' } }, 100, 2)).toEqual(['ソーシャル', 'アカウントを', '使う'])
  })
})
