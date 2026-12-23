# AchiPics automated tests

Run from the project root (after `npm install`):

    npx tsx --test tests/*.test.ts

Or add to package.json:  "test": "tsx --test tests/*.test.ts"

Files
- imagePricing.test.ts    TC01-TC25  cost per resolution (NB2 / NB3), resolution clamping, upscale rule
- promptSanitizer.test.ts TC26-TC34  prompt clean-up
- creditsApi.test.ts      TC35-TC50  credit routes and plans, demo mode (no database, random local port)

TC49 and TC50 describe the correct behaviour for two routes that are still unprotected. They fail today and
are marked `todo`, so they appear in the results without stopping the run. Remove `todo` once the routes are fixed.
