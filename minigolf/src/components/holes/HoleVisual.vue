<template>
  <HoleLineVideo v-if="animated && !videoFailed" :number="hole.number" @failed="videoFailed = true" />
  <HoleMedia v-else :hole="hole" />
</template>

<script setup>
import { computed, ref } from 'vue'
import { holeAnimation } from '../../lib/holeLine'
import HoleLineVideo from './HoleLineVideo.vue'
import HoleMedia from './HoleMedia.vue'

// Holes with an animated ideal-line video show it instead of the photo (photo = fallback).
const props = defineProps({ hole: { type: Object, required: true } })
const videoFailed = ref(false)
const animated = computed(() => !!holeAnimation(props.hole.number))
</script>
