/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  // Allow Mini App assets when opened via HTTPS tunnel hosts (ngrok / cloudflared / localtunnel)
  allowedDevOrigins: [
    "*.trycloudflare.com",
    "*.ngrok-free.app",
    "*.ngrok.io",
    "*.loca.lt",
  ],
  // Dev: make /_next/* less fragile behind reverse tunnels
  assetPrefix: undefined,
  async headers() {
    return [
      {
        source: "/_next/static/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
