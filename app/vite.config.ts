import { defineConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

export default defineConfig({
  plugins: [nodePolyfills({ include: ["buffer"], globals: { Buffer: true } })],
  server: { fs: { allow: [".."] } }, // IDL and types live in ../target
});
