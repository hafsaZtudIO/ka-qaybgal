import { defineConfig } from 'vite'
export default defineConfig({
  ssr:{target:'webworker',noExternal:true},
  resolve:{conditions:['worker','browser']},
  build:{ssr:'worker/index.mjs',outDir:'dist/server',emptyOutDir:true,target:'es2022',minify:true,rollupOptions:{output:{entryFileNames:'index.js'}}}
})
