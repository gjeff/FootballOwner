<script setup lang="ts">
import { computed } from 'vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import { formatDate } from '@/utils/format'
import type { NewsItem } from '@/types/events'
import { useRouter } from 'vue-router'
import { tickerLabel } from './labels'

// The one way a complete News story is shown (Events & News §24.14): from the ticker, Recent
// News, Innovations, or automatically for a modal event. Opening it never changes the phase.

// `showNext` adds Previous and Next, which step through the list the story was opened from.
const props = defineProps<{ item: NewsItem | null; open: boolean; acknowledge?: boolean; showNext?: boolean }>()
const emit = defineEmits<{ close: []; next: []; previous: [] }>()

const when = computed(() => (props.item ? formatDate(props.item.date) : ''))
const label = computed(() => (props.item?.ticker ? tickerLabel({ ...props.item, lookBack: undefined }) : props.item?.fromRealLife ? 'News from Real Life' : ''))
const router = useRouter()
/** Stories that point to a management screen (suggestions) can open it. */
function openLink() {
  if (!props.item?.link) return
  emit('close')
  router.push({ name: props.item.link.route })
}
</script>

<template>
  <PixelDialog :open="open && !!item" :title="item?.headline ?? ''" @close="emit('close')">
    <template v-if="item">
      <p class="when"><span v-if="label" class="real">{{ label }} · </span>{{ when }}</p>
      <p v-for="(t, i) in item.description.split('\n\n')" :key="i">{{ t }}</p>
      <p v-if="item.consequence" class="consequence">{{ item.consequence }}</p>
      <p v-if="item.historicalComment" class="history"><span class="label">In Real-Life:</span> {{ item.historicalComment }}</p>
    </template>
    <template #footer>
      <button v-if="item?.link" class="btn" @click="openLink">Open {{ item.link.label }}</button>
      <button v-if="showNext" class="btn" @click="emit('previous')">Previous</button>
      <button v-if="showNext" class="btn" @click="emit('next')">Next</button>
      <button class="btn primary" @click="emit('close')">{{ acknowledge ? 'Continue' : 'Close' }}</button>
    </template>
  </PixelDialog>
</template>

<style scoped>
.when { margin-top: 0; opacity: 0.7; font-size: 12px; }
.real { color: var(--accent); }
.consequence { color: var(--accent); }
.history { opacity: 0.85; font-style: italic; }
.history .label { font-style: normal; color: var(--accent); }
</style>
