import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

export default defineConfig({
  plugins: [react(), tailwindcss(), nodePolyfills({ include: ["buffer"], globals: { Buffer: true } })],
  server: { fs: { allow: [".."] } }, // the IDL and its types live in ../target
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Solana/Anchor libraries change rarely; keep them in their own long-cached chunk.
        manualChunks: (id) =>
          /node_modules\/(@solana|@coral-xyz|bn\.js|borsh|buffer|bs58|@noble)/.test(id) ? "solana" : id.includes("node_modules") ? "vendor" : undefined,
      },
    },
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
