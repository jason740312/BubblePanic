import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: '127.0.0.1',
    strictPort: true,
    // File edits can arrive through Codex's workspace bridge without a native
    // watch notification. Polling keeps the Mac preview in sync with source.
    watch: { usePolling: true, interval: 350, ignored: ['**/.tools/**', '**/.local/**', '**/android/**', '**/artifacts/**'] },
  },
});
