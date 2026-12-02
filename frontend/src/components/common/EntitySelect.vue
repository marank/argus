<script setup lang="ts" generic="T extends { id: Id }">
import { useDebounceFn } from '@vueuse/core'
import { NSelect, NTag, type SelectOption, type SelectRenderTag } from 'naive-ui'
import { computed, h, nextTick, onMounted, ref, shallowReactive, watch } from 'vue'

import type { Id, ListParams, Page } from '@/types/common'
import type { TreeOptions } from '@/utils/tree'

/**
 * Searchable select backed by a paginated API list endpoint.
 * Options are loaded on demand; the currently selected record is passed via `initial`
 * so its label shows without an extra request. `select` only hands out records loaded
 * from the list, never `initial`, which may be a reference with fewer fields.
 */
const props = withDefaults(
  defineProps<{
    fetcher: (params: ListParams) => Promise<Page<T>>
    label: (item: T) => string
    params?: ListParams
    initial?: T | T[] | null
    /** Items to list first (e.g. members of the chosen team); the order is kept otherwise. */
    prefer?: (item: T) => boolean
    /**
     * Records that form a tree, listed in tree order by the endpoint: the list shows each
     * record by its `name`, indented by its `depth`, while the field and the search results
     * show the full `label` (e.g. the path).
     */
    tree?: TreeOptions<T>
    multiple?: boolean
    placeholder?: string
    maxTagCount?: number | 'responsive'
    clearable?: boolean
    disabled?: boolean
    size?: 'small' | 'medium' | 'large'
  }>(),
  {
    params: undefined,
    initial: undefined,
    prefer: undefined,
    tree: undefined,
    placeholder: undefined,
    maxTagCount: undefined,
    clearable: true,
    size: undefined,
  },
)

const model = defineModel<Id | Id[] | null>({ default: null })
const emit = defineEmits<{
  select: [item: T | null]
  /** Labels of the selected records, as far as they are known (e.g. for filter chips). */
  labels: [labels: string[]]
}>()

const items = ref<T[]>([]) as { value: T[] }
const loading = ref(false)
// The options load in the background on mount; the spinner only matters while the list is open.
const open = ref(false)
// Records loaded from the list; `select` only hands these out, as only they are complete.
const known = new Map<Id, T>()
// What `initial` named, for labels of selected records that were not loaded (yet).
// Reactive: `initial` may arrive after the value (a form prefilled once loaded), and the
// label must follow then instead of showing the bare id.
const initials = shallowReactive(new Map<Id, T>())

function remember(list: T[]) {
  for (const item of list) known.set(item.id, item)
}

// While searching, a tree shows its hits flat, with their full labels.
const searching = ref(false)

/**
 * The list loads page by page while scrolling down. The next page is fetched well before
 * the end (`PREFETCH_PX` from the bottom), so scrolling does not stop at its edge. A tree
 * stays whole that way: the endpoint lists it in tree order, each page continues it.
 */
const PAGE_SIZE = 50
const PREFETCH_PX = 400
let query = ''
let pagesLoaded = 0
let total = 0
// Each new search or parameter change starts over; answers to an older one are dropped.
let generation = 0
let fetchingMore = false
const appending = ref(false)

function fetchPage(page: number) {
  return props.fetcher({ ...props.params, q: query || undefined, page, page_size: PAGE_SIZE })
}

async function load(q = '') {
  const current = ++generation
  query = q
  loading.value = true
  try {
    const page = await fetchPage(1)
    if (current !== generation) return
    searching.value = Boolean(q)
    remember(page.items)
    items.value = page.items
    pagesLoaded = 1
    total = page.count
  } finally {
    if (current === generation) loading.value = false
  }
}

async function loadMore() {
  if (fetchingMore || loading.value || items.value.length >= total) return
  const current = generation
  fetchingMore = true
  try {
    const page = await fetchPage(pagesLoaded + 1)
    if (current !== generation) return
    remember(page.items)
    // Appended rows keep the list where it is; Naive UI would jump back to the pending option.
    appending.value = true
    items.value = [...items.value, ...page.items]
    pagesLoaded += 1
    total = page.count
    await nextTick()
  } finally {
    appending.value = false
    fetchingMore = false
  }
}

function onScroll(event: Event) {
  const list = event.target as HTMLElement
  if (list.scrollHeight - list.scrollTop - list.clientHeight < PREFETCH_PX) void loadMore()
}

const onSearch = useDebounceFn((q: string) => load(q), 200)

const options = computed<SelectOption[]>(() => {
  const list = [...items.value]
  const selected = Array.isArray(model.value) ? model.value : model.value ? [model.value] : []
  const prefer = props.prefer
  const ordered = prefer
    ? [...list.filter((i) => prefer(i)), ...list.filter((i) => !prefer(i))]
    : list
  const tree = props.tree
  const result: SelectOption[] = ordered.map((item) => ({
    label: props.label(item),
    value: item.id,
    ...(tree && !searching.value ? { name: tree.name(item), depth: tree.depth(item) } : {}),
  }))
  for (const id of selected) {
    if (result.some((o) => o.value === id)) continue
    const item = known.get(id) ?? initials.get(id)
    if (item) result.unshift({ label: props.label(item), value: id })
  }
  return result
})

watch(
  () => props.initial,
  (value) => {
    for (const item of Array.isArray(value) ? value : value ? [value] : [])
      initials.set(item.id, item)
  },
  { immediate: true },
)
watch(
  () => JSON.stringify(props.params),
  () => load(),
)
onMounted(() => load())

watch(
  [model, options],
  () => {
    const selected = Array.isArray(model.value) ? model.value : model.value ? [model.value] : []
    emit(
      'labels',
      selected.flatMap((id) => {
        const option = options.value.find((o) => o.value === id)
        return option ? [String(option.label)] : []
      }),
    )
  },
  { immediate: true },
)

/** Selected items of a multiple select as soft, round chips instead of bordered boxes. */
const renderTag: SelectRenderTag = ({ option, handleClose }) =>
  h(
    NTag,
    {
      class: 'entity-tag',
      size: 'small',
      round: true,
      bordered: false,
      closable: !props.disabled,
      color: { color: 'var(--ar-primary-soft)', textColor: 'var(--ar-primary)' },
      onClose: (e: MouseEvent) => {
        e.stopPropagation()
        handleClose()
      },
    },
    { default: () => option.label as string },
  )

/** A tree's options in the list: the name, indented by depth. */
function renderTreeLabel(option: SelectOption) {
  if (typeof option.depth !== 'number') return option.label as string
  return h(
    'span',
    { class: 'tree-option', style: { paddingLeft: `${option.depth * 16}px` } },
    option.name as string,
  )
}

/**
 * The field of a single select shows the full label: Naive UI uses `renderTag` there before
 * `renderLabel`, which only the list should use.
 */
const renderSingleTag: SelectRenderTag = ({ option }) => option.label as string

function onUpdate(value: Id | Id[] | null) {
  model.value = value
  if (!Array.isArray(value)) emit('select', value ? (known.get(value) ?? null) : null)
}
</script>

<template>
  <NSelect
    :value="model"
    :options="options"
    :loading="loading && open"
    :multiple="multiple"
    :placeholder="placeholder"
    :max-tag-count="maxTagCount"
    :clearable="clearable"
    :disabled="disabled"
    :size="size"
    :render-tag="multiple ? renderTag : tree ? renderSingleTag : undefined"
    :render-label="tree ? renderTreeLabel : undefined"
    filterable
    remote
    @search="onSearch"
    :reset-menu-on-options-change="!appending"
    @scroll="onScroll"
    @update:value="onUpdate"
    @update:show="(value: boolean) => (open = value)"
  />
</template>
