<template>
  <div>
  <div v-if="sceneAvailable || videoAvailable">
    <div v-if="sceneAvailable && videoAvailable" class="seg" role="group" aria-label="Ansicht">
      <button type="button" :aria-pressed="mode === 'scene'" @click="mode = 'scene'">Zeichnung</button>
      <button type="button" :aria-pressed="mode === 'video'" @click="mode = 'video'">Echtes Video</button>
    </div>
    <div v-if="variants.length > 1" class="vars" role="group" aria-label="Spiellinie wählen" data-testid="variant-toggle">
      <button v-for="v in variants" :key="v.id" type="button" class="var" :aria-pressed="v.id === shown.variantId" @click="variantId = v.id">
        {{ v.name }}<span v-if="v.isDefault" class="var-def" title="Standard-Linie"> ★</span>
      </button>
    </div>
    <template v-if="mode === 'scene'">
      <HoleScene v-if="shown" :scene="shown" />
      <div v-else class="skeleton" aria-hidden="true" />
      <router-link v-if="scene && (can('holes.edit') || isMember)" :to="`/admin/bahnen/${hole.number}/linie`" class="edit-link">{{ can('holes.edit') ? 'Linie bearbeiten' : 'Eigene Linie zeichnen' }}</router-link>
    </template>
    <HoleLineVideo v-else-if="mode === 'video' && !videoFailed" :number="hole.number" :scene="shown" @failed="videoFailed = true" />
    <HoleMedia v-else :hole="hole" />
  </div>
  <HoleMedia v-else :hole="hole" />
  <p v-if="scene && scene.confidence === 'grob' && mode === 'scene'" class="hint-grob">
    Grobe Skizze aus dem Bahn-Video – Abweichungen möglich.
    <router-link v-if="can('holes.edit')" :to="`/admin/bahnen/${hole.number}/linie`">Korrigieren</router-link>
  </p>
  <HoleVideoEmbed :number="hole.number" />
  </div>
</template>

<script setup>
import { computed, onMounted, ref, shallowRef } from 'vue'
import { holeAnimation } from '../../lib/holeLine'
import { hasScene, loadScene, sceneWithVariant } from '../../lib/holeScene'
import { fetchSharedDoc } from '../../lib/holeLinesDb'
import { useRole } from '../../composables/useRole'
import HoleLineVideo from './HoleLineVideo.vue'
import HoleMedia from './HoleMedia.vue'
import HoleScene from './HoleScene.vue'
import HoleVideoEmbed from './HoleVideoEmbed.vue'

// Per hole: animated bank-shot diagram (default), real video with line overlay (toggle), or the photo.
const props = defineProps({ hole: { type: Object, required: true } })
const { can, isMember } = useRole()
const scene = shallowRef(null)
const variantId = ref(null)
// the scene with the chosen line variant (drawing, strength, animation and the video overlay all follow it)
const shown = computed(() => (scene.value ? sceneWithVariant(scene.value, variantId.value) : null))
const variants = computed(() => scene.value?.variants || [])
const sceneFailed = ref(false)
const videoFailed = ref(false)
const sceneAvailable = computed(() => hasScene(props.hole.number) && !sceneFailed.value)
const videoAvailable = computed(() => !!holeAnimation(props.hole.number) && !videoFailed.value)
const mode = ref(hasScene(props.hole.number) ? 'scene' : 'video')

onMounted(async () => {
  if (!hasScene(props.hole.number)) return
  try {
    scene.value = await loadScene(props.hole.number)
    if (!scene.value) throw new Error('scene invalid')
  } catch {
    sceneFailed.value = true
    mode.value = 'video'
    return
  }
  // a line saved for everybody by an admin (Firestore) replaces the bundled default line
  const shared = await fetchSharedDoc(props.hole.number)
  if (shared) {
    const s = await loadScene(props.hole.number, undefined, { shared: shared.line, sharedVariants: shared.variants })
    if (s) scene.value = s
  }
})
</script>

<style scoped>
.seg { display: inline-flex; padding: 3px; margin-bottom: 0.5rem; border-radius: 9999px; background: rgba(255, 255, 255, 0.08); }
.seg button { padding: 0.3rem 0.85rem; border-radius: 9999px; font-size: 0.78rem; font-weight: 700; color: rgba(255, 255, 255, 0.7); }
.seg button[aria-pressed='true'] { background: #ffd23f; color: #1b1300; }
.vars { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0 0 0.5rem; }
.var { padding: 0.3rem 0.8rem; border-radius: 9999px; font-size: 0.78rem; font-weight: 700; color: rgba(255, 255, 255, 0.78); background: rgba(255, 255, 255, 0.08); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12); }
.var[aria-pressed='true'] { background: rgba(93, 255, 170, 0.18); color: #fff; box-shadow: inset 0 0 0 1px rgba(93, 255, 170, 0.55); }
.var-def { color: #ffd23f; margin-left: 0.2em; }
.hint-grob { margin-top: 0.4rem; font-size: 0.78rem; color: #ffb869; }
.hint-grob a { margin-left: 0.4rem; font-weight: 700; text-decoration: underline; }
.skeleton { aspect-ratio: 16 / 6; border-radius: 1.25rem; background: rgba(255, 255, 255, 0.06); }
.edit-link { display: inline-block; margin-top: 0.4rem; font-size: 0.78rem; font-weight: 700; color: #ffd23f; text-decoration: underline; }
</style>
