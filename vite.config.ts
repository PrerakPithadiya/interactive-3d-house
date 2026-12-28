import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 50,
            },
            {
              name: 'lucide-icons',
              test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
              priority: 45,
            },
            {
              name: 'three-vendor',
              test: /[\\/]node_modules[\\/]three[\\/]/,
              priority: 40,
              maxSize: 450_000,
            },
            {
              name: 'r3f-core',
              test: /[\\/]node_modules[\\/](@react-three[\\/]fiber|react-reconciler|its-fine|zustand|suspend-react)[\\/]/,
              priority: 30,
            },
            {
              name: 'r3f-drei',
              test: /[\\/]node_modules[\\/](@react-three[\\/]drei|three-stdlib|troika-|maath|camera-controls|meshline|hls\.js)[\\/]/,
              priority: 20,
              maxSize: 450_000,
            },
          ],
        },
      },
    },
  },
})
