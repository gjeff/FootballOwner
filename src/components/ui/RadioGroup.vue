<script setup lang="ts" generic="T extends string">
defineProps<{
  modelValue: T
  name: string
  options: { value: T; label: string; hint?: string }[]
}>()

defineEmits<{ 'update:modelValue': [value: T] }>()
</script>

<template>
  <div class="radio-group" role="radiogroup">
    <label v-for="o in options" :key="o.value" class="radio-row">
      <span class="text">
        <span>{{ o.label }}</span>
        <small v-if="o.hint">{{ o.hint }}</small>
      </span>
      <input
        type="radio"
        :name="name"
        :value="o.value"
        :checked="modelValue === o.value"
        @change="$emit('update:modelValue', o.value)"
      />
    </label>
  </div>
</template>

<style scoped>
.radio-row {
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
