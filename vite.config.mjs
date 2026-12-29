import {defineConfig} from 'vite';
export default defineConfig({build:{lib:{entry:'src/offline.mjs',formats:['es'],fileName:'geo-inspector-offline'}}});
