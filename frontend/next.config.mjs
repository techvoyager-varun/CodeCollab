
const nextConfig = {
  // The floating development badge otherwise covers the voice controls.
  devIndicators: false,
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
        source: '/socket.io/:path*',
        destination: `${backendUrl}/socket.io/:path*`
      }
    ];
  }
};

export default nextConfig;
