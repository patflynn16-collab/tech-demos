import { describe, expect, test } from 'bun:test'
import { splitRequest, MAX_BRIEFS } from '../src/shared/splitter'

describe('splitRequest', () => {
  test('empty input produces no briefs', () => {
    expect(splitRequest('')).toEqual([])
    expect(splitRequest('   \n  ')).toEqual([])
  })

  test('a single task stays a single brief', () => {
    const briefs = splitRequest('Summarize the latest release notes')
    expect(briefs).toHaveLength(1)
    expect(briefs[0].prompt).toBe('Summarize the latest release notes')
    expect(briefs[0].id).toBe('brief-1')
  })

  test('newlines split into separate briefs', () => {
    const briefs = splitRequest('Check the repo layout\nDraft the changelog\nVerify the build')
    expect(briefs.map((b) => b.prompt)).toEqual([
      'Check the repo layout',
      'Draft the changelog',
      'Verify the build',
    ])
  })

  test('numbered and bulleted lists are stripped of markers', () => {
    const briefs = splitRequest('1. Audit dependencies\n2) Update the README\n- Ship it')
    expect(briefs.map((b) => b.prompt)).toEqual([
      'Audit dependencies',
      'Update the README',
      'Ship it',
    ])
  })

  test('sequence connectors split a one-line request', () => {
    const briefs = splitRequest(
      'Research the Hermes release, then draft a summary, and then verify the links',
    )
    expect(briefs).toHaveLength(3)
    expect(briefs[0].prompt).toMatch(/Research the Hermes release/)
    expect(briefs[1].prompt).toMatch(/draft a summary/)
    expect(briefs[2].prompt).toMatch(/verify the links/)
  })

  test('never produces more than MAX_BRIEFS; extras merge into the last', () => {
    const lines = Array.from({ length: 9 }, (_, i) => `Task number ${i + 1}`).join('\n')
    const briefs = splitRequest(lines)
    expect(briefs).toHaveLength(MAX_BRIEFS)
    expect(briefs[MAX_BRIEFS - 1].prompt).toContain('Task number 5')
    expect(briefs[MAX_BRIEFS - 1].prompt).toContain('Task number 9')
  })

  test('titles are truncated to eight words', () => {
    const briefs = splitRequest(
      'Write a very long and extremely detailed report about everything in the repository',
    )
    expect(briefs[0].title.endsWith('…')).toBe(true)
    expect(briefs[0].title.replace('…', '').trim().split(/\s+/)).toHaveLength(8)
  })

  test('is deterministic', () => {
    const input = 'Check the logs, then restart the service'
    expect(splitRequest(input)).toEqual(splitRequest(input))
  })
})
