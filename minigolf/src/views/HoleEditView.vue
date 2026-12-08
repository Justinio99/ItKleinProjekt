<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <button type="button" class="icon-btn" aria-label="Zurück" @click="router.push('/bahnen')">
        <AppIcon name="left" :size="22" />
      </button>
      <div>
        <p class="kicker">Admin</p>
        <h1 class="text-3xl font-bold">Bahn-Infos bearbeiten</h1>
      </div>
    </header>

    <OfflineNote class="mt-4">Offline – Bahn-Infos und Fotos speichern geht nur mit Internetverbindung.</OfflineNote>
    <div v-if="!can('holes.edit')" class="glass mt-5 p-5 text-center text-white/60">
      Nur Admins können die Bahn-Infos bearbeiten.
    </div>

    <template v-else>
      <nav class="chips no-scrollbar mt-5" aria-label="Bahn wählen">
        <button
          v-for="h in holesStore.holes"
          :key="h.number"
          type="button"
          class="chip"
          :class="{ on: h.number === current, todo: h.placeholder }"
          :aria-pressed="h.number === current"
          :title="h.placeholder ? 'Noch Platzhalter' : 'Ausgefüllt'"
          @click="select(h.number)"
        >{{ h.number }}</button>
      </nav>
      <p class="mt-1.5 text-[11px] text-white/40">Gelb umrandet = noch Platzhalter.</p>

      <form class="glass mt-4 p-4 space-y-4" @submit.prevent="save">
        <label class="block">
          <span class="lbl">Titel</span>
          <input v-model="form.title" class="input" :maxlength="TITLE_MAX" :placeholder="`Bahn ${current}`" />
        </label>
        <label class="block">
          <span class="lbl">Tipp</span>
          <textarea v-model="form.tip" class="input min-h-28" :maxlength="TIP_MAX" placeholder="Ein Tipp für diese Bahn…"></textarea>
          <span class="mt-1 block text-right text-[11px] text-white/35">{{ form.tip.length }}/{{ TIP_MAX }}</span>
        </label>
        <div class="grid grid-cols-2 gap-3">
          <label class="block">
            <span class="lbl">Par (optional)</span>
            <select v-model="form.par" class="input">
              <option value="">–</option>
              <option v-for="n in 7" :key="n" :value="n">{{ n }}</option>
            </select>
          </label>
          <label class="block">
            <span class="lbl">Schwierigkeit</span>
            <select v-model="form.difficulty" class="input">
              <option value="">–</option>
              <option v-for="n in 5" :key="n" :value="n">{{ n }} von 5</option>
            </select>
          </label>
        </div>

        <div>
          <span class="lbl">Foto</span>
          <HoleMedia :hole="preview" />
          <template v-if="STORAGE_ENABLED">
            <div class="mt-2 flex gap-2">
              <label class="btn btn-ghost flex-1 !py-3 cursor-pointer">
                {{ uploading ? 'Lade hoch…' : 'Foto wählen' }}
                <input type="file" accept="image/*" class="sr-only" :disabled="uploading" @change="onFile" />
              </label>
              <button v-if="form.photoUrl" type="button" class="btn btn-ghost !px-4" aria-label="Foto entfernen" @click="removePhoto">
                <AppIcon name="trash" :size="18" />
              </button>
            </div>
            <p class="mt-1.5 text-[11px] text-white/40">Wird im Browser auf max. 1200 px verkleinert (WebP/JPEG).</p>
          </template>
          <template v-else>
            <p class="mt-2 rounded-2xl bg-sun/10 p-3 text-xs leading-snug text-sun/90">
              Foto-Upload ist noch nicht aktiv: Firebase Storage ist für dieses Projekt nicht eingerichtet.
              Bis dahin kannst du unten die Adresse eines Bilds (https://…) eintragen.
            </p>
            <label class="mt-2 block">
              <span class="lbl">Bild-URL (https)</span>
              <input v-model.lazy="form.photoUrl" class="input" inputmode="url" placeholder="https://…" maxlength="800" />
            </label>
          </template>
        </div>

        <p v-if="error" class="text-sm text-brand font-bold" role="alert">{{ error }}</p>
        <p v-if="saved" class="text-sm text-mint font-bold" role="status">Gespeichert.</p>
        <button type="submit" class="btn btn-sun w-full" :disabled="saving || uploading || !online">
          {{ saving ? 'Speichere…' : `Bahn ${current} speichern` }}
        </button>
        <button v-if="!holesStore.holes[current - 1].placeholder" type="button" class="btn btn-ghost w-full !py-3" :disabled="saving" @click="reset">
          Auf Platzhalter zurücksetzen
        </button>
      </form>
    </template>
  </div>
</template>

<script setup>
import OfflineNote from '../components/OfflineNote.vue'
import { online } from '../lib/pwa'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import HoleMedia from '../components/holes/HoleMedia.vue'
import { useHolesStore } from '../stores/holes'
import { useRole } from '../composables/useRole'
import { validateHoleInput, TIP_MAX, TITLE_MAX } from '../lib/holes'
import { STORAGE_ENABLED, uploadHolePhoto, deleteHolePhoto } from '../lib/holePhoto'
import { confirmDialog } from '../lib/dialog'

const router = useRouter()
const { can } = useRole()
const holesStore = useHolesStore()

const current = ref(1)
const form = reactive({ title: '', tip: '', par: '', difficulty: '', photoUrl: '', photoPath: '' })
const saving = ref(false)
const uploading = ref(false)
const saved = ref(false)
const error = ref('')
let oldPath = null // photo to delete after a successful save

const preview = computed(() => ({
  number: current.value,
  photoUrl: form.photoUrl || null,
}))

function fill() {
  const h = holesStore.holes[current.value - 1]
  const raw = holesStore.docs[current.value] || {}
  form.title = h.placeholder && !raw.title ? '' : h.title
  form.tip = h.placeholder ? '' : h.tip
  form.par = h.par ?? ''
  form.difficulty = h.difficulty ?? ''
  form.photoUrl = h.photoUrl || ''
  form.photoPath = h.photoPath || ''
  oldPath = null
  saved.value = false
  error.value = ''
}

function select(n) {
  current.value = n
  fill()
}

async function onFile(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  error.value = ''
  uploading.value = true
  try {
    const { url, path } = await uploadHolePhoto(current.value, file)
    if (form.photoPath && form.photoPath !== path) oldPath = form.photoPath
    form.photoUrl = url
    form.photoPath = path
  } catch (err) {
    error.value = err.message || 'Upload fehlgeschlagen.'
  } finally {
    uploading.value = false
  }
}

function removePhoto() {
  if (form.photoPath) oldPath = form.photoPath
  form.photoUrl = ''
  form.photoPath = ''
}

async function save() {
  error.value = ''
  saved.value = false
  const { ok, errors, value } = validateHoleInput(current.value, form)
  if (!ok) {
    error.value = errors[0]
    return
  }
  saving.value = true
  try {
    await holesStore.save(current.value, value)
    if (oldPath) await deleteHolePhoto(oldPath)
    oldPath = null
    saved.value = true
  } catch {
    error.value = 'Speichern nicht möglich. Fehlen dir die Admin-Rechte, oder sind die Regeln noch nicht aktiv?'
  } finally {
    saving.value = false
  }
}

async function reset() {
  const ok = await confirmDialog({
    text: `Titel, Tipp und Foto von Bahn ${current.value} auf den Platzhalter zurücksetzen?`,
    confirmText: 'Zurücksetzen',
    danger: true,
  })
  if (!ok) return
  form.title = ''
  form.tip = ''
  form.par = ''
  form.difficulty = ''
  removePhoto()
  await save()
}

onMounted(async () => {
  await holesStore.load(true)
  fill()
})
watch(() => holesStore.loaded, fill)
</script>

<style scoped>
@reference "../style.css";
.lbl { @apply block mb-1.5 text-[11px] font-bold uppercase tracking-wider text-white/50; }
.chips { display: flex; gap: 0.4rem; overflow-x: auto; padding: 2px; }
.chip {
  flex-shrink: 0; width: 2.5rem; height: 2.5rem; border-radius: 9999px;
  font-weight: 700; font-variant-numeric: tabular-nums;
  background: rgba(255, 255, 255, 0.08); color: rgba(255, 255, 255, 0.7);
}
.chip.todo { box-shadow: inset 0 0 0 1.5px rgba(255, 210, 63, 0.55); }
.chip.on { background: #ffd23f; color: #050b07; box-shadow: none; }
</style>
