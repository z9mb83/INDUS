import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Lets a local production build run next to `next dev` without overwriting its .next folder.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Native/ONNX packages stay outside the bundle and are loaded at runtime.
  serverExternalPackages: ['@huggingface/transformers', 'onnxruntime-node'],
  // Ship the prebuilt RAG index with the API functions.
  outputFileTracingIncludes: {
    '/api/**': ['./lib/rag/index.json'],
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
