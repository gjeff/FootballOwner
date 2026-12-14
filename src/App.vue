<script setup lang="ts">
import HelpDialog from '@/components/help/HelpDialog.vue'
import PlayerCard from '@/components/players/PlayerCard.vue'
import DealsDialog from '@/components/players/DealsDialog.vue'
import WorkingOverlay from '@/components/ui/WorkingOverlay.vue'
</script>

<template>
  <RouterView />
  <PlayerCard />
  <DealsDialog />
  <WorkingOverlay />
  <HelpDialog />
</template>
