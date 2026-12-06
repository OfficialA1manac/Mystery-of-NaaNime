# Locations — real places behind Kanon's regions

Every region of Kanon is built on a real place, picked from the kinds of streets and landmarks anime has made famous (the spots fans visit on "anime pilgrimages"). The 3D zones copy each place's layout, landmarks, light and mood — not any specific anime's drawings — so everything stays original while feeling real.

| Region | Real place it's built on | What we take from it | Status |
|---|---|---|---|
| **Minamisato** (harbour town) | **Onomichi, Hiroshima** — hillside port town on the Seto Inland Sea, a classic anime setting | Narrow shopping lanes, wooden shophouses with noren curtains, overhead power lines, vending machines glowing at night, temple stairs and torii climbing the hill, pagoda on the hilltop, sea fog from the strait | **Built** (`harbour` zone) |
| **The Gatehouse** | **Inubosaki Lighthouse, Chiba** — white lighthouse on a sea cliff at Japan's eastern tip | Lamp room with a ring of glass, the sweeping beam over open ocean, town lights far below | **Built** (`gatehouse`, `cliff`) |
| **Kurogane Clocks** | Old *machiya*-style watch repair shops in Onomichi's arcade | Wooden workbench, walls of clocks, moonlit window | **Built** (`clockshop`) |
| **Neo-Kessen** (cyberpunk) | **Shinjuku Kabukicho + Omoide Yokocho, Tokyo**, with the density of **Kowloon / Mong Kok, Hong Kong** | Neon signs stacked up building faces, tiny alleys of food stalls, wet asphalt reflections, elevated tracks | Planned (Arc II) |
| **Tsukiyo Valley** (samurai) | **Arashiyama + Kiyomizu-dera, Kyoto** | Bamboo grove paths, wooden stage over a valley, stone lanterns under moonlight | Planned (Arc II) |
| **Kagaribi Arena** (tournament) | **Dotonbori, Osaka** around an open-air arena | Canal of giant 3D signs, crowded bridges, fight-night energy | Planned (Arc IV) |
| **The Cathedral of the Unsung** (gothic) | **Prague Old Town** — Týn Church and the astronomical clock | Twin black spires, cobbled square, a clock tower that strikes for the forgotten | Planned (Arc III) |
| **Hoshizora Stage** (magical girl) | **Odaiba + Akihabara, Tokyo** | Ferris wheel and bay lights, idol stage, frozen fireworks | Planned (Arc I) |
| **The Iron Front** (mecha) | **Gunkanjima (Hashima Island), Nagasaki** | Ruined concrete island-fortress, sea walls, rusted machinery | Planned (Arc IV) |
| **Kuzunoha Forest** (yokai) | **Fushimi Inari Taisha, Kyoto** | Tunnels of red torii up the mountain, fox statues, lanterns | Planned (Arc V) |
| **The Drowned Library** | **Venice** canals + the **Strahov Library, Prague** | Baroque library halls half under water, boats between the shelves | Planned (Arc III) |
| **The Sleepwalk Ward** (horror) | Abandoned Shōwa-era hospitals and Tokyo's **Kudan** stairwells | Long tiled corridors, flickering fluorescent tubes, rooftop water tanks | Planned (Arc V) |
| **Redline Spire** | **Tokyo Tower** seen from **Shiba Park**, rebuilt in white and red ink | Lattice tower, red-and-white structure, city lights below | Planned (Arc VI) |

## How a region gets built
1. Gather reference photos of the real place (street view, travel photos) — layout, landmarks, colours at night.
2. Block it out in `src/game3d/zones.ts`: street widths, building heights, where landmarks stand.
3. Add the signature details players will recognise (the torii, the signs, the tower) and the light.
4. Name the interactables the story will point at (doors, clues, people).
