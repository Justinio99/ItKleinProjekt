<template>
  <Teleport to="body">
    <transition name="hcp-fade">
      <div v-if="open" class="hcp-backdrop" @click="close"></div>
    </transition>
    <transition name="hcp-slide">
      <section
        v-if="open"
        class="hcp-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hcp-info-title"
      >
        <div class="grab"><span class="bar"></span></div>
        <div class="body no-scrollbar">
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="kicker">Handicap</p>
              <h2 id="hcp-info-title" class="font-display text-2xl font-bold">So wird dein Handicap berechnet</h2>
            </div>
            <button type="button" class="icon-btn shrink-0" aria-label="Schliessen" @click="close">
              <AppIcon name="x" :size="18" />
            </button>
          </div>

          <p class="mt-3 text-[15px] leading-relaxed text-white/80">
            Dein Handicap zeigt, wie viele Schläge du über der Referenz von
            <b class="text-white">{{ cfg.referenceScore }}</b> Schlägen (Par 2 × 18 Bahnen) spielst.
            Damit können Anfänger und geübte Spieler fair verglichen werden.
          </p>

          <div class="formula mt-4">
            <span class="font-display font-bold text-sun">Handicap</span>
            <span>= Ø der besten {{ cfg.bestOf }} der letzten {{ cfg.windowSize }} Runden − {{ cfg.referenceScore }}</span>
          </div>

          <ol class="mt-4 space-y-2.5">
            <li v-for="(r, i) in rules" :key="i" class="rule">
              <span class="num">{{ i + 1 }}</span>
              <p>{{ r }}</p>
            </li>
          </ol>

          <div v-if="example" class="example mt-4">
            <p class="kicker !tracking-widest">Dein Beispiel</p>
            <p class="mt-1 text-sm leading-relaxed text-white/80">
              Beste {{ example.bestCount }} von {{ example.roundsInWindow }} gewerteten Runden im Schnitt:
              <b class="text-white">{{ example.bestAverage }}</b>
              → {{ fmtAvg(example.bestAverage) }} − {{ cfg.referenceScore }} =
              <b class="text-sun">Handicap {{ formatHandicap(example.value) }}</b><span v-if="rounded(example)"> (gerundet)</span>
            </p>
          </div>
          <div v-else class="example mt-4">
            <p class="kicker !tracking-widest">Beispiel</p>
            <p class="mt-1 text-sm leading-relaxed text-white/80">
              Beste {{ cfg.bestOf }} Runden: 40, 41, 42, 43 → Ø 41.5 → 41.5 − {{ cfg.referenceScore }} =
              <b class="text-sun">Handicap 5.5</b>
            </p>
          </div>

          <p class="mt-4 text-sm leading-relaxed text-white/70">
            <b class="text-white">Netto</b> = Brutto − Handicap. Ein Handicap von 6 bedeutet: Du bekommst 6 Schläge
            Vorgabe. Ein negatives Handicap heisst, dass du besser als die Referenz spielst.
          </p>

          <p class="mt-3 text-xs text-white/40">Vorschlag – die Formel kann vom Klub noch angepasst werden.</p>

          <button type="button" class="btn btn-sun w-full mt-5" @click="close">Verstanden</button>
        </div>
      </section>
    </transition>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { trackFeature } from '../stores/badges'
import { HANDICAP_CONFIG, formatHandicap } from '../lib/handicap'

const props = defineProps({
  open: { type: Boolean, default: false },
  /** Optional current handicap result to show a personal example. */
  example: { type: Object, default: null },
  config: { type: Object, default: () => HANDICAP_CONFIG },
})
const emit = defineEmits(['close'])
const cfg = computed(() => ({ ...HANDICAP_CONFIG, ...props.config }))

const rules = computed(() => {
  const c = cfg.value
  const list = [
    `Gewertet werden nur vollständige Runden über 18 Bahnen.`,
    `Es zählen deine letzten ${c.windowSize} gewerteten Runden. Davon wird der Durchschnitt deiner ${c.bestOf} besten (tiefsten) Resultate genommen.`,
    `Davon wird die Referenz ${c.referenceScore} abgezogen. Das Ergebnis wird auf 1 Dezimalstelle gerundet.`,
    `Mit weniger als ${c.minRounds} gewerteten Runden ist dein Handicap provisorisch.`,
    `Das Handicap liegt zwischen ${formatHandicap(c.minHandicap)} und ${formatHandicap(c.maxHandicap)}.`,
  ]
  if (c.maxChangePerRound != null) {
    list.push(`Pro Runde kann sich dein Handicap um höchstens ${c.maxChangePerRound} Punkte verändern.`)
  }
  return list
})

function fmtAvg(v) {
  return typeof v === 'number' ? v.toFixed(1) : '–'
}
function rounded(ex) {
  return typeof ex.bestAverage === 'number' && Math.abs(ex.bestAverage - cfg.value.referenceScore - ex.value) > 0.001
}
function close() {
  emit('close')
}
function onKey(e) {
  if (e.key === 'Escape') close()
}
watch(
  () => props.open,
  (v) => {
    if (v) trackFeature('handicap_view')
    if (v) window.addEventListener('keydown', onKey)
    else window.removeEventListener('keydown', onKey)
  },
)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped>
@reference "../style.css";
.hcp-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(0, 0, 0, 0.55);
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
}
.hcp-sheet {
  position: fixed;
  z-index: 61;
  left: 0;
  right: 0;
  bottom: 0;
  margin: 0 auto;
  max-width: 36rem;
  max-height: calc(92dvh - var(--tabbar));
  padding-bottom: var(--tabbar);
  display: flex;
  flex-direction: column;
  border-radius: 1.75rem 1.75rem 0 0;
  background: rgba(10, 26, 16, 0.96);
  -webkit-backdrop-filter: blur(24px);
  backdrop-filter: blur(24px);
  box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.14);
}
.grab { display: flex; justify-content: center; padding: 0.6rem 0 0.2rem; }
.bar { width: 42px; height: 5px; border-radius: 9999px; background: rgba(255, 255, 255, 0.25); }
.body {
  overflow-y: auto;
  padding: 0.5rem 1.25rem 1.25rem;
}
.formula {
  @apply flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-2xl bg-sun/10 ring-1 ring-sun/25 px-4 py-3 text-sm text-white/85;
}
.rule {
  @apply flex gap-3 text-sm leading-relaxed text-white/80;
}
.num {
  @apply h-6 w-6 shrink-0 rounded-full bg-white/10 grid place-items-center text-xs font-bold text-sun;
}
.example {
  @apply rounded-2xl bg-white/5 ring-1 ring-white/10 px-4 py-3;
}
.hcp-fade-enter-active,
.hcp-fade-leave-active { transition: opacity 0.25s ease; }
.hcp-fade-enter-from,
.hcp-fade-leave-to { opacity: 0; }
.hcp-slide-enter-active,
.hcp-slide-leave-active { transition: transform 0.35s cubic-bezier(0.2, 0.9, 0.25, 1); }
.hcp-slide-enter-from,
.hcp-slide-leave-to { transform: translateY(100%); }
</style>
