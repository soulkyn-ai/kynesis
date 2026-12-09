// Kynesis as a library: ES modules, one file per entry (everything in kynesis.js; the player, the voice, the room, the
// stage and the control layer each on their own; body and runtime are the engine's advanced entries), shared code in
// chunks. No runtime dependency.
import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    minify: true,
    lib: {
      entry: { kynesis: 'src/kynesis.ts', index: 'src/index.ts', voice: 'src/voice.ts', room: 'src/room.ts', stage: 'src/stage.ts',
        control: 'src/control.ts', body: 'src/body.ts', runtime: 'src/runtime.ts' },
      formats: ['es'],
    },
    rollupOptions: {
      // dist is downloaded as it is by a static page: the whitespace of an ES library comes out too
      output: { chunkFileNames: 'chunks/[name]-[hash].js', minify: true },
    },
  },
})
