<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'

export interface ComboOption {
  value: string
  label: string
  description?: string
}

const props = withDefaults(defineProps<{
  options: ComboOption[]
  modelValue?: string
  placeholder?: string
}>(), {
  modelValue: '',
  placeholder: 'Search...'
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  select: [value: string]
}>()

const search = ref('')
const isOpen = ref(false)
const root = ref<HTMLElement | null>(null)

const filteredOptions = computed(() => {
  const term = search.value.trim().toLowerCase()

  if (!term) return props.options

  return props.options.filter(o =>
    `${o.label} ${o.description ?? ''}`
      .toLowerCase()
      .includes(term)
  )
})

function syncSelection() {
  const selected = props.options.find(
    o => o.value === props.modelValue
  )

  search.value = selected?.label ?? ''
}

function pickOption(option: ComboOption) {
  search.value = option.label
  isOpen.value = false

  emit('update:modelValue', option.value)
  emit('select', option.value)
}

function closeDropdown() {
  isOpen.value = false
  syncSelection()
}

function handleOutsideClick(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) {
    closeDropdown()
  }
}

watch(() => props.modelValue, syncSelection)
watch(() => props.options, syncSelection)

onMounted(() => {
  syncSelection()
  document.addEventListener('pointerdown', handleOutsideClick)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', handleOutsideClick)
})
</script>

<template>
  <div ref="root" class="combobox">
    <input
      v-model="search"
      type="text"
      class="city-select"
      :placeholder="placeholder"
      autocomplete="off"
      @focus="isOpen = true"
      @keydown.escape="closeDropdown"
    />

    <div
      v-if="isOpen"
      class="combo-options"
    >
      <button
        v-for="option in filteredOptions"
        :key="option.value"
        type="button"
        class="combo-option"
        @click="pickOption(option)"
      >
        <span>{{ option.label }}</span>
        <span v-if="option.description" class="combo-description">
          {{ option.description }}
        </span>
      </button>

      <div v-if="!filteredOptions.length" class="combo-empty">
        No matching options
      </div>
    </div>
  </div>
</template>

<style scoped>
.combobox {
  position: relative;
  width: 100%;
}

/* Search input */
.combobox input {
  width: 100%;
  box-sizing: border-box;
  min-height: 44px;
  padding: 8px 12px;
  font: inherit;
  color: var(--ink);
  background: var(--shadow);
  border: 0;
  box-shadow:
    0 calc(-1 * var(--px)) 0 var(--ink),
    0 var(--px) 0 var(--ink),
    calc(-1 * var(--px)) 0 0 var(--ink),
    var(--px) 0 0 var(--ink),
    3px 3px 0 var(--shadow);
}

.combobox input::placeholder {
  color: var(--ink);
  opacity: 0.55;
}

/* Dropdown */
.combo-options {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  z-index: 20;
  max-height: 260px;
  overflow-y: auto;
  margin: 0;
  padding: 4px;

  background: var(--shadow);
  box-shadow:
    0 calc(-1 * var(--px)) 0 var(--ink),
    0 var(--px) 0 var(--ink),
    calc(-1 * var(--px)) 0 0 var(--ink),
    var(--px) 0 0 var(--ink),
    3px 3px 0 var(--shadow);
}

/* Individual options */
.combo-option {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 36px;
  padding: 6px 12px;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.combo-option:hover,
.combo-option:focus-visible {
  background: var(--panel-light);
  color: var(--accent);
}

.combo-description {
  color: var(--ink);
  opacity: 0.65;
  font-size: 0.85em;
  white-space: nowrap;
}

.combo-empty {
  padding: 12px;
  color: var(--ink);
  opacity: 0.65;
  text-align: center;
}
</style>
