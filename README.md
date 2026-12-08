# Thijs wordt 40! ❄️

Een spring-spelletje in de sneeuw: de auto rijdt vanzelf, tik om over sneeuwpoppen,
pinguïns, kerstbomen, rollende sneeuwballen en ijsblokken te springen en pak de sterren.

- **Kleine mensen-modus** (groene knop): rustig tempo, lage obstakels, en je mag in de lucht nog 2x extra
  springen. Nooit game over: bots je, dan valt het obstakel uit elkaar in sneeuw en rijd je door.
- **Normale mensen-modus** (moeilijk): sneller (en steeds sneller), hogere obstakels, één sprong, bij botsing af. Met record.
- Bij **40 punten**: confetti en "Thijs wordt 40! Hiep hiep hoera!".

Besturing: tik/klik op het scherm, of spatiebalk / pijltje omhoog.

## Naam aanpassen

Voeg `?naam=Jan` toe aan de URL, of verander `'Thijs'` bovenaan `game.js`.

## Lokaal draaien

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

## Op GitHub Pages zetten

1. Maak een nieuwe repo (bijv. `papa-40-game`) en push deze map naar `main`.
2. Ga in de repo naar **Settings → Pages**, kies **Deploy from a branch**, branch `main`, map `/ (root)`.
3. Na ongeveer een minuut staat het spel op `https://<gebruiker>.github.io/papa-40-game/`.
