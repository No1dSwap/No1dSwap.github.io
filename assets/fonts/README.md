# Self-hosted typefaces

Three variable font files served same-origin under `font-src 'self'` with zero external requests, each unmodified under the SIL Open Font License 1.1 (licence texts sit beside them):

- **Inter** (`--font-sans`): body copy, prose, tables, and form controls.
- **Space Grotesk** (`--font-display`): display headings (`h1`–`h3`, `.hero-title`) and `.brand-name` wordmark.
- **JetBrains Mono** (`--font-mono`): figures, addresses, hashes, timestamps, and code.

| File | Typeface | Upstream | Release / Commit | Upstream path | SHA-256 |
|---|---|---|---|---|---|
| `InterVariable.woff2` | Inter (variable weight 100–900) | `https://github.com/rsms/inter` | `v4.1` (`Inter-4.1.zip` SHA-256 `9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e`) | `web/InterVariable.woff2` | `693b77d4f32ee9b8bfc995589b5fad5e99adf2832738661f5402f9978429a8e3` |
| `SpaceGrotesk-wght.woff2` | Space Grotesk (variable weight 300–700) | `https://github.com/floriankarsten/space-grotesk` (copied from `00Para/noid-swap` `ui/app/fonts/`) | `03507d024a01282884232081fc6011c09ff4e849` | `fonts/woff2/SpaceGrotesk[wght].woff2` | `8e085aa438094f11487a836652edd5c054fa6a96f63fc7c282105ee3a4b08c07` |
| `JetBrainsMono-wght.woff2` | JetBrains Mono (variable weight 100–800) | `https://github.com/JetBrains/JetBrainsMono` (copied from `00Para/noid-swap` `ui/app/fonts/`) | `19371302b95d218af43299bce79ddbddd0bc364d` | `fonts/webfonts/JetBrainsMono[wght].woff2` | `31ec365b93e4bad6f202ce23352a56d01ca4462b2afc782ed2cf6fa42ca9ac0e` |

Licence texts (SIL OFL 1.1):
- `Inter-OFL.txt` (SHA-256 `262481e844521b326f5ecd053e59b98c8b2da78c8ee1bdbb6e8174305e54935a`, Copyright (c) 2016 The Inter Project Authors)
- `SpaceGrotesk-OFL.txt` (SHA-256 `c6dec685825f73b18c20926fddc65e8315642e12986f15db0699170940a09efc`, Copyright 2020 The Space Grotesk Project Authors)
- `JetBrainsMono-OFL.txt` (SHA-256 `a76abf002c49097d146e86740a3105a5d00450b1592e820a1109a8c5680cd697`, Copyright 2020 The JetBrains Mono Project Authors)
