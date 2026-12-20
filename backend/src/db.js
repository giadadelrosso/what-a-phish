const { MongoClient } = require('mongodb');

let client = null;
let db = null;

/**
 * Connette a MongoDB. Se `uri` è vuoto (tipico nei test) non fa nulla e
 * i store restano in memoria.
 * @param {string} [uri=process.env.MONGODB_URI]
 * @returns {Promise<import('mongodb').Db|null>}
 */
async function connect(uri = process.env.MONGODB_URI) {
  if (!uri) return null;
  if (db) return db;

  client = new MongoClient(uri);
  await client.connect();
  db = client.db();

  // Indici per lookup veloci e unicità username (case-insensitive)
  await db.collection('users').createIndex({ usernameLower: 1 }, { unique: true });
  await db
    .collection('leaderboard')
    .createIndex({ mode: 1, usernameLower: 1 }, { unique: true });
  await db.collection('leaderboard').createIndex({ mode: 1, score: -1 });

  return db;
}

function getDb() {
  return db;
}

async function close() {
  if (client) {
    await client.close();
    client = null;
    db = null;
  }
}

module.exports = { connect, getDb, close };
