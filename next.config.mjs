/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Keep the database drivers out of the bundle; they are loaded at runtime.
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  // The frontend is plain HTML/CSS/JS in /public. Serve index.html at the site root.
  async rewrites() {
    return [{ source: "/", destination: "/index.html" }];
  },
};
export default nextConfig;
