import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// base './' để chạy được ở bất kỳ đường dẫn nào (tên miền riêng, thư mục con của GitHub Pages…)
// `npm run build:single` gói toàn bộ thành một tệp HTML duy nhất trong dist-single/
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: mode === 'single' ? { outDir: 'dist-single' } : { chunkSizeWarningLimit: 1000 }
}));
