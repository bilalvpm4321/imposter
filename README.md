# Impostor – The Word Game

A pass-the-phone party game. Everyone gets the same secret word, except the impostor.
Give one-word hints, find the bluffer.

## Run it
- **Quick:** open `index.html` in any browser (phone or desktop).
- **Install as an app (PWA):** serve the folder over HTTPS or localhost, then use "Add to Home Screen" / "Install".
  - Example: `python3 -m http.server 8080` then open http://localhost:8080

## How to play
1. Choose players (3–15), impostors, discussion time, categories, and whether the impostor sees a category hint.
2. Pass the phone. Each player holds the card to see their role, then lets go and passes it on.
3. Discuss with the timer running. Everyone gives hints about the word.
4. Vote, then tap "Reveal impostor".

## Files
- `index.html` – page shell
- `css/styles.css` – design tokens and styles (mobile-first)
- `js/words.js` – 600 words in 12 categories (edit freely)
- `js/app.js` – game logic and screens
- `sw.js`, `manifest.webmanifest`, `icon.svg` – offline and install support
