<script setup lang="ts">
import { computed } from 'vue'
import type { CareerRow } from '@/engine/staff/view'

// An employee's seasons, newest first. A coordinator's say where his unit ranked (Jeff, Dec 29);
// a mark is explained below the table only when he has one.
const props = defineProps<{ rows: CareerRow[] }>()
const ranked = computed(() => props.rows.some((r) => r.rank))
const champion = computed(() => props.rows.some((r) => r.champion))
const awards = computed(() => [...new Set(props.rows.flatMap((r) => r.awards))])
</script>

<template>
  <div>
    <table>
      <thead><tr><th>Year</th><th>Team</th><th>Job</th><th v-if="ranked" class="num">Rank</th><th class="num">Record</th></tr></thead>
      <tbody>
        <tr v-for="r in rows" :key="r.key">
          <td>{{ r.year }}</td><td class="team">{{ r.team }}</td><td>{{ r.role }}</td>
          <td v-if="ranked" class="num">{{ r.rank }}</td>
          <td class="num">{{ r.record }}<span class="marks"><span v-if="r.champion" title="Won the championship">★</span><span v-if="r.awards.length" :title="r.awards.join(', ')">◆</span></span></td>
        </tr>
      </tbody>
    </table>
    <p v-if="champion || awards.length || ranked" class="notes">
      <span v-if="champion"><b>★</b> Won the championship</span>
      <span v-if="awards.length"><b>◆</b> {{ awards.join(', ') }}</span>
      <span v-if="ranked">Rank: his unit in the league, by total yards</span>
    </p>
  </div>
</template>

<style scoped>
table { border-collapse: collapse; width: 100%; font-size: 12px; font-variant-numeric: tabular-nums; }
th { font-size: 10px; font-weight: normal; opacity: 0.7; text-align: left; }
th, td { padding: 2px 4px; border-bottom: 1px solid var(--panel-light); white-space: nowrap; }
td.team { white-space: normal; }
.num { text-align: right; }
/* Room for both marks, so the records stay in line. */
.marks { display: inline-block; min-width: 26px; padding-left: 3px; text-align: left; color: var(--accent); }
th.num:last-child { padding-right: 30px; }
.notes { display: flex; flex-wrap: wrap; gap: 2px 12px; margin: 5px 0 0; font-size: 11px; opacity: 0.8; }
.notes b { color: var(--accent); font-weight: normal; }
</style>
