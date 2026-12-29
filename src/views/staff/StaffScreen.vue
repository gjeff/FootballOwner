<script setup lang="ts">
import { computed, ref } from 'vue'
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import CollapsibleSection from '@/components/ui/CollapsibleSection.vue'
import StaffDetails from '@/components/staff/StaffDetails.vue'
import HireDialog from '@/components/staff/HireDialog.vue'
import { useGameStore } from '@/stores/game'
import { staffSlots, type StaffSlot } from '@/engine/staff/view'
import { hiringOpen } from '@/engine/staff/hiring'
import { formatSalary } from '@/utils/format'

// Staff (General Management & Coaching §2, §7, §11): the owner's GM, head coach and
// coordinators. Sections start collapsed and open independently, so two can be compared side by
// side (Jeff, Dec 13: no accordion here). Hiring happens in its own popup, one job at a time and
// in order, opened here or from the Overview.

const store = useGameStore()
const g = computed(() => store.game)
const slots = computed(() => staffSlots(g.value))

const GAMES_LEFT = ['Preseason', 'RegularSeason', 'Playoffs', 'Championship']
// The same hiring popup as the Overview's (one job at a time, in order).
const hiringFor = ref<string | null>(null)
const firing = ref<StaffSlot | null>(null)
async function confirmFire() {
  const p = firing.value?.person
  firing.value = null
  if (p) await store.dismissStaff(p.id)
}
const afterLine = (slot: StaffSlot) => {
  if (hiringOpen(g.value)) return " You'll hire a replacement from a new shortlist before the year goes on."
  const interim = slot.role === 'HC' && GAMES_LEFT.includes(g.value.clock.phase)
    ? g.value.coaches.some((c) => c.teamId === g.value.userFranchiseId && (c.role === 'OC' || c.role === 'DC'))
      ? ' One of your coordinators will be interim head coach for the rest of the season.'
      : ' The assistants will run the team for the rest of the season.'
    : ''
  return `${interim} The job is filled at the next Start of League Year.`
}
</script>

<template>
  <ManagementFrame screen="staff">
    <div class="staff">
      <CollapsibleSection v-for="slot in slots" :id="slot.role" :key="slot.role" :title="slot.title">
        <template #tags>
          <span class="who">{{ slot.person ? slot.person.name : 'Vacant' }}<span v-if="slot.interim" class="tag">Interim</span></span>
        </template>

        <template v-if="slot.person">
          <p v-if="slot.interim" class="note">Interim head coach for the rest of the season; the job is filled at the Start of League Year.</p>
          <StaffDetails :person-id="slot.person.id">
            <p class="meta">
              Age {{ slot.person.age }} · {{ formatSalary(slot.person.salary ?? 0) }}/yr · {{ slot.person.tenure }} yr in the job
            </p>
          </StaffDetails>
          <div v-if="!slot.interim" class="actions">
            <button class="btn" :disabled="store.busy" @click="firing = slot">Dismiss</button>
          </div>
        </template>
        <template v-else>
          <p class="note">{{ slot.note ?? 'Choose from the shortlist.' }}</p>
          <!-- Hiring goes in order (GM, head coach, coordinators): only a job whose prerequisite is filled can be opened. -->
          <div v-if="slot.decisionId && !slot.note" class="actions">
            <button class="btn" :disabled="store.busy" @click="hiringFor = slot.decisionId">Hire</button>
          </div>
        </template>
      </CollapsibleSection>
    </div>

    <HireDialog :decision-id="hiringFor" @close="hiringFor = null" />
    <PixelDialog :open="!!firing" :title="`Dismiss ${firing?.person?.name ?? ''}?`" @close="firing = null">
      <p v-if="firing">Severance is {{ formatSalary(firing.severance) }}, paid this year.{{ afterLine(firing) }}</p>
      <template #footer>
        <button class="btn" @click="firing = null">Keep Him</button>
        <button class="btn" @click="confirmFire">Dismiss</button>
      </template>
    </PixelDialog>
  </ManagementFrame>
</template>

<style scoped>
.staff { display: grid; gap: 12px; }
.who { display: block; margin-top: 2px; color: var(--ink); font-weight: normal; text-transform: none; }
.tag { margin-left: 8px; font-size: 10px; border: 1px solid var(--accent); padding: 0 4px; font-weight: normal; }
.meta { margin: 0 0 8px; font-size: 12px; opacity: 0.8; }
.note { margin: 0 0 8px; font-size: 12px; opacity: 0.85; line-height: 1.4; }
.actions { display: flex; justify-content: flex-end; margin-top: 10px; }
</style>
