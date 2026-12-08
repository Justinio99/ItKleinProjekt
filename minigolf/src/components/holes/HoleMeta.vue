<template>
  <div v-if="hole.par != null || hole.difficulty != null" class="flex flex-wrap items-center gap-2">
    <span v-if="hole.par != null" class="chip">Par {{ hole.par }}</span>
    <span v-if="hole.difficulty != null" class="chip" :aria-label="`Schwierigkeit ${hole.difficulty} von 5`">
      Schwierigkeit
      <span class="dots" aria-hidden="true">
        <i v-for="d in 5" :key="d" :class="{ on: d <= hole.difficulty }"></i>
      </span>
    </span>
  </div>
</template>

<script setup>
defineProps({ hole: { type: Object, required: true } })
</script>

<style scoped>
.chip {
  display: inline-flex; align-items: center; gap: 0.4rem;
  padding: 0.25rem 0.65rem; border-radius: 9999px;
  font-size: 0.75rem; font-weight: 700; color: rgba(255, 255, 255, 0.8);
  background: rgba(255, 255, 255, 0.09);
}
.dots { display: inline-flex; gap: 3px; }
.dots i { width: 7px; height: 7px; border-radius: 9999px; background: rgba(255, 255, 255, 0.2); }
.dots i.on { background: #ffd23f; }
</style>
