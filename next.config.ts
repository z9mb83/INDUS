import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Lets a local production build run next to `next dev` without overwriting its .next folder.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Native/ONNX packages stay outside the bundle and are loaded at runtime.
  serverExternalPackages: ['@huggingface/transformers', 'onnxruntime-node'],
  // Ship the prebuilt RAG index with the API functions.
  // onnxruntime-node is loaded by transformers.js through createRequire, which tracing can't follow,
  // so list it explicitly (JS + the linux x64 binary Vercel runs; ~44 MB).
  outputFileTracingIncludes: {
    '/api/**': [
      './lib/rag/index.json',
      './node_modules/onnxruntime-node/package.json',
      './node_modules/onnxruntime-node/dist/**',
      './node_modules/onnxruntime-node/bin/napi-v*/linux/x64/**',
    ],
  },
  // Keep the serverless bundle small: Vercel runs linux x64 only.
  outputFileTracingExcludes: {
    '/api/**': [
      './node_modules/onnxruntime-node/bin/napi-v*/darwin/**',
      './node_modules/onnxruntime-node/bin/napi-v*/win32/**',
      './node_modules/onnxruntime-node/bin/napi-v*/linux/arm64/**',
      // Not sharp/@img: transformers.js imports sharp at load time, even for text-only models.
    ],
  },
};

export default nextConfig;
