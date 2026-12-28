<script setup lang="ts">
defineProps<{ open: boolean; title: string; /** In front of another popup: its layer (utils/layers). */ layer?: number }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <!-- Teleport to <body> so the dialog is never clipped by a parent's overflow -->
  <Teleport to="body">
    <div v-if="open" class="overlay" :style="layer ? { zIndex: layer } : undefined" @click.self="emit('close')">
      <div class="dialog" role="dialog" aria-modal="true" :aria-label="title">
        <h2 class="dialog-title">{{ title }}</h2>
        <div class="dialog-body"><slot /></div>
        <div class="dialog-footer"><slot name="footer" /></div>
      </div>
    </div>
  </Teleport>
</template>
