# 🎭 MemeKlasse – Make it Meme für deine Klasse

Ein komplettes **Make it Meme**-Partyspiel auf Deutsch – gebaut für **GitHub Pages** (statisch, ohne Build-Schritt) und **Supabase Realtime** (echte Mehrspieler-Lobbies für die ganze Klasse).

## ✨ Features
- **Alle Spielmodi:** Normal (zufällige Vorlage), Gleiches Meme (alle dieselbe Vorlage), Entspannt (ohne Zeitdruck).
- **Klassen-Lobby:** 6-stelliger Raumcode, Einladungslink, Avatar-Auswahl, Host-Moderation (Spieler kicken, Memes überspringen).
- **Schul-WLAN-sicher & flexibel:** 10 eingebaute lokale SVG-Vorlagen + eigener Bild-Upload + externe Bild-/GIF-Links.
- **Abstimmung & Punkte:** 👍 Gut (+100), 😐 Meh (+25), 👎 Nope (-25) und ⭐ Meme-Buddy (+150).
- **Solo-Testmodus:** Sofort im Browser mit 3 Klassen-Bots ausprobieren.

## 🚀 Schritt 1: Supabase Datenbank einrichten
1. Öffne dein Supabase-Projekt → **SQL Editor**.
2. Kopiere den gesamten Inhalt aus [`supabase/schema.sql`](supabase/schema.sql) hinein und klicke auf **Run**.
3. Die Zugangsdaten sind bereits in [`config.js`](config.js) eingetragen.

## 🌐 Schritt 2: Auf GitHub Pages hosten
1. Lade diesen Ordner in ein GitHub-Repository hoch.
2. Öffne auf GitHub **Settings → Pages**.
3. Wähle unter *Build and deployment* → **Deploy from a branch** → Branch `main` → Ordner `/ (root)`.
4. Nach ~1 Minute ist eure Klassen-Seite online!
