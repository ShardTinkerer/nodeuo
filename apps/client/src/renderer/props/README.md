# Diorama props

`kaykit.json` contains geometry adapted from [KayKit Dungeon Remastered 1.0 by Kay Lousberg](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/tree/b0ca9bd96a8072ab36a3a5464f00ed1e06a16d07/addons/kaykit_dungeon_remastered/Assets).
The [asset licence](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/blob/b0ca9bd96a8072ab36a3a5464f00ed1e06a16d07/addons/kaykit_dungeon_remastered/Assets/LICENSE.txt) is [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

Cookware and food come from [KayKit Restaurant Bits 1.0](https://github.com/KayKit-Game-Assets/KayKit-Restaurant-Bits-1.0/tree/153c8a7535b48237854cb54ff6890679f8c574d1/addons/kaykit_restaurant_bits/Assets) by the same author under [CC0 1.0](https://github.com/KayKit-Game-Assets/KayKit-Restaurant-Bits-1.0/blob/153c8a7535b48237854cb54ff6890679f8c574d1/addons/kaykit_restaurant_bits/Assets/LICENSE.txt). Their colour ramp is `restaurantbits_texture.png`.

The client uses quantized OBJ geometry, flat colours sampled from `dungeon_texture.png`, procedural materials, local hues and a moving lid. Model names in the JSON file match the source OBJ basenames. Regenerate from the repository root with `node tools/bake-diorama-props.mjs`. This is an optional development step. No separate installation, download at play time or Originals pack is required.
