<script setup lang="ts">
defineProps<{ label: string; hint?: string; modelValue: boolean }>()
defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>

<template>
  <label class="toggle-row">
    <span class="text">
      <span>{{ label }}</span>
      <small v-if="hint">{{ hint }}</small>
    </span>
    <input
      type="checkbox"
      :checked="modelValue"
      @change="$emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
    />
  </label>
</template>

<style scoped>
.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  cursor: pointer;
}
.text { display: grid; gap: 2px; }
small { opacity: 0.7; font-size: 12px; }
input { width: 22px; height: 22px; accent-color: var(--good); flex-shrink: 0; }
</style>
