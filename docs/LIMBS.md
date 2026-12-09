# Limbs and poses: arms and wings that move

Two Kynesis additions to the character package:

- **limbs** (`rig["x-limbs"]`): arms and wings as layers of their own, which the player moves a little on top of the
  body's motion (breathing, a float in a hop, a wing beat);
- **poses** (`rig["x-poses"]`): gestures (wave, raise, shrug) drawn as pictures, which the player swaps in.

Why two: an arm is a flat picture. Turned a few degrees it still looks right; turned up to a wave it shows its hand
from the wrong side and its shoulder comes apart. So a gesture is drawn, not turned.

Both are `x-` fields, as the package format asks of additions (`upstream/FORMAT.md` §9): a reader that does not know
it ignores it and draws the limb layers as plain body layers, so the picture at rest is the same everywhere.

## In the package

Each limb is one layer of group `body`, complete (the part hidden under the body painted in), listed in
`rig["x-limbs"]` with the points it turns about, in canvas pixels, as the picture has them at rest:

```json
"rig": {
  "x-limbs": [
    { "id": "arm_L",  "kind": "arm",  "layer": "arm_L",  "shoulder": [738, 619], "elbow": [676, 923], "wrist": [603, 1219] },
    { "id": "arm_R",  "kind": "arm",  "layer": "arm_R",  "shoulder": [1010, 618], "elbow": [1075, 923], "wrist": [1148, 1219] },
    { "id": "wing_L", "kind": "wing", "layer": "wing_L", "root": [783, 787], "tip": [376, 1716] }
  ]
}
```

| field | |
|---|---|
| `id` | unique among the limbs, an id as layers have them |
| `kind` | `arm` or `wing` |
| `layer` | the id of the layer it moves. Group `body`; one limb per layer |
| `shoulder`, `elbow`, `wrist` | an arm's joints, `[x, y]` each |
| `root`, `tip` | where a wing is attached, and its far end |

Which side a limb is on (the image's left or right) comes from where its pivot lies against the head's centre.
The layer's place in `layers` is its place in the drawing: arms under the body layer come out from behind the
shoulder (the body's own shoulder hides the arm's end), arms after it lie over it. A body may be several layers
(legs and skirt, then the arms, then the torso over them): every `body` layer moves alike.

At most 8 limbs are played. A limb that is not valid (an unknown kind, a missing joint, joints less than 8 px apart,
a layer that is missing, not in `body`, or already taken) is left out with a console warning, and its layer stays a
plain body layer. The model still loads.

## What the player does with them

- **Rest is the picture.** With no action playing the limbs hang as drawn, and follow the body: its lean, sway,
  breath, crouch and hop.
- **Arms** turn about the shoulder, the forearm about the elbow. Both joints are soft: a band of the mesh shares the
  turn, so a sleeve bends. The part of the layer above the shoulder stays under the body.
- **Wings** turn about the root and curl toward the tip, the tip trailing.
- **Idle.** Arms breathe by a degree or two; wings settle slowly and twitch now and then. A wing lags behind its
  root when the body moves. Arms and wings float out a little in a hop.
- **Actions**:

| action | needs | what happens |
|---|---|---|
| `wave` | a pose, or arms | with a pose: the drawn wave, its drawings alternating. Without: fallback (below) |
| `raise` | a pose, or arms | with a pose: the drawn pose, held. Without: fallback |
| `shrug` | a pose, or arms | with a pose: the drawn pose, held. Without: fallback |
| `flap` | wings | the wings beat three times |

**Fallback.** A character with arm limbs and no pose for an action still answers it: the arms turn toward the
gesture by at most 35°. It is a hint of the gesture, kept so that the action is never silent, and it is the reason
to draw the pose.

```js
player.limbActions          // ['wave', 'raise', 'shrug', 'flap'] for a character with arms (or poses) and wings; [] without
player.act('wave')          // a limb action the character cannot play does nothing
stage.actions               // the stage's own actions plus this character's limb actions: tags and tool calls get them
stage.act('flap')           // or [flap] in a reply
```

## Poses

```json
"rig": {
  "x-poses": [
    { "id": "wave",  "frames": ["pose_wave_a", "pose_wave_b"], "hz": 3, "hold": 1.25,
      "hides": ["body", "arm_L", "arm_R"], "arms": ["arm_R"] },
    { "id": "raise", "frames": [["pose_raise", "pose_raise_over"]], "hold": 1.2, "hides": ["body", "arm_L", "arm_R"] },
    { "id": "shrug", "frames": ["pose_shrug"], "hold": 0.8, "hides": ["body", "arm_L", "arm_R"] }
  ]
}
```

| field | |
|---|---|
| `id` | the action the pose plays for: `wave`, `raise` or `shrug`. One pose per action |
| `frames` | 1 to 8 drawings, shown in turn. Each is a layer id, or up to 4 layer ids drawn together |
| `hz` | with several drawings, full cycles a second (default 1.6, at most 12). Each drawing dissolves into the next: the next comes in over it, then it goes out, so one whole drawing is always shown |
| `hold` | seconds the pose is held (default 1.6; 0.1 to 10). The pose takes 0.26 s to come in and as long to go out |
| `hides` | the layers not drawn while the pose shows: the body it replaces, and the arms |
| `arms` | the arm limbs that start to lift as the pose comes in (default: every arm in `hides`). For a wave, the arm that waves |

A pose layer is a layer of group `body` on which the body is drawn again, whole, with its arms in the gesture. Being
a body layer it leans, breathes, hops and takes the soft parts (chest, hem) exactly as the body does. Put it after
the body's layers and before the head's, so the head and hair stay over it. Where the drawing shows an arm in FRONT
of the head or the hair, put that part in a second layer after the head's layers and list both in the frame.

Give every pose layer the rule `"show": { "x-pose": 1 }`. No model has an expression of that name, so a reader that
does not know poses never draws them; this player ignores the rule on a pose layer and sets its opacity itself.

How a pose plays:

1. **In**, 0.12 s. The drawing fades in over the body, which stays drawn until the drawing is whole. The hidden arms
   fade out, and those listed in `arms` start to lift (18° at most).
2. **Hold.** Only the drawing shows; the hidden layers have opacity 0. With several drawings they alternate at `hz`.
3. **Out**, 0.12 s: the same, backwards, on the first drawing.

Wings are not hidden by a pose and keep moving. Playing the same pose again while it shows restarts its hold.
At most 8 poses are read. A pose that is not valid (an unknown action, a layer that is missing or not in `body`, a
drawing listed in its own `hides`, `hz` or `hold` out of range) is left out with a console warning, and its action
falls back to turning the arms.

Draw every pose from the same picture as the body: same size, same place, same light. The first drawing is the one
the pose starts and ends on.

## Making the layers

- An arm layer holds the whole arm, from the top of the shoulder to the fingertips, hanging. The body layer under or
  over it has no arms and is complete where they were.
- Put the shoulder point a little inside the top of the arm, the elbow where the sleeve folds, the wrist at the cuff.
- A wing's root is where it meets the back; its tip is its farthest point from there.
