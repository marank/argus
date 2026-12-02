import { mount } from '@vue/test-utils'
import { NAutoComplete } from 'naive-ui'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import ScanCombobox from '@/components/common/ScanCombobox.vue'

describe('ScanCombobox', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('searches for what was typed last, while the parent holds the text', async () => {
    const searches: string[] = []
    // The parent keeps the text with v-model, as the preparation page does.
    const Parent = defineComponent(() => {
      const code = ref('')
      return () =>
        h(ScanCombobox, {
          modelValue: code.value,
          'onUpdate:modelValue': (value: string) => (code.value = value),
          options: [],
          onSearch: (q: string) => searches.push(q),
        })
    })
    const wrapper = mount(Parent)
    const input = wrapper.findComponent(NAutoComplete)
    // Typed one key at a time, with a pause before the last one.
    for (const text of ['S', 'S0', 'S00']) input.vm.$emit('update:value', text)
    await vi.advanceTimersByTimeAsync(300)
    input.vm.$emit('update:value', 'S001')
    await vi.advanceTimersByTimeAsync(300)
    expect(searches).toEqual(['S00', 'S001'])
  })
})
