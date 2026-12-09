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
          Das Spiel wird nach 24 Stunden gesperrt und gelöscht.
        </p>
      </div>
      <div data-testid="privacy-usage-stats">
        <h2 class="font-display text-lg font-bold text-white">Anonyme Nutzungsstatistik</h2>
        <p class="mt-1">
          Damit wir wissen, welche Funktionen der App genutzt werden, zählt die App anonym und nur
          zusammengefasst: wie oft sie geöffnet wird, wie lange eine Sitzung dauert (nur in groben Stufen wie
          «unter 1 Minute»), welche Funktionen und Seiten aufgerufen werden und wie viele Runden gespielt
          werden. Unterschieden wird nur, ob jemand eingeloggt (Mitglied) oder nicht eingeloggt (Gast) ist.
        </p>
        <p class="mt-2">
          Dabei werden keine Cookies gesetzt, keine Nutzer- oder Geräte-Kennungen gespeichert und Besuche nicht
          miteinander verknüpft. Gespeichert werden ausschliesslich Tagessummen in unserer Firebase-Datenbank
          (Google), die sich keiner Person zuordnen lassen. Wir selbst speichern keine IP-Adressen. Dafür ist keine
          Zustimmung nötig. Google Analytics wird nicht verwendet.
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
    </section>
  </div>
</template>
