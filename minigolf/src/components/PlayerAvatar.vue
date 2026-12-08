<template>
  <span
    class="avatar"
    :class="`avatar-${size}`"
    :style="{ '--c': colorFor(id) }"
    aria-hidden="true"
  >{{ initials(name) }}</span>
</template>

<script setup>
import { colorFor, initials } from '../lib/players'

defineProps({
  name: { type: String, default: '' },
  id: { type: Number, default: 1 },
  size: { type: String, default: 'md' }, // sm | md | lg
})
</script>

<style scoped>
.avatar {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  border-radius: 9999px;
  font-family: var(--font-display);
  font-weight: 700;
  color: #07110b;
  background: linear-gradient(145deg, var(--c), color-mix(in oklab, var(--c) 70%, black));
  box-shadow: 0 4px 14px color-mix(in oklab, var(--c) 40%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.45);
}
.avatar-sm { width: 28px; height: 28px; font-size: 11px; }
.avatar-md { width: 40px; height: 40px; font-size: 14px; }
.avatar-lg { width: 52px; height: 52px; font-size: 18px; }
</style>
