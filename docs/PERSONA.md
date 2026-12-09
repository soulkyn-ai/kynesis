# The persona file

A persona is one small JSON file. It says which character plays, in which room, which lines it has recordings for,
and how it reacts when touched. `createStage().load()` takes the object or its URL. Every path in it is relative to
the stage's `base`.

```json
{
  "id": "vera",
  "name": "Vera",
  "package": "packages/vera/",
  "scene": "study",
  "fit": "knee",
  "flicker": false,
  "theme": { "accent": "#3d9be0", "light": "#8fd0ff" },
  "clips": {
    "hello": { "label": "hello", "text": "Hi. State your case.",
               "beats": [ { "at": 0, "mood": "smile", "hold": 5 }, { "at": 2.4, "do": "tilt" } ] },
    "roll":  { "label": "the dice roll", "main": true, "text": "Rolling. Natural twenty! Again!",
               "beats": [ { "at": "word:twenty", "do": "jump" }, { "at": "word:Again", "mood": "smile", "hold": 4 } ] }
  },
  "zones": {
    "head": { "hint": "a pat", "mood": "shy", "hold": 2.6, "do": "tilt", "lines": ["Noted.", "Thirty more seconds."] },
    "body": { "mood": "smile", "do": "nod", "lines": ["Yes?"] }
  },
  "jump": ["Hop. Happy now?"]
}
```

| Field | Meaning |
|---|---|
| `id`, `name` | the persona's key and its display name |
| `package` | the character: a folder with `model.json` and its textures, or one `.livliv` file (LivLiv package format 4.x, see `upstream/FORMAT.md`) |
| `scene` | the room's name: the folder `rooms/<scene>/`. Or `room`: the folder itself. Without either the stage has no room |
| `audio` | the audio table's URL. Default `audio/<id>/audio.json` |
| `fit` | the first shot: `frame` (head and chest), `knee`, `whole` |
| `flicker` | the room's own lamps flicker (for candles) |
| `idle` | how the character holds itself between lines: `calm` (default), `lively`, `shy` or `stern` |
| `theme` | colours for the page, as the page likes. The stage reads only `light`: the colour of the light that follows the pointer in the room |
| `clips` | named lines. `text` is what is said, `beats` what the body does meanwhile, `label` and `main` are for a page's buttons |
| `zones` | reactions to a touch: `head`, `body`, `legs`, `skirt`, `wings`. Each may set a `mood` (kept `hold` seconds), an action (`do`, `power`) and `lines`, of which one is said, never the same twice running. `hint` is for a page's help text |
| `jump` | lines for a jump |

Unknown fields are kept and ignored, so a page can add its own (a link, a blurb).

## Beats

A beat happens while a line is spoken.

| Field | Meaning |
|---|---|
| `at` | when: seconds from the first sound, or `"word:<word>"` / `"word:<word>+<seconds>"`: the moment that word is said, estimated from its place in the text and the clip's length |
| `pos` | when, as a share of the clip, 0 to 1. Wins over `at`. This is what tags in a model's reply become |
| `mood` | an expression of the package; `null` for neutral. One the package lacks shows as neutral |
| `hold` | seconds the mood stays (0 or missing: until the next one) |
| `do` | `nod`, `shake`, `tilt`, `shy`, `hop`, or `jump` (a hop with real height) |
| `power` | the action's strength, 0 to 1 |
| `look` | `[x, y]`, each -1 to 1, y up; `null` to look ahead again |

## The audio table

`audio.json` maps each line's exact words to its recording:

```json
{ "Hi. State your case.": { "file": "audio/vera/clip_hello.ogg", "seconds": 2.31 } }
```

`stage.say("hello")` (a clip id) or `stage.say("Yes?")` (any line) looks the words up here. With a recording the line
is spoken with lip sync and its beats; without one, only `onLine` fires, so a page can still show the words.
Audio made at run time does not need the table: `stage.speak(url, { text, beats })`.

## Zones

The zones are computed from the package's `anchors` (head ellipse, chest, hips, hem, ground): an ellipse for the
head, a column from the neck to the hips for the body and from the hips to the ground for the legs, the skirt between
the waist and the hem (needs `anchors.body.hem_y` and `hem_x`), and a wide band beside the body for wings. They are
rough shapes, not outlines. Only the zones a persona defines answer; a touch on the legs of a persona without a
`legs` zone counts as `body`.
