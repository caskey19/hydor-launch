# Hydor landing page

A scroll-driven landing page for Hydor with a real-time 3D bottle, the brand's own film and photos, and a working cart with a demo checkout.

## Run it

Needs Node.js 18 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:5173. To try it on your iPhone, connect it to the same Wi-Fi and open the "Network" address Vite prints (for example http://192.168.1.20:5173).

Production build: `npm run build`, then `npm run preview` (http://localhost:4173). The `dist/` folder can go on any static host.

## What's where

- `index.html`: all page markup and copy (copy is taken from hydorwater.com). The page opens like hydorwater.com: "Welcome to the World of HYDOR" over the studio bottle film, then the 3D bottle takes over as you scroll.
- `src/three/bottle.js`: the bottle model. Proportions were measured from Hydor's own footage; the numbers are in `DIM` and the print layout is the `front.layout` block.
- `src/three/textures.js`: condensation, the printed HYDOR logo with the droplet O, and the back print, all generated in code.
- `src/three/stage.js`: lighting, camera and the six scroll scenes (`PORTRAIT` for phones, `LANDSCAPE` for wider screens).
- `src/three/packshots.js`: renders the clean bottle portrait used in the shop and cart. Pack sizes are shown as a count card (one droplet per bottle), since there is no official case packaging yet.
- `src/products.js`: **prices, case sizes (12, 24, 48), subscription discount and shipping. These are placeholders**, since the real site lists none. Edit them here and the shop, cart and checkout all follow.
- `src/cart/`: cart (saved in localStorage, synced across tabs) and the demo checkout.
- `public/media/`: frames and web-sized cuts of `Hydor_Bottle_Video_C.mp4` and `Hydor_Media_Block_Video_v3_C.mp4`.

## Behaviour notes

- iPhone first: safe-area insets, `svh` for the pinned 3D stage (it doesn't jump when Safari's toolbar hides), `dvh` for the cart and checkout, 16px inputs so iOS doesn't zoom.
- The live 3D bottle is dry (no condensation beads) so scrolling stays smooth; the condensation code is still in `textures.js` for stills (`createBottle({ condensation: true })`).
- Videos: desktop gets the original 1080p footage untouched; phones get full-resolution portrait crops. Animated WebP versions are used only if the phone refuses video autoplay (Low Power Mode).
- The 3D view lowers its resolution by itself if a phone can't keep up, and stops drawing when it's off screen.
- No WebGL (or `?nogl` in the URL): the stage plays the real studio bottle film instead.
- Reduced motion: no intro, no idle movement, the film doesn't autoplay.
- Checkout is a demo: it validates the form and confirms an order but takes no payment. Hook `placeOrder()` in `src/cart/checkout.js` to Shopify or Stripe to go live.

## Live site

Every push to `main` builds and deploys to GitHub Pages through `.github/workflows/pages.yml`: https://caskey19.github.io/hydor-launch/
