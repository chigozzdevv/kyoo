import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
 root: 'src/ui',
 base:'./',
 plugins:[react()],
 build: { outDir: '../../static/workspace', emptyOutDir: true, assetsInlineLimit:0 },
})
