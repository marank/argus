import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import type { Schemas } from '@/api/types'
import RequestHistory from '@/components/requests/detail/RequestHistory.vue'
import { i18n } from '@/i18n'

import { JANE, event, makeRequest } from './requestsHelpers'

type Event = Schemas['AssetRequestEventOut']

const NO_SCHEDULE = {
  items: [],
  added: [],
  removed: [],
  handover_mode: null,
  pickup_at: null,
  pickup_location: null,
  notified: null,
  allocated_by: [],
}

/** The history's entries as shown, newest first: title (with actor) and detail lines. */
function history(...events: Event[]) {
  const wrapper = mount(RequestHistory, {
    props: { assetRequest: makeRequest({ events }) },
    global: { plugins: [i18n] },
  })
  return wrapper.findAll('.n-timeline-item').map((item) => ({
    title: item.find('.n-timeline-item-content__title').text().replace(/\s+/g, ' '),
    lines: item.findAll('.detail').map((line) => line.text()),
  }))
}

describe('RequestHistory', () => {
  it('lists the newest step first, with who did it', () => {
    const entries = history(
      event('created', { requester: null, follows: null }, { actor: JANE }),
      event('confirmed', { comment: '' }, { at: '2026-10-03T10:00:00Z' }),
    )
    expect(entries.map((e) => e.title)).toEqual([
      'Confirmed by IT · Max IT',
      'Requested · Jane Doe',
    ])
  })

  it('names the employee a request was recorded for and the request it follows', () => {
    const [entry] = history(event('direct', { requester: 'Jane Doe', follows: 'R-2026-0007' }))
    expect(entry!.title).toBe('Direct hand-out recorded · Max IT')
    expect(entry!.lines).toEqual(['for Jane Doe', 'Follows R-2026-0007'])
  })

  it('shows the reason given with a decision', () => {
    const [entry] = history(event('rejected', { comment: 'No budget this year.' }))
    expect(entry!.title).toContain('Rejected by IT')
    expect(entry!.lines).toEqual(['No budget this year.'])
  })

  it('says when an assignment was removed', () => {
    const [entry] = history(event('assigned', { team: null, assignee: null }))
    expect(entry!.lines).toEqual(['Nobody'])
    const [named] = history(event('assigned', { team: 'Service desk', assignee: 'Max IT' }))
    expect(named!.lines).toEqual(['Service desk · Max IT'])
  })

  it('reads allocations by one person within a minute as one step', () => {
    const entries = history(
      event('allocated', { items: ['INV-001'] }, { at: '2026-10-02T10:00:00Z' }),
      event('allocated', { items: ['INV-002'] }, { at: '2026-10-02T10:00:40Z' }),
      // Someone else, or later: a separate step.
      event('allocated', { items: ['INV-003'] }, { at: '2026-10-02T10:00:50Z', actor: JANE }),
      event('allocated', { items: ['INV-004'] }, { at: '2026-10-02T10:05:00Z', actor: JANE }),
    )
    expect(entries).toEqual([
      { title: '1 item allocated · Jane Doe', lines: ['INV-004'] },
      { title: '1 item allocated · Jane Doe', lines: ['INV-003'] },
      { title: '2 items allocated · Max IT', lines: ['INV-001, INV-002'] },
    ])
  })

  it('counts removed allocations', () => {
    const [entry] = history(event('released', { items: ['INV-001', 'INV-002'] }))
    expect(entry!.title).toBe('2 allocations removed · Max IT')
  })

  it('says how, when and where the devices are handed over when marked ready', () => {
    const [entry] = history(
      event('ready', {
        ...NO_SCHEDULE,
        items: ['INV-001'],
        handover_mode: 'pickup',
        pickup_at: '2026-12-02T11:00:00',
        pickup_location: 'HQ / IT desk',
      }),
    )
    expect(entry!.title).toBe('Preparation finished · Max IT')
    expect(entry!.lines[0]).toMatch(
      /^Pickup with signature on \S+ .+ at 11:00( AM)? · Place: HQ \/ IT desk$/,
    )
    expect(entry!.lines[1]).toBe('INV-001')
  })

  it('names no place for a delivery, even where an older step recorded one', () => {
    const [entry] = history(
      event('rescheduled', {
        ...NO_SCHEDULE,
        handover_mode: 'delivery',
        pickup_at: '2026-12-02',
        pickup_location: 'HQ / IT desk',
      }),
    )
    expect(entry!.lines[0]).toMatch(/^Delivered by IT on \S+ [^·]+$/)
    expect(entry!.lines[0]).not.toContain(' at ')
  })

  it('marks for IT only that the employee was not notified', () => {
    const ready = event('ready', { ...NO_SCHEDULE, handover_mode: 'pickup', notified: false })
    const mark = '.not-notified'
    const forIt = mount(RequestHistory, {
      props: { assetRequest: makeRequest({ events: [ready] }), internal: true },
      global: { plugins: [i18n] },
    })
    expect(forIt.find(mark).attributes('aria-label')).toBe('The employee was not notified.')
    expect(forIt.find('.detail').text()).toBe('Pickup with signature')
    const forEmployee = mount(RequestHistory, {
      props: { assetRequest: makeRequest({ events: [ready] }) },
      global: { plugins: [i18n] },
    })
    expect(forEmployee.find(mark).exists()).toBe(false)
  })

  it('names who allocated what when others prepared it too', () => {
    const [entry] = history(
      event('ready', {
        ...NO_SCHEDULE,
        items: ['INV-001', 'INV-002'],
        allocated_by: [
          { name: 'Jane Doe', items: ['INV-001'] },
          { name: 'Max IT', items: ['INV-002'] },
        ],
      }),
    )
    expect(entry!.lines).toEqual(['Allocated by Jane Doe: INV-001', 'Allocated by Max IT: INV-002'])
  })

  it('names who added a device when marked ready again', () => {
    const [entry] = history(
      event('ready', {
        ...NO_SCHEDULE,
        added: ['INV-005'],
        removed: ['INV-001'],
        allocated_by: [{ name: 'Jane Doe', items: ['INV-005'] }],
      }),
    )
    expect(entry!.lines).toEqual(['Added by Jane Doe: INV-005', 'Removed: INV-001'])
  })

  it('keeps the plain list when the one who finished it allocated everything', () => {
    const [entry] = history(
      event('ready', {
        ...NO_SCHEDULE,
        items: ['INV-001'],
        allocated_by: [{ name: 'Max IT', items: ['INV-001'] }],
      }),
    )
    expect(entry!.lines).toEqual(['INV-001'])
  })

  it('lists only what changed when marked ready again', () => {
    const [entry] = history(
      event('ready', {
        ...NO_SCHEDULE,
        handover_mode: 'delivery',
        added: ['INV-005'],
        removed: ['INV-001', 'INV-002'],
      }),
    )
    expect(entry!.lines).toEqual(['Delivered by IT', 'Added: INV-005', 'Removed: INV-001, INV-002'])
  })

  it('shows how the devices were handed out and to whom', () => {
    const [entry] = history(
      event('handed_out', {
        items: ['INV-001'],
        method: 'delivered',
        received_by: 'Jane Doe',
        location: 'Office 2.14',
        missing: [],
      }),
    )
    expect(entry!.title).toBe('Handed out · Max IT')
    expect(entry!.lines).toEqual([
      'Delivered by IT · Received by: Jane Doe · Office 2.14',
      'INV-001',
    ])
  })

  it('names the lines handed out and taken back without a device', () => {
    const [returned, handed] = history(
      event('handed_out', {
        items: [],
        method: 'direct',
        received_by: null,
        location: null,
        missing: ['2× Laptops'],
      }),
      event('returned', { items: [], damaged: [], notes: null, missing: ['1× Laptops'] }),
    )
    expect(handed!.lines).toContain('Without a device: 2× Laptops')
    expect(returned!.lines).toEqual(['Without a device: 1× Laptops'])
  })

  it('shows what came back damaged and the notes of a return', () => {
    const [entry] = history(
      event('returned', {
        items: ['INV-001', 'INV-002'],
        damaged: ['INV-002'],
        notes: 'Display cracked.',
        missing: [],
      }),
    )
    expect(entry!.title).toBe('Taken back · Max IT')
    expect(entry!.lines).toEqual(['INV-001, INV-002', 'Damaged: INV-002', 'Display cracked.'])
  })

  it('leaves out the damage line when everything came back fine', () => {
    const [entry] = history(
      event('returned', { items: ['INV-001'], damaged: [], notes: null, missing: [] }),
    )
    expect(entry!.lines).toEqual(['INV-001'])
  })

  it('shows the old and the new return date of an extension', () => {
    const [entry] = history(event('extended', { previous: '2026-11-06', end_date: '2026-11-20' }))
    expect(entry!.title).toBe('Loan extended · Max IT')
    expect(entry!.lines).toEqual(['11/06/2026 → 11/20/2026'])
  })

  it('shows steps without details, also without an actor', () => {
    const [entry] = history(event('completed', {}, { actor: null }))
    expect(entry).toEqual({ title: 'Completed', lines: [] })
  })

  it('links IT to the activity log of the request, with every allocation', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/activities', name: 'activities', component: { render: () => null } }],
    })
    const request = makeRequest({ events: [] })
    const wrapper = mount(RequestHistory, {
      props: { assetRequest: request, activityLink: true },
      global: { plugins: [i18n, router] },
    })
    const link = wrapper.find('a.activity-link')
    expect(link.text()).toBe('Detailed history')
    expect(link.attributes('href')).toBe(`/activities?subject=${request.id}`)
    // Not for employees and approvers.
    const plain = mount(RequestHistory, {
      props: { assetRequest: request },
      global: { plugins: [i18n] },
    })
    expect(plain.find('a.activity-link').exists()).toBe(false)
  })
})
