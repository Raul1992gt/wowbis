/** @type {import('next').NextConfig} */
// Evita que `next dev` y `next build`/`next start` se pisen el mismo .next
const nextConfig = {
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
};
module.exports = nextConfig;
