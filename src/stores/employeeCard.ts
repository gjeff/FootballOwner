import { defineStore } from 'pinia'
import { ref } from 'vue'

// The Employee Card (General Management & Coaching §7) is one global dialog, opened from any
// screen by person id, like the Player Card.
export const useEmployeeCardStore = defineStore('employeeCard', () => {
  const personId = ref<string | null>(null)
  const open = (id: string) => {
    personId.value = id
  }
  const close = () => {
    personId.value = null
  }
  return { personId, open, close }
})
