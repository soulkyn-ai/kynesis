# The room folder

A room is one picture that can be relit in the browser: the picture, its depth, its surface normals, and optionally
the same picture with its own lamps out. `createRoom(canvas).load(folder)` takes the folder's URL.

```
rooms/study/
  scene.json
  color.jpg          the picture
  depth_w.png        its depth
  normals_page.png   its surface normals
  unlit.jpg          the same picture, lamps and windows dark (optional)
```

`scene.json`:

```json
{ "size": [876, 1168], "files": { "color": "color.jpg", "depth": "depth_w.png", "normals": "normals_page.png", "unlit": "unlit.jpg" } }
```

- **size**: the pictures' size in pixels. All four have the same size and show the same view.
- **depth**: 16 bits in the red and green channels: `w = (R * 256 + G) / 65535`, `metres = 10 * ((1 - w)^-0.5 - 1)`.
  Lossless (PNG), never resized with smoothing: two packed bytes cannot be blended.
- **normals**: camera space, `nx = 1 - 2R` (red faces left), `ny = 2G - 1`, `nz = 2B - 1`.
- **unlit**: with it, the picture is split into "the room" and "what its own lamps add", and each has its own dimmer
  (`amb`, `own`). Without it the lamps cannot be dimmed apart.
- Other fields in `scene.json` are ignored.

A 60 degree horizontal lens is assumed. A moving light (`px`, `py`, `dist`, `str`, `col`) is shaded with the normals
and shadowed by marching the depth map; `par` shifts the picture a little with the pointer, by depth.

The method and the shadow march are adapted from playbanana3 (MIT). The "lights out" picture is an idea from
open-scenes (MIT).
