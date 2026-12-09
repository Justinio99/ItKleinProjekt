<template>
  <section class="vid" :aria-label="`Video zu Bahn ${number}`">
    <div v-if="clips.length > 1" class="seg" role="group" aria-label="Video wählen">
      <button v-for="(c, i) in clips" :key="c.id" type="button" :aria-pressed="idx === i" @click="pick(i)">{{ i === 0 ? 'Bahn' : `Asslinie${clips.length > 2 ? ' ' + i : ''}` }}</button>
    </div>
    <div class="box" :style="{ aspectRatio: clip.aspect }" :class="{ portrait: clip.aspect < 1 }">
      <iframe
        v-if="loaded"
        class="frame"
        :src="embedUrl(clip.id)"
        :title="`${clip.title} (YouTube)`"
        loading="lazy"
        allow="encrypted-media; picture-in-picture; fullscreen"
        referrerpolicy="strict-origin-when-cross-origin"
        allowfullscreen
      ></iframe>
      <button v-else type="button" class="ph" @click="load">
        <span class="play" aria-hidden="true">▶</span>
        <span class="t1">{{ clip.title }} – Video laden</span>
        <span class="t2">Dabei werden Daten an YouTube übertragen.</span>
      </button>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { embedUrl, videosFor } from '../../data/holeVideos'

// Click-to-load YouTube clip: nothing is requested from YouTube before the user taps the placeholder.
const props = defineProps({ number: { type: Number, required: true } })
const clips = computed(() => videosFor(props.number))
const idx = ref(0)
const loaded = ref(false)
const clip = computed(() => clips.value[idx.value] || clips.value[0] || { id: '', aspect: 4 / 3, title: '' })
watch(() => props.number, () => {
  idx.value = 0
  loaded.value = false
})
function load() {
  loaded.value = true
}
function pick(i) {
  idx.value = i
  loaded.value = false
}
</script>

<style scoped>
.vid { margin-top: 0.75rem; }
.seg { display: inline-flex; padding: 3px; margin-bottom: 0.5rem; border-radius: 9999px; background: rgba(255, 255, 255, 0.08); }
.seg button { padding: 0.3rem 0.85rem; border-radius: 9999px; font-size: 0.78rem; font-weight: 700; color: rgba(255, 255, 255, 0.7); }
.seg button[aria-pressed='true'] { background: #ffd23f; color: #1b1300; }
.box { position: relative; width: 100%; overflow: hidden; border-radius: 1.25rem; background: #101a14; }
.box.portrait { max-width: 280px; margin: 0 auto; }
.frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.ph {
  position: absolute; inset: 0; width: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.35rem; padding: 0.75rem; text-align: center;
  background: linear-gradient(160deg, #1c3a29, #101a14); color: #fff;
}
.play { width: 3rem; height: 3rem; display: grid; place-items: center; border-radius: 9999px; background: #ffd23f; color: #1b1300; font-size: 1.1rem; padding-left: 3px; }
.t1 { font-weight: 700; font-size: 0.95rem; }
.t2 { font-size: 0.75rem; color: rgba(255, 255, 255, 0.65); max-width: 22rem; }
</style>
