# 3D Studio

Sign in with an Admin account and choose **3D Studio** in the admin panel or open `/model-studio`. You can preview and test changes in the GM Land admin panel. Use the main shard's panel to publish models for everyone.

## Try a model override

1. Choose **Lamp post**. **Default** shows the generated geometry for lamp post `0x0B20`. **Override** shows the proposed replacement.
2. Select **Runic obelisk**, choose the **Iron** material and pick a tint. Drag to rotate the view and scroll to zoom. With the preview focused, you can also use the left and right arrow keys and `+` or `-`. **Fit view** resets the camera.
3. Compare **Daylight**, **Twilight** and **Midnight**. The preview uses the client's WebGL 2 renderer, local Classic materials and its own scene lighting. In the game, neighbouring objects, weather and the player's art pack also affect the result. The preview automatically fits large models in the frame. The dimensions below it show the model's size in the game world in X, height, Z order.
4. To experiment privately, stay in the preview. To apply the model to every instance of this ID in the selected family across all maps, choose **Publish override** and confirm. In the game, open `[3d` or `[fps` and choose **Refresh**.
5. Under **Published**, select the entry, choose **Restore default** and confirm. After **Refresh**, the client rebuilds the default geometry. Removing one entry leaves the others intact.

## ID families

Select a family, enter a decimal or hexadecimal ID and click **Open**. Each family has its own ID space.

| Family | Example | Scope |
| --- | --- | --- |
| Item / static | `0x0F6C` | A static map graphic, world item or building component |
| Mobile body | `0x000C` | A creature or character body |
| Multi / house | `0x0064` | The entire structure identified by the multi ID, taking precedence over its components |

Creature models use built-in movement and action animations. For a body, try **Walking**, **Attacking** and **Taking a hit**. Assign a creature model to a static object to use it as a statue. Ghosts, riders and characters drawn with reduced detail in crowds retain their default geometry. The preview lacks the context of neighbouring tiles and custom house designs.

**Scale** multiplies the model's size. **Yaw** rotates it around the vertical axis in degrees. **Lift** shifts the base vertically in renderer units. One vertical unit equals seven UO map Z units. Overrides affect appearance only. The game still determines movement, physics, house ownership and interactions. After changing doors or passageways, check that the visible openings match the paths players can take.

## Import a GLB model

- Choose **Import local GLB** and select a GLB 2.0 file up to 2 MiB. Export the default scene with static triangles, an embedded data buffer and flat material colours. Remove textures, animations, skeletons and compression. The importer combines node transforms and preserves each material's base colour.
- Use up to 2,400 triangles per model, 800 per body and 12,000 across all imported meshes. The catalogue supports up to 256 assignments and 1 MiB of JSON. In scenes with many repeated models, the client gives priority to the nearest overrides and keeps generated geometry for the rest.
- The longest dimension of an imported model starts at one unit. Y points up and the model faces +Z. The origin sits at the centre of its base. A white tint preserves the GLB colours.
- The admin's browser reads the GLB file locally. Publishing shares normalised vertex positions, indices, colours and model settings with players. Only use assets you have permission to distribute.

## Deployment and verification

The server checks the catalogue version before writing `apps/client/public/client-models.json`. It keeps up to five recent backups in `client-model-backups` under the save directory. The public file belongs in the repository and includes imported model data after publication. Review the diff before committing it. The separate `nodeuo-originals` pack and exported UO artwork remain untouched.

The panel updates the existing managed local build and its compressed copies. If you host the client separately, deploy the current catalogue with the build. The client fetches the catalogue from its own origin when you open 3D or choose **Refresh**. A missing or invalid catalogue falls back to default geometry. Overrides require no extra UO packets and work independently of the emulator.

Run `node tools/audit/model-studio.mjs` to start a temporary admin panel and open the WebGL preview in Edge. The test publishes a model to an isolated directory and verifies reload, GLB import and restoration of the default settings. It saves screenshots to `artifacts/diorama/model-studio*.png`.
