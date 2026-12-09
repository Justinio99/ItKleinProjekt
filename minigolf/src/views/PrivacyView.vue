<template>
  <div class="page">
    <header>
      <p class="kicker">Rechtliches</p>
      <h1 class="text-4xl font-bold">Datenschutz</h1>
    </header>

    <section class="glass mt-6 p-5 space-y-4 text-[15px] leading-relaxed text-white/85">
      <div>
        <h2 class="font-display text-lg font-bold text-white">Lokale Spieldaten</h2>
        <p class="mt-1">
          Spielernamen und Punkte eines laufenden Spiels werden nur lokal in deinem Browser gespeichert
          (localStorage) und nicht an uns übermittelt.
        </p>
      </div>
      <div>
        <h2 class="font-display text-lg font-bold text-white">Club-Konto</h2>
        <p class="mt-1">
          Wenn du dich als Club-Member registrierst, speichert Firebase (Google) deine E-Mail-Adresse
          für die Anmeldung sowie Vorname, Nachname und die Angabe, ob du Club-Mitglied bist.
          Gespeicherte Resultate werden deinem Konto zugeordnet.
        </p>
      </div>
      <div>
        <h2 class="font-display text-lg font-bold text-white">Gemeinsames Spiel</h2>
        <p class="mt-1">
          Wenn du ein gemeinsames Spiel startest oder per QR-Code beitrittst, wirst du bei Firebase
          anonym angemeldet (zufällige ID, kein Konto nötig). Spielernamen, Punkte und diese ID
          werden in Firebase (Google) gespeichert, damit alle Teilnehmenden die Resultate live sehen.
          Das Spiel wird nach 24 Stunden gesperrt und gelöscht. Der Spiel-Code aus dem Link wird nicht
          an Google Analytics übermittelt.
        </p>
      </div>
      <div>
        <h2 class="font-display text-lg font-bold text-white">Google Analytics</h2>
        <p class="mt-1">
          Mit deiner Zustimmung verwenden wir Google Analytics, um anonymisiert zu erfahren, wie die App
          genutzt wird: aufgerufene Seiten, gestartete und beendete Spiele, Anzahl Spieler pro Spiel,
          eingetragene Schläge pro Bahn sowie die Nutzung von Statistik, Reglement und Bahn-Videos.
          Spielernamen und E-Mail-Adressen werden dabei nicht an Google Analytics übermittelt.
          Ohne Zustimmung wird Google Analytics nicht geladen.
        </p>
      </div>
      <div>
        <h2 class="font-display text-lg font-bold text-white">YouTube-Videos</h2>
        <p class="mt-1">
          Zu den Bahnen zeigen wir Videos von YouTube. Sie werden erst geladen, wenn du auf «Video laden» tippst;
          dann wird eine Verbindung zu YouTube (youtube-nocookie.com, Google) hergestellt und deine IP-Adresse
          und Geräteangaben werden an YouTube übertragen. Vorher werden keine Daten an YouTube gesendet.
        </p>
      </div>
      <div>
        <h2 class="font-display text-lg font-bold text-white">Deine Auswahl</h2>
        <p class="mt-1">
          Aktuell:
          <b :class="consent.granted ? 'text-mint' : 'text-white'">
            {{ consent.choice === null ? 'noch nicht entschieden' : consent.granted ? 'Analytics erlaubt' : 'Analytics abgelehnt' }}
          </b>
        </p>
        <button type="button" class="btn btn-ghost mt-3 w-full" @click="consent.openBanner()">
          Datenschutz-Einstellungen ändern
        </button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { useConsentStore } from '../stores/consent'

const consent = useConsentStore()
</script>
