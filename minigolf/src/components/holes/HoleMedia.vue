<template>
  <div class="media" :style="{ aspectRatio: ratio }">
    <img
      v-if="hole.photoUrl && !failed"
      :src="hole.photoUrl"
      :alt="`Foto Bahn ${hole.number}`"
      loading="lazy"
      decoding="async"
      @error="failed = true"
    />
    <template v-else>
      <HolePlaceholder :number="hole.number" />
      <span class="tag">Symbolbild · Foto folgt</span>
    </template>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import HolePlaceholder from './HolePlaceholder.vue'

const props = defineProps({
  hole: { type: Object, required: true },
  ratio: { type: String, default: '16 / 10' },
})
const failed = ref(false)
watch(() => props.hole.photoUrl, () => (failed.value = false))
</script>

<style scoped>
.media { position: relative; overflow: hidden; border-radius: 1.25rem; background: #0b1c12; }
.media img { width: 100%; height: 100%; object-fit: cover; display: block; }
.tag {
  position: absolute; right: 8px; bottom: 8px;
  padding: 2px 8px; border-radius: 9999px;
  font-size: 10px; font-weight: 700; letter-spacing: 0.04em;
  color: rgba(255, 255, 255, 0.85); background: rgba(0, 0, 0, 0.45);
}
</style>
