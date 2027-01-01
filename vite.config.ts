import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // iPhone XR 停在 iOS 15（Safari 15.3）：默认基线会把 @media (max-width: 520px)
    // 压成 @media (width<=520px) 这种 Level 4 写法，Safari 16.4 才认，手机整段样式就失效了
    target: ['es2020', 'safari15'],
    cssTarget: ['safari15'],
  },
});
