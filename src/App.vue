<script setup lang="ts">
import HelpDialog from '@/components/help/HelpDialog.vue'
import PlayerCard from '@/components/players/PlayerCard.vue'
</script>

<template>
  <RouterView />
  <PlayerCard />
  <HelpDialog />
</template>
