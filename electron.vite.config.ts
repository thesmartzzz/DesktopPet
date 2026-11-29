import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';
import { resolve } from 'node:path';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      outDir: resolve(projectRoot, 'out/main'),
      lib: {
        entry: resolve(projectRoot, 'src/main/index.ts'),
        formats: ['es']
      },
      rollupOptions: {
        output: {
          entryFileNames: '[name].js'
        }
      }
    },
    resolve: {
      alias: {
        '@shared': resolve(projectRoot, 'src/shared')
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      outDir: resolve(projectRoot, 'out/preload'),
      lib: {
        entry: resolve(projectRoot, 'src/preload/index.ts'),
        formats: ['cjs']
      },
      rollupOptions: {
        output: {
          entryFileNames: '[name].cjs'
        }
      }
    },
    resolve: {
      alias: {
        '@shared': resolve(projectRoot, 'src/shared')
      }
    }
  },
  renderer: {
    root: resolve(projectRoot, 'src/renderer'),
    publicDir: resolve(projectRoot, 'src/assets'),
    plugins: [vue()],
    build: {
      outDir: resolve(projectRoot, 'out/renderer'),
      emptyOutDir: true,
      rollupOptions: {
        input: resolve(projectRoot, 'src/renderer/index.html')
      }
    },
    resolve: {
      alias: {
        '@shared': resolve(projectRoot, 'src/shared'),
        '@renderer': resolve(projectRoot, 'src/renderer')
      }
    },
    server: {
      port: 5173,
      strictPort: true
    }
  }
});
