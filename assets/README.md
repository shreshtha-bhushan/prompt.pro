# Assets

| Folder | What it holds |
| --- | --- |
| `brand/` | The logo in every form, for any place that asks for it |
| `icons/` | The icons that the extension ships with. Nothing else in `assets/` goes into the package |
| `store/` | The Chrome Web Store listing: icon, promo tiles and screenshots |
| `readme/` | Pictures in the README of this repository |

Names are in small letters with hyphens, and end with the size where it matters: `icon-128.png`, `promo-440x280.png`.

## The logo

There is one logo: a white star on a dark tile. Without the tile it is the star alone, `brand/mark-white.svg`.

The files in `brand/`, `icons/` and `store/` (not its screenshots) are generated, and so are the favicons and app icons of both websites. Do not edit or replace one by hand. Change `scripts/generate-brand-assets.mjs` and run it from the repo root, with the folder of the landing page's repository:

```
node scripts/generate-brand-assets.mjs ../promptproLaunch/PromptProLanding
```

The screenshots come from `node scripts/make-store-pictures.js`.

| File in `brand/` | Use |
| --- | --- |
| `icon.svg`, `icon-1024.png`, `icon-512.png`, `icon-192.png` | App icon, transparent corners |
| `icon-maskable-512.png` | Android home screen (full bleed, mark inside the safe zone) |
| `apple-touch-icon-180.png` | iOS home screen (full bleed, iOS rounds the corners) |
| `favicon.svg`, `favicon.ico` | Browser tab |
| `mark-white.svg`, `mark-black.svg` | The star alone, for single-colour use |
| `wordmark-on-dark.png`, `wordmark-on-light.png` | Logo with name, transparent background |
| `google-oauth-logo-120.png` | Google Cloud, OAuth consent screen, App logo |
| `social-share-1200x630.png` | Link previews |

## Google OAuth branding form

| Field | Value |
| --- | --- |
| App name | `PromptPro` |
| App logo | `google-oauth-logo-120.png` |
| Application home page | `https://promptpro.one` |
| Application privacy policy link | `https://app.promptpro.one/privacy` |
| Application terms of service link | `https://app.promptpro.one/terms` |
| Authorized domain | `promptpro.one` (covers `app.promptpro.one`) |
