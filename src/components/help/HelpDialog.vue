<script setup lang="ts">
import { computed } from 'vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import { useHelpStore } from '@/stores/help'

const help = useHelpStore()

const paragraphs = computed(() => {
  const body = help.page?.body
  if (body === undefined) return []
  return Array.isArray(body) ? body : [body]
})
const pageCount = computed(() => help.topic?.pages.length ?? 0)
</script>

<template>
  <PixelDialog :open="help.topic !== null" :title="help.topic?.title ?? ''" @close="help.close()">
    <div v-if="help.page" class="help-body">
      <h3 v-if="help.page.title">{{ help.page.title }}</h3>
      <p v-for="(text, i) in paragraphs" :key="i">{{ text }}</p>
      <component :is="help.page.component" v-if="help.page.component" v-bind="help.page.props" />
    </div>

    <template #footer>
      <span v-if="pageCount > 1" class="progress">{{ help.pageIndex + 1 }} / {{ pageCount }}</span>
      <button v-if="!help.isFirst" class="btn" @click="help.prev()">Back</button>
      <button v-if="!help.isLast" class="btn primary" @click="help.next()">Next</button>
      <button v-else class="btn primary" @click="help.close()">Done</button>
    </template>
  </PixelDialog>
</template>

<style scoped>
.help-body { display: grid; gap: 8px; max-height: 60vh; overflow-y: auto; user-select: text; }
.help-body h3 { margin: 0; color: var(--accent); font-size: 14px; text-transform: uppercase; }
.help-body p { margin: 0; line-height: 1.4; }
.progress { margin-right: auto; align-self: center; opacity: 0.7; font-size: 12px; }
</style>
