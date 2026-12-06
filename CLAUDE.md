# ANET (anetkruiden.nl) — werkafspraken

Lees ook AGENTS.md (Lovable-koppeling), PLAN.md en DESIGN.md.

## Stack
- TanStack Start (React 19) + Vite 8, gebouwd met `@lovable.dev/vite-tanstack-config`.
- Backend: Supabase-project "trainingcoach", tabellen met voorvoegsel `anet_`.
  URL en publishable key staan als standaard in `src/lib/supabase.ts`; geheime sleutels nooit in de code.
- Pakketbeheer: bun (`bun install`, `bun run build`, `bun run test`).

## Hosting: Cloudflare Workers
- `bun run build` maakt via nitro (preset cloudflare-module) een Worker in `.output/`
  en zet `.wrangler/deploy/config.json`, zodat `npx wrangler deploy` vanuit de repo-root
  automatisch `.output/server/wrangler.json` gebruikt.
- `wrangler.jsonc` in de root wordt bij de build samengevoegd met die gegenereerde config:
  daar staan de Worker-naam (`anetkruiden`) en de domeinen anetkruiden.nl en www.anetkruiden.nl.
- Cloudflare Workers Builds is gekoppeld aan deze repo: elke push naar `main` gaat live,
  andere branches krijgen een preview-URL.
- Lovable synchroniseert ook nog met `main` (alleen voor de preview). Houd `main` dus altijd werkend
  en herschrijf geen gepushte geschiedenis.

## Controle vóór een push
`bun run build` moet slagen; `bun run test` voor logica-wijzigingen.
