const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });

function readConfig() {
  return {
    projectName: process.env.PROJECT_NAME || 'Campus Maintenance Requests',
    studentName: process.env.STUDENT_NAME || 'Monica Nankamba',
    studentNumber: process.env.STUDENT_NUMBER || '202503651',
    apiBaseUrl: process.env.API_BASE_URL || process.env.RENDER_EXTERNAL_URL || '',
    clientOrigins: (process.env.CLIENT_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean),
  };
}

function createApp({ database = require('./db'), config = {}, logger = console } = {}) {
  const express = require('express');
  const cors = require('cors');
  const createRecordsRouter = require('./routes/records');
  const renderGuide = require('./views/guide');
  const settings = { ...readConfig(), ...config };
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: settings.clientOrigins }));
  app.use(express.json({ limit: '16kb' }));

  app.get('/', (req, res) => {
    const baseUrl = settings.apiBaseUrl.replace(/\/+$/, '') || `${req.protocol}://${req.get('host')}`;
    res.status(200).type('html').send(renderGuide({ ...settings, apiBaseUrl: baseUrl }));
  });

  app.get('/health', async (req, res) => {
    try {
      // Check the actual records table, not just the Express process.
      await database.execute('SELECT id FROM records LIMIT 1');
      res.status(200).json({ status: 'ok', database: 'ok' });
    } catch (error) {
      logger.error('Database health check failed:', error);
      res.status(503).json({ message: 'Database is unavailable.' });
    }
  });

  app.use('/api/records', createRecordsRouter(database));
  app.use((req, res) => res.status(404).json({ message: 'Route not found.' }));

  // Express recognizes error middleware by its four parameters.
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.parse.failed' || error.type === 'entity.verify.failed') {
      return res.status(400).json({ message: 'Malformed JSON. Send a valid JSON object.' });
    }
    if (error.type === 'entity.too.large') {
      return res.status(400).json({ message: 'Request body is too large (maximum 16 KB).' });
    }
    if (['charset.unsupported', 'encoding.unsupported', 'request.aborted', 'request.size.invalid'].includes(error.type)) {
      return res.status(400).json({ message: 'Invalid request body. Send UTF-8 JSON with a supported content encoding.' });
    }
    if (error.status === 400) return res.status(400).json({ message: error.message });
    logger.error('Unexpected request failure:', error);
    res.status(500).json({ message: 'An unexpected server error occurred.' });
  });
  return app;
}

async function startServer({ database, logger = console } = {}) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be an integer from 0 to 65535.');
  let app;
  let ready = false;
  let closing = false;
  let closePromise;
  // Reserve the actual HTTP port before loading Express or opening SQLite.
  // An occupied port must fail without waiting for unrelated database work.
  const server = http.createServer((req, res) => {
    if (!ready) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ message: 'Server is starting. Please retry shortly.' }));
    }
    app(req, res);
  });

  function notify(message) {
    if (process.connected && typeof process.send === 'function') {
      process.send(message, () => {});
    }
  }

  function close() {
    if (closePromise) return closePromise;
    closing = true;
    ready = false;
    closePromise = (async () => {
      try {
        if (server.listening) {
          await new Promise((resolve, reject) => {
            const deadline = setTimeout(() => server.closeAllConnections(), 5000);
            deadline.unref();
            server.close(error => {
              clearTimeout(deadline);
              if (error) reject(error); else resolve();
            });
            server.closeIdleConnections();
          });
        }
      } finally {
        try {
          if (database) await database.close();
        } finally {
          process.removeListener('SIGINT', shutdown);
          process.removeListener('SIGTERM', shutdown);
          process.removeListener('message', onMessage);
          process.removeListener('disconnect', shutdown);
          if (process.connected) process.disconnect();
        }
      }
    })();
    return closePromise;
  }

  function shutdown() {
    close().catch(error => {
      logger.error('Server shutdown failed:', error);
      process.exitCode = 1;
    });
  }

  function onMessage(message) {
    if (message?.type === 'shutdown') shutdown();
  }

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  if (typeof process.send === 'function') {
    process.on('message', onMessage);
    process.once('disconnect', shutdown);
  }

  try {
    notify({ type: 'startup', stage: 'binding' });
    server.listen(port, '0.0.0.0');
    // Never read address() until binding succeeded; EADDRINUSE rejects here.
    await once(server, 'listening');
    notify({ type: 'startup', stage: 'database' });
    database ??= require('./db');
    await database.initialize();
    if (closing) throw new Error('Server was stopped during initialization.');
    notify({ type: 'startup', stage: 'routes' });
    app = createApp({ database, logger });
    ready = true;
    const actualPort = server.address().port;
    logger.log(`Server listening on port ${actualPort}`);
    notify({ type: 'ready', port: actualPort });
    return { app, server, close };
  } catch (error) {
    await close();
    throw error;
  }
}

if (require.main === module) {
  startServer().catch(error => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${process.env.PORT || 3000} is already in use. Stop the running server with Ctrl+C in its terminal, or choose a different PORT in .env.`);
    } else {
      console.error('Server startup failed:', error);
    }
    process.exitCode = 1;
  });
}

module.exports = { createApp, startServer };
