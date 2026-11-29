/// <reference types="vite/client" />

import type { XXLApi } from '../preload/index';

declare global {
  interface Window {
    xxl: XXLApi;
  }
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<{}, {}, any>;
  export default component;
}
