# Starter pack · 3D model credits

NodeUO converts the listed GLBs to indexed geometry and sampled joint palettes, normalizes the dimensions, resizes embedded images, selects animation clips and applies in-game lighting. These models are independent of any game data installed locally. The source authors do not endorse this project.

## Skeletons by Kay Lousberg

Kay Lousberg, [KayKit Character Pack · Skeletons 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0/tree/15b62b9bad122f72926c10fb14d622c73819fa54/addons/kaykit_character_pack_skeletons), 2024. [Source notice](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0/blob/15b62b9bad122f72926c10fb14d622c73819fa54/addons/kaykit_character_pack_skeletons/LICENSE.txt) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

The Minion (body 50), Warrior (57), Rogue (78) and Mage (148) use the same release. The converter preserves the Warrior's helmet, the Rogue's hood and cape and the Mage's hat as rigid children of the original animated joints. The shadow guardian uses a cooler colour tint.

## Blood Fox

Adapted from [Fox in the Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/4995a638c96dbc94376d3d6164e70fee3ac7f7a2/Models/Fox). In addition to the changes above, the runtime applies a red coat tint and maps the survey animation to idle.

- Model by PixelMannen, 2014 · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- Rigging and animation © 2014 tomkranis · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Conversion to glTF © 2017 @AsoboStudio and @scurest · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Keep this attribution with redistributed copies. [Upstream notice](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/4995a638c96dbc94376d3d6164e70fee3ac7f7a2/Models/Fox/README.md#legal).

## Dinosaurs and wildlife by Quaternius

The [Animated Dinosaur Bundle](https://poly.pizza/bundle/SmoLdBLO2K) and [Animated Animal Pack](https://poly.pizza/bundle/Animated-Animal-Pack-ILAPXeUYiS) are distributed under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The dedication permits adaptation and redistribution, including commercial use. Source links are provided for traceability.

| Body | Game definition | Source model | Adaptation |
| ---: | --- | --- | --- |
| 1400 | t-rex | [T-Rex](https://poly.pizza/m/UYtneO5FpF) | Six clips, scaled to the castle encounter |
| 1415 | triceratops | [Triceratops](https://poly.pizza/m/IGvrUqGrRM) | Six clips, horn attack and fall mapped to actions |
| 730 | raptor | [Velociraptor](https://poly.pizza/m/cnlGH2UcDd) | Six clips, scaled to a medium reptile |
| 216 | cow | [Cow](https://poly.pizza/m/26zM1outCr) | Eleven clips, gallop and headbutt mapped to actions |
| 232 | bull | [Bull](https://poly.pizza/m/a8PIIYwF7r) | Eleven clips, gallop and headbutt mapped to actions |
| 237 | hind | [Deer](https://poly.pizza/m/T6Cs7tmMHJ) | Eleven clips, separate left and right reactions |
| 200 | horse | [Horse](https://poly.pizza/m/qvTrSG9pZF) | Eleven clips, gallop and hoof contact |
| 25 | grey-wolf | [Wolf](https://poly.pizza/m/P1gU3Qkr9r) | Ten clips, bite and paw contact |

The horse and wolf palettes omit four unweighted IK pole targets. Their animation hierarchy and weighted joints are preserved. The converter pins each upstream binary by SHA-256 and explicitly selects source clip indices. Rebuild at the repository root with `node tools/bake-diorama-rigs.mjs`, or supply a directory containing the named GLB files as the first argument for offline conversion. Keep the Fox attribution above when distributing the combined pack.

## Additional creatures by Quaternius

The following GLBs come from the Animated Animal Pack above, individual releases, the [Farm Animal Pack](https://poly.pizza/bundle/Farm-Animal-Pack-1kUvRTPLzT), [Ultimate Monsters Bundle](https://poly.pizza/bundle/Ultimate-Monsters-Bundle-5oyGWAmOB6) and [Animated Fish Bundle](https://poly.pizza/bundle/Animated-Fish-Bundle-ZkGbjS8m8g). All listed sources are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The eye scale and colours of the serpent, imp and slime were adjusted to fit the game. The white steed omits the same unweighted pole targets as the brown horse.

| Body | Source | NodeUO motion or geometry |
| ---: | --- | --- |
| 217 | [Shiba Inu](https://poly.pizza/m/y4wdQpg767) | Bite and paired reactions |
| 234 | [Stag](https://poly.pizza/m/tQdzbZ1Cmw) | Attached antlers, headbutt and kick |
| 117 | [White Horse](https://poly.pizza/m/bEdE4rmZy9) | Gallop, headbutt and kick |
| 28 | [Spider](https://poly.pizza/m/yRYJiAJyiM) | Fast gait variation |
| 52 | [Snake](https://poly.pizza/m/x9x0viZs8V) | Fast gait and collapse |
| 51 | [Green Blob](https://poly.pizza/m/y4kJh8EeYS) | Shared skin, bite and fast bounce |
| 74 | [Demon](https://poly.pizza/m/Mo2ky6vkf8) | Shared skin, headbutt, punch and fast flight |
| 220 | [Llama](https://poly.pizza/m/JxVJ9rfWGy) | Four-foot walk, trot, strike and fall |
| 203 | [Pig](https://poly.pizza/m/TNvG3QUFlp) | Four-foot walk, trot, strike and fall |
| 207 | [Sheep](https://poly.pizza/m/C39AUXUUes) | Four-foot walk, trot, strike and fall |
| 151 | [Dolphin](https://poly.pizza/m/3LzFgI3GLO) | Slow and fast swim, breach and fall |

## Orcs and arthropods by Gobkit

Source [Gobkit free assets](https://gobkit.com/freebies) · [model and license manifest](https://gobkit.com/api/free) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The links below point to the original binary files. The orcs retain the gear in the source meshes. The scarabs, beetles, scorpion and ant lion use a reduced texture atlas, smaller compound eyes and a warmer palette. The scorpion has an additional fast stride.

| Body | Source |
| ---: | --- |
| 181 | [OrcLegionArcher](https://gobkit.com/freebies/human006/OrcLegionArcher.glb) |
| 17 | [OrcLegionary](https://gobkit.com/freebies/human006/OrcLegionary.glb) |
| 7 | [OrcIronGuard](https://gobkit.com/freebies/human006/OrcIronGuard.glb) |
| 138 | [OrcWarbandChampion](https://gobkit.com/freebies/human006/OrcWarbandChampion.glb) |
| 140 | [OrcWarShaman](https://gobkit.com/freebies/human006/OrcWarShaman.glb) |
| 189 | [OrcChainBrute](https://gobkit.com/freebies/human010/OrcChainBrute.glb) |
| 169 | [CardinalBeetle](https://gobkit.com/freebies/insect002/CardinalBeetle.glb) |
| 242 | [TitanBeetle](https://gobkit.com/freebies/insect002/TitanBeetle.glb) |
| 244 | [RainbowScarab](https://gobkit.com/freebies/insect002/RainbowScarab.glb) |
| 714 | [CaucasusBeetle](https://gobkit.com/freebies/insect002/CaucasusBeetle.glb) |
| 791 | [HerculesBeetle](https://gobkit.com/freebies/insect001/HerculesBeetle.glb) |
| 787 | [AntlionLarva](https://gobkit.com/freebies/insect001/AntlionLarva.glb) |
| 48 | [Scorpion](https://gobkit.com/freebies/animal007/Scorpion.glb) |

The [source list](../../../../tools/bake-diorama-stock.mjs) pins the input filenames, SHA-256 hashes and clip choices for this extension. [Offline adaptations](../../../../tools/bake-diorama-motion.mjs) add 22 clips including variations of existing motion. The renderer loads one baked, local file per requested rig. Raw GLBs and source websites are not required at runtime.

## Native anatomy

The separate anatomy directory contains NodeUO meshes and motion generated from the project's original procedural geometry. These assets and the local viewer use the project's GNU AGPL v3 license. No extracted game art is included. Only the imported models listed above use their respective source licenses.
