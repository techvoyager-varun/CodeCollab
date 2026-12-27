if (require.main === module) require('dotenv').config({ path: require('node:path').join(__dirname, '.env') });

const express = require('express');
const http = require('node:http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');

const { connectDB, initTables } = require('./config/database');
const { connectRedis } = require('./config/redis');
const { setupSocketHandlers } = require('./socket/handlers');
const { canExecute, localExecutionEnabled } = require('./services/executor');

const app = express();
const proxyHops = Number(process.env.TRUST_PROXY_HOPS);
if (Number.isSafeInteger(proxyHops) && proxyHops > 0) app.set('trust proxy', proxyHops);

const server = http.createServer(app);
const origins = (process.env.FRONTEND_URL || 'http://localhost:3000,http://127.0.0.1:3000')
  .split(',').map(url => url.trim().replace(/\/+$/, '')).filter(Boolean);
const corsOptions = { origin: origins, credentials: true };
const io = new Server(server, {
  cors: corsOptions,
  maxHttpBufferSize: 8 * 1024 * 1024,
  // A direct WebSocket upgrade does not use the browser's CORS checks.
  allowRequest(req, callback) {
    callback(null, !req.headers.origin || origins.includes(req.headers.origin));
  },
});

app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json({ limit: '8mb' }));
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), executionEnabled: canExecute(req) });
});

for (const resource of ['auth', 'projects', 'rooms', 'files', 'ai', 'execute', 'history', 'chat', 'reviews']) {
  app.use('/api/' + resource, require('./routes/' + resource));
}

setupSocketHandlers(io);
app.set('io', io);

app.use((req, res) => res.status(404).json({ error: 'Route not found.' }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
  console.error('[ERROR]', err.message);
  res.status(500).json({ error: 'Internal server error.' });
});

async function start() {
  if (!process.env.JWT_SECRET?.trim()) throw new Error('JWT_SECRET is required.');
  await connectDB();
  await initTables();
  await connectRedis();

  const port = Number(process.env.PORT || 5000);
  const host = localExecutionEnabled() ? '127.0.0.1' : undefined;
  if (host) console.warn('[SERVER] Local execution enabled. Code and shells run as the backend user.');
  server.listen(port, host, () => console.log('[SERVER] Running on port', server.address().port));
}

if (require.main === module) {
  start().catch(err => {
    console.error('[SERVER] Failed to start:', err.message);
    process.exit(1);
  });
}

module.exports = { app, server, io, start };
