# Custom dialogue artwork

Original NodeUO dialogue backgrounds generated on 2026-10-02 using the built-in `image_gen.imagegen` tool. Exact prompts and provenance are in `provenance.json`. Git tracks both the PNG masters and the WebP files here. The production client ships the WebP files in both graphics modes, independently of NodeUO Originals.

| Master | Runtime asset | Scene |
|---|---|---|
| bank-candlelight-v1.png | /custom/npc-dialog/bank-candlelight-v1.webp | Candlelit medieval bank |
| town-blue-hour-v1.png | /custom/npc-dialog/town-blue-hour-v1.webp | Stone town at blue hour |

WebP encoding uses sharp with quality 90 and effort 6, retaining the original dimensions. `src/ui/npc-dialog-art.js` selects the catalog entry; `npc-dialog-gump.js` loads only the current background and provides a world-image fallback. No character or inventory appearance is baked into these backgrounds.

Keep versioned filenames when revising art to avoid stale browser caches. These images are contextual fantasy illustrations; they are not an exact reconstruction of every NPC's location.
