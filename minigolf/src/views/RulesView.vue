<template>
  <div class="page">
    <header class="flex items-center gap-4">
      <img :src="logo" alt="Minigolf-Club Bern" class="h-16 w-16 rounded-full ring-2 ring-white/20" />
      <div>
        <p class="kicker">Reglement</p>
        <h1 class="text-3xl font-bold leading-tight">Betonbahnen</h1>
      </div>
    </header>

    <ol class="mt-6 space-y-3">
      <li v-for="(r, i) in rules" :key="i" class="glass !rounded-2xl p-4 flex gap-3">
        <span class="num">{{ i + 1 }}</span>
        <!-- eslint-disable-next-line vue/no-v-html -->
        <p class="text-[15px] leading-relaxed text-white/85 rule" v-html="r"></p>
      </li>
    </ol>

    <button type="button" class="btn btn-ghost w-full mt-6" @click="close">Schliessen</button>

    <div class="mt-6 text-center">
      <button type="button" class="text-sm font-bold text-sun underline underline-offset-4" data-testid="replay-onboarding" @click="onboarding.openManual()">
        Einführung erneut ansehen
      </button>
    </div>
    <footer class="mt-3 text-center text-sm text-white/55 space-x-2">
      <router-link to="/datenschutz" class="underline underline-offset-4 hover:text-sun">Datenschutz</router-link>
      <span aria-hidden="true">·</span>
      <button type="button" class="underline underline-offset-4 hover:text-sun" @click="consent.openBanner()">
        Datenschutz-Einstellungen
      </button>
    </footer>
  </div>
</template>

<script setup>
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useConsentStore } from '../stores/consent'
import { useOnboardingStore } from '../stores/onboarding'
import { track } from '../lib/analytics'
import logo from '../assets/logo-mcbern.png'

const router = useRouter()
const consent = useConsentStore()
const onboarding = useOnboardingStore()

onMounted(() => track('rules_view'))

// Static text from the original app (contains <b> markup).
const rules = [
  "Zweck des Spieles ist es, den Ball bei jeder Bahn mit möglichst wenig Schlägen und Zusatzpunkten vom Abschlagpunkt in das Loch zu spielen. Jeder Schlag zählt 1 Punkt. Der nächste Schlag darf immer erst ausgeführt werden, wenn sich der Ball nicht mehr bewegt. Der Ball darf nur mit einem Schlag mit dem Stock gespielt werden, also nicht geschoben, gezogen oder geschaufelt werden.",
  "Auf jeder Bahn kann gespielt werden, bis der Ball im Loch ist oder inkl. Zusatzpunkte maximal 6 Punkte erreicht sind. Ist der Ball mit 6 Punkten noch nicht im Loch, muss zusätzlich ein Zusatzpunkt gezählt werden. 7 Punkte sind das Maximum für eine Bahn!",
  "Bleibt ein Ball an einer Bande oder einem Hindernis auf einer weissen Markierung liegen, kann er rechtwinklig zur Bande an den Rand dieser Markierung gelegt werden.",
  "Verlässt ein Ball die Bahn nach der quer über die Bahn führende breite weisse Linie (Hindernislinie), wird er an der Stelle, an der er die Bahn verlassen hat, <b>ohne Zusatzpunkt</b>, wieder in die Bahn gelegt. Vor der Hindernislinie wird wieder vom Abschlagpunkt aus gespielt.",
  "<b>Bahnen 3, 4, 8, 9, 16, 17:</b> Durchläuft ein Ball mit einem Schlag das Hindernis nicht vollständig, muss der nächste Schlag immer wieder vom Abschlagpunkt aus gespielt werden. Nach drei erfolglosen Versuchen wird unter Anrechnung eines Zusatzpunktes nach dem Hindernis (nach der Hindernislinie) weitergespielt.",
  "<b>Bahnen 1, 2, 5, 10, 11, 12, 13, 14:</b> Erreicht ein Ball mit einem Schlag nicht wenigstens die quer über die Bahn führende weisse Linie, muss der nächste Schlag immer wieder vom Abschlag gespielt werden. Nach drei erfolglosen Versuchen wird unter Anrechnung eines Zusatzpunktes nach dem Hindernis (nach der Hindernislinie) weitergespielt.",
  "<b>Bahn 6:</b> Landet ein Ball nach dem Hindernis nicht unmittelbar auf der <b>Spielfläche</b>, muss der nächste Schlag wieder vom Abschlagpunkt aus gespielt werden, <b>auch dann, wenn der Ball auf diese zurückspringt</b>",
  "<b>Bahn 7 (Weitschlag):</b> Das Hindernis ist überwunden, sobald der Ball zwischen den beiden Pfosten hindurch gespielt ist. Bleibt ein Ball im Rasen liegen, wird er <b>unter Anrechnung eines Zusatzpunktes</b> in gerader Linie zum Loch in den Kreis gelegt.",
  "<b>Bahn 10:</b> Der Ball darf nicht fliegen. Er muss die Bahn zwischen den Wellen berühren.",
  "<b>Bahn 15:</b> Das Hindernis ist überwunden, wenn der Ball mit einem Schlag das Plateau erreicht hat. Nach drei erfolglosen Versuchen wird unter Anrechnung eines Zusatzpunktes vom Hilfsabschlag¬punkt auf dem Plateau aus weitergespielt. Bleibt der Ball auf dem Plateau liegen, kann er (ohne Zusatzpunkt) vom Hilfsabschlagpunkt aus weitergespielt werden.",
  "<b>Bahn 18:</b> Der Ball muss mit einem Schlag vom Abschlagpunkt aus die Säule erreichen. Nach drei erfolglosen Versuchen wird ein Zusatzpunkt angerechnet und das Spiel beendet."
]

function close() {
  if (window.history.state && window.history.state.back) router.back()
  else router.push('/')
}
</script>

<style scoped>
@reference "../style.css";
.num {
  @apply h-8 w-8 shrink-0 rounded-full bg-brand/90 text-white font-display font-bold text-sm grid place-items-center;
}
.rule :deep(b) { color: #ffd23f; font-weight: 700; }
</style>
