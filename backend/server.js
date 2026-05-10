const express = require('express');
const cors = require('cors');
const path = require('path');
const { initializeDatabase } = require('./db');
const { startQueueWorker, stopQueueWorker } = require('./services/jobQueue');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({ origin: 'http://localhost:5173', credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Initialize database
initializeDatabase();
console.log('Database initialized');
startQueueWorker();
console.log('Queue worker started');

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/submissions', require('./routes/submissions'));
app.use('/api/rubrics', require('./routes/rubrics'));
app.use('/api/reports', require('./routes/rubrics')); // Reports share rubrics router
app.use('/api/admin', require('./routes/admin'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Error handling
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  if (err.message && err.message.includes('Unsupported file type')) {
    return res.status(400).json({ error: err.message });
  }
  res.status(500).json({ error: 'Internal server error' });
});

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`API Server running on http://localhost:${PORT}`);
  });

  process.on('SIGTERM', () => {
    stopQueueWorker();
    server.close(() => process.exit(0));
  });

  process.on('SIGINT', () => {
    stopQueueWorker();
    server.close(() => process.exit(0));
  });
}

module.exports = app;
