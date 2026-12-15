<script setup lang="ts" generic="T">
// The game's standard sortable table (see League Finances §14.2):
// first tap on a column sorts best-to-worst for that column, a second tap reverses it,
// another column starts at its own best-to-worst direction.
import { computed, ref } from 'vue'

export interface Column<R> {
  key: string
  label: string
  /** Sort direction that means best-to-worst for this column. */
  initial: 'asc' | 'desc'
  /** What to sort by. */
  value: (row: R) => number | string
  /** What to show. Defaults to the sort value. */
  format?: (row: R) => string
  /** Extra class on the cell, e.g. 'bad' for a warning value. */
  cellClass?: (row: R) => string
  numeric?: boolean
}

const props = defineProps<{
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  /** Rows to set apart (e.g. the player's franchise). */
  highlight?: (row: T) => boolean
  defaultSort?: string
  /** A row kept at the bottom whatever the sort, e.g. career totals. */
  footer?: T
  /** Rows can be tapped (emits select). */
  selectable?: boolean
  /** Highlighted rows without the ★ before them (the highlight alone is enough on some screens). */
  plainHighlight?: boolean
}>()

/** A row tapped, with the rows in their current order (e.g. to step through them on a card). */
const emit = defineEmits<{ select: [row: T, inOrder: T[]] }>()

const sortKey = ref(props.defaultSort ?? props.columns[0]?.key ?? '')
const dir = ref<'asc' | 'desc'>(props.columns.find((c) => c.key === sortKey.value)?.initial ?? 'asc')

function sortBy(col: Column<T>) {
  if (sortKey.value === col.key) dir.value = dir.value === 'asc' ? 'desc' : 'asc'
  else {
    sortKey.value = col.key
    dir.value = col.initial
  }
}

const sorted = computed(() => {
  const col = props.columns.find((c) => c.key === sortKey.value)
  if (!col) return props.rows
  const sign = dir.value === 'asc' ? 1 : -1
  return [...props.rows].sort((a, b) => {
    const x = col.value(a)
    const y = col.value(b)
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
    return c * sign
  })
})

const ariaSort = (key: string) => (sortKey.value === key ? (dir.value === 'asc' ? 'ascending' : 'descending') : 'none')
</script>

<template>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th v-for="col in columns" :key="col.key" :aria-sort="ariaSort(col.key)" :class="{ num: col.numeric, on: sortKey === col.key }">
            <button type="button" @click="sortBy(col)">
              {{ col.label }}<span class="arrow" aria-hidden="true">{{ sortKey === col.key ? (dir === 'asc' ? '▲' : '▼') : '' }}</span>
            </button>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in sorted" :key="rowKey(row)" :class="{ mine: highlight?.(row), starred: highlight?.(row) && !plainHighlight, pick: selectable }" @click="selectable && emit('select', row, sorted)">
          <td v-for="col in columns" :key="col.key" :class="[{ num: col.numeric }, col.cellClass?.(row) ?? '']">
            <!-- A screen may draw a cell itself (e.g. a face beside a name): slot "cell-<key>". -->
            <slot :name="`cell-${col.key}`" :row="row">{{ col.format ? col.format(row) : col.value(row) }}</slot>
          </td>
        </tr>
      </tbody>
      <tfoot v-if="footer">
        <tr>
          <td v-for="col in columns" :key="col.key" :class="{ num: col.numeric }">
            {{ col.format ? col.format(footer) : col.value(footer) }}
          </td>
        </tr>
      </tfoot>
    </table>
  </div>
</template>

<style scoped>
.table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
table { border-collapse: collapse; width: 100%; font-size: 12px; font-variant-numeric: tabular-nums; }
th, td { padding: 4px 6px; text-align: left; white-space: nowrap; }
th.num, td.num { text-align: right; }
th { position: sticky; top: 0; background: var(--panel); }
th button {
  border: 0; background: transparent; color: var(--accent); font: inherit; font-size: 11px;
  text-transform: uppercase; cursor: pointer; padding: 4px 0; min-height: 28px;
}
th.on button { text-decoration: underline; }
.arrow { display: inline-block; width: 10px; margin-left: 2px; font-size: 9px; }
/* First column stays put while the rest scrolls on a narrow screen. */
th:first-child, td:first-child { position: sticky; left: 0; background: var(--panel); z-index: 1; }
tbody tr { border-top: 1px solid var(--shadow); }
tfoot tr { border-top: 2px solid var(--accent); font-weight: bold; }
tr.pick { cursor: pointer; }
tr.pick:hover td { background: var(--shadow); }
tr.mine td { color: var(--accent); font-weight: bold; }
tr.starred td:first-child::before { content: '★ '; }
.bad { color: var(--bad); }
.good { color: var(--good); }
</style>
