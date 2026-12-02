import { flushPromises, mount } from '@vue/test-utils'
import { NSelect, type SelectOption } from 'naive-ui'
import { describe, expect, it } from 'vitest'
import type { VNode } from 'vue'

import EntitySelect from '@/components/common/EntitySelect.vue'
import { CATEGORY_TREE } from '@/utils/tree'

interface Team {
  id: string
  name: string
  members?: string[]
}

function mountSelect(initial: Team | null) {
  return mount(EntitySelect<Team>, {
    props: {
      modelValue: initial?.id ?? null,
      fetcher: async () => ({ items: [{ id: 'a', name: 'Alpha', members: ['x'] }], count: 1 }),
      label: (team: Team) => team.name,
      initial,
    },
  })
}

describe('EntitySelect', () => {
  it('shows the initial record although the list does not contain it', async () => {
    const wrapper = mountSelect({ id: 'b', name: 'Beta' })
    await flushPromises()
    const options = wrapper.findComponent(NSelect).props('options') as {
      label: string
      value: string
    }[]
    expect(options.map((o) => o.label)).toEqual(['Beta', 'Alpha'])
  })

  it('names a record passed as `initial` after its value, instead of showing its id', async () => {
    const wrapper = mountSelect(null)
    await flushPromises()
    await wrapper.setProps({ modelValue: 'b' })
    await wrapper.setProps({ initial: { id: 'b', name: 'Beta' } })
    const options = wrapper.findComponent(NSelect).props('options') as { label: string }[]
    expect(options.map((o) => o.label)).toEqual(['Beta', 'Alpha'])
  })

  it('hands out only records loaded from the list', async () => {
    const wrapper = mountSelect({ id: 'b', name: 'Beta' })
    await flushPromises()
    const select = wrapper.findComponent(NSelect)
    select.vm.$emit('update:value', 'a')
    select.vm.$emit('update:value', 'b')
    expect(wrapper.emitted('select')).toEqual([
      [{ id: 'a', name: 'Alpha', members: ['x'] }],
      [null],
    ])
  })

  describe('page by page', () => {
    const PEOPLE: Team[] = Array.from({ length: 120 }, (_, i) => ({
      id: `u${i}`,
      name: `User ${i}`,
    }))
    const pages: number[] = []

    function mountPaged() {
      pages.length = 0
      return mount(EntitySelect<Team>, {
        props: {
          modelValue: null,
          fetcher: async ({ page = 1, page_size = 0 }) => {
            pages.push(page)
            const items = PEOPLE.slice((page - 1) * page_size, page * page_size)
            return { items, count: PEOPLE.length }
          },
          label: (team: Team) => team.name,
        },
      })
    }

    /** A scroll of the list to `fromBottom` pixels above its end. */
    function scroll(wrapper: ReturnType<typeof mountPaged>, fromBottom: number) {
      const target = { scrollHeight: 2000, clientHeight: 300, scrollTop: 1700 - fromBottom }
      wrapper.findComponent(NSelect).vm.$emit('scroll', { target } as unknown as Event)
      return flushPromises()
    }

    const labels = (wrapper: ReturnType<typeof mountPaged>) =>
      (wrapper.findComponent(NSelect).props('options') as SelectOption[]).map((o) => o.label)

    it('loads the next page well before the end of the list, until all are there', async () => {
      const wrapper = mountPaged()
      await flushPromises()
      expect(labels(wrapper)).toHaveLength(50)
      // Far from the end: nothing to fetch yet.
      await scroll(wrapper, 1000)
      expect(pages).toEqual([1])
      // Some rows left above the end: the next page comes in already.
      await scroll(wrapper, 300)
      expect(pages).toEqual([1, 2])
      expect(labels(wrapper)).toHaveLength(100)
      await scroll(wrapper, 0)
      await scroll(wrapper, 0)
      expect(pages).toEqual([1, 2, 3])
      expect(labels(wrapper)).toHaveLength(120)
      expect(labels(wrapper).at(-1)).toBe('User 119')
    })

    it('starts over with a new search', async () => {
      const wrapper = mountPaged()
      await flushPromises()
      await scroll(wrapper, 0)
      wrapper.findComponent(NSelect).vm.$emit('search', 'User')
      await new Promise((resolve) => setTimeout(resolve, 250))
      await flushPromises()
      expect(pages).toEqual([1, 2, 1])
      expect(labels(wrapper)).toHaveLength(50)
    })
  })

  describe('as a tree', () => {
    interface Category {
      id: string
      name: string
      path: string[]
    }
    const CATEGORIES: Category[] = [
      { id: 'p', name: 'Scanners', path: ['Scanners'] },
      { id: 'c', name: 'Cordless', path: ['Scanners', 'Cordless'] },
    ]
    const queries: (string | undefined)[] = []

    function mountTree() {
      queries.length = 0
      return mount(EntitySelect<Category>, {
        props: {
          modelValue: 'c',
          fetcher: async (params) => {
            queries.push(params.q)
            expect(params.page_size).toBe(50)
            const items = params.q
              ? CATEGORIES.filter((c) => c.name.includes(params.q!))
              : CATEGORIES
            return { items, count: items.length }
          },
          label: (c: Category) => c.path.join(' / '),
          tree: CATEGORY_TREE,
        },
      })
    }

    const text = (node: unknown) =>
      typeof node === 'string' ? node : mount({ render: () => node }).text()

    it('lists names indented below their parent and shows the full path when chosen', async () => {
      const wrapper = mountTree()
      await flushPromises()
      const select = wrapper.findComponent(NSelect)
      const options = select.props('options') as SelectOption[]
      const renderLabel = select.props('renderLabel') as (o: SelectOption, s: boolean) => VNode
      const child = renderLabel(options[1]!, false)
      expect(text(child)).toBe('Cordless')
      expect((child.props as { style: { paddingLeft: string } }).style.paddingLeft).toBe('16px')
      const renderTag = select.props('renderTag') as (p: { option: SelectOption }) => string
      expect(renderTag({ option: options[1]! })).toBe('Scanners / Cordless')
    })

    it('shows search hits flat, with their full path', async () => {
      const wrapper = mountTree()
      await flushPromises()
      const select = wrapper.findComponent(NSelect)
      select.vm.$emit('search', 'Cord')
      await new Promise((resolve) => setTimeout(resolve, 250))
      await flushPromises()
      expect(queries).toContain('Cord')
      const options = select.props('options') as SelectOption[]
      const renderLabel = select.props('renderLabel') as (o: SelectOption, s: boolean) => unknown
      expect(options.map((o) => renderLabel(o, false))).toEqual(['Scanners / Cordless'])
    })
  })
})
