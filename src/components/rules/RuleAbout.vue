<script setup lang="ts">
import { computed } from 'vue'
import type { MoneyText } from '@/data/rules/moneyText'
import type { RuleValue } from '@/types/game'

// A rule's "How it works" (Jeff, Dec 30): what it does, then each choice that can be made now.
const props = defineProps<{ text: MoneyText; options: readonly string[]; shown: RuleValue; /** What the buttons call a choice. */ name: (option: string) => string }>()
const choices = computed(() => props.options.flatMap((o) => (props.text.options?.[o] ? [{ option: o, why: props.text.options[o]! }] : [])))
</script>

<template>
  <div class="rule-about">
    <p v-for="(p, i) in text.about" :key="i">{{ p }}</p>
    <dl v-if="choices.length">
      <template v-for="c in choices" :key="c.option">
        <dt :class="{ on: c.option === shown }">{{ name(c.option) }}</dt>
        <dd>{{ c.why }}</dd>
      </template>
    </dl>
  </div>
</template>

<style scoped>
.rule-about { display: grid; gap: 6px; line-height: 1.4; }
.rule-about p { margin: 0; }
dl { margin: 0; }
dt { margin-top: 6px; font-weight: bold; }
.on { color: var(--accent); }
dd { margin: 0; opacity: 0.9; }
</style>
