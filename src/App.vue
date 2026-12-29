<script setup lang="ts">
import HelpDialog from '@/components/help/HelpDialog.vue'
import EmployeeCard from '@/components/staff/EmployeeCard.vue'
import PlayerCard from '@/components/players/PlayerCard.vue'
import DealsDialog from '@/components/players/DealsDialog.vue'
import RosterPreviewDialog from '@/components/players/RosterPreviewDialog.vue'
import WorkingOverlay from '@/components/ui/WorkingOverlay.vue'
</script>

<template>
  <RouterView />
  <PlayerCard />
  <EmployeeCard />
  <DealsDialog />
  <RosterPreviewDialog />
  <WorkingOverlay />
  <HelpDialog />
</template>
