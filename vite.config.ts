/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { swSource } from './src/sw-template';

/**
 * Mode hors ligne : à la construction, écrit sw.js avec la liste exacte des fichiers de l'app
 * (pages, scripts, styles, polices) et une version qui change à chaque publication.
 */
function offline(): Plugin {
  return {
    name: 'home-trainer-offline',
    apply: 'build',
    generateBundle(_opts, bundle) {
      // les anciens formats de police (.woff) ne servent pas sur iPhone : seuls les .woff2 sont mis en cache
      const files = Object.keys(bundle).filter((f) => f !== 'sw.js' && !f.endsWith('.woff')).sort();
      let h = 0;
      for (const c of files.join('|')) h = (Math.imul(31, h) + c.charCodeAt(0)) | 0;
      const version = (h >>> 0).toString(36);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: swSource(version, ['./', ...files.filter((f) => f !== 'index.html'), 'index.html']) });
    },
  };
}

export default defineConfig({
  base: '/Home-trainer/',
  plugins: [preact(), offline()],
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
