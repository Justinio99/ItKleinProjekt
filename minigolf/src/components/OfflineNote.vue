<template>
  <div v-if="!online" class="offline-note" role="status">
    <AppIcon name="info" :size="18" class="shrink-0" />
    <p class="text-sm leading-snug"><slot>Du bist offline. Diese Funktion braucht eine Internetverbindung.</slot></p>
  </div>
</template>

<script setup>
import AppIcon from './AppIcon.vue'
import { online } from '../lib/pwa'
</script>

<style scoped>
.offline-note {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  padding: 0.75rem 0.9rem;
  border-radius: 1rem;
  color: #ffd9d6;
  background: rgba(255, 139, 132, 0.12);
  box-shadow: inset 0 0 0 1px rgba(255, 139, 132, 0.35);
}
</style>
