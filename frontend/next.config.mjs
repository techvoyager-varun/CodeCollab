
const nextConfig = {
  // The floating development badge otherwise covers the voice controls.
  devIndicators: false,
  // Engine.IO needs the final slash on both the polling and upgrade requests.
  skipTrailingSlashRedirect: true,
  output: 'standalone',
  turbopack: {
    root: process.cwd()
  },
  async rewrites() {
    const backendUrl = process.env.API_PROXY_URL || 'http://localhost:5000';
    return [
      {
        source: '/api/:path*',
        destination: `${backendUrl}/api/:path*`
      },
      {
        source: '/socket.io/',
        destination: `${backendUrl}/socket.io/`
      }
    ];
  }
};

export default nextConfig;
