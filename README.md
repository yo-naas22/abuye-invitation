# abuye-invitation

A simple, elegant, mobile-friendly three-page invitation website built with **only HTML, CSS, and vanilla JavaScript** — no frameworks, no backend, no database, and fully compatible with GitHub Pages.

## Project Structure

- `index.html` — All three pages (`Homepage`, `Celebration`, and `Acceptance Letter`) in a single static document
- `style.css` — Soft pink, cream, and beige styling, responsive layout, and subtle animations
- `script.js` — Page transitions, viewport-safe dodging **NO** button (desktop + mobile touch), gentle celebration animation, and self-contained pure-JS PDF download generator
- `README.md` — Project overview and GitHub Pages deployment instructions

## Pages

1. **Homepage**: Displays *"Hey Mahii!"* and *"Would you like to go with me to Abuye on Monday morning?"* with **YES!** and a playful **NO** button that smoothly moves to a random safe position inside the viewport whenever someone tries to hover, click, or touch it.
2. **Celebration**: After clicking **YES!**, displays *"Well, look who's making plans!"* and *"That's great! Looks like Monday morning just got more interesting."* with a subtle celebratory burst and a **Continue** button.
3. **Acceptance Letter**: Displays **YOUR OFFICIAL YES!**, the acceptance note, a working offline-capable **Download PDF** button (generates `Mahii-Official-Yes.pdf` directly in the browser with no external libraries), and the Telegram reminder below it.

## Running Locally

Open `index.html` directly in any modern browser, or serve the folder locally:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Deploying on GitHub Pages

1. Push all four files (`index.html`, `style.css`, `script.js`, `README.md`) to the root of a GitHub repository.
2. Open **Settings → Pages** in your repository.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` (or your default branch) and `/ (root)`.
4. Click **Save**. Your site will be live at `https://<your-username>.github.io/<repo-name>/`.
