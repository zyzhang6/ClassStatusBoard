const DatabaseConnection = require('./connection');

class DatabaseSchema {
  constructor() {
    this.dbConnection = new DatabaseConnection();
  }

  async initialize() {
    try {
      await this.dbConnection.connect();
      await this.createTables();
      console.log('Database schema initialized successfully');
    } catch (error) {
      console.error('Error initializing database schema:', error);
      throw error;
    }
  }

  async createTables() {
    // Create class_status table
    const createClassStatusTable = `
      CREATE TABLE IF NOT EXISTS class_status (
        id TEXT PRIMARY KEY,
        location TEXT NOT NULL,
        timeslot TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        last_updated DATETIME NOT NULL,
        updated_by TEXT NOT NULL,
        UNIQUE(location, timeslot)
      )
    `;

    // Create coaches table
    const createCoachesTable = `
      CREATE TABLE IF NOT EXISTS coaches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `;

    await this.dbConnection.run(createClassStatusTable);
    await this.dbConnection.run(createCoachesTable);

    // Create indexes for better query performance
    await this.createIndexes();

    console.log('Database tables created successfully');
  }

  async createIndexes() {
    const indexes = [
      // Index on location for location-based queries
      'CREATE INDEX IF NOT EXISTS idx_class_status_location ON class_status(location)',
      
      // Index on timeslot for timeslot-based queries
      'CREATE INDEX IF NOT EXISTS idx_class_status_timeslot ON class_status(timeslot)',
      
      // Index on status for status-based filtering
      'CREATE INDEX IF NOT EXISTS idx_class_status_status ON class_status(status)',
      
      // Index on last_updated for time-based queries and sorting
      'CREATE INDEX IF NOT EXISTS idx_class_status_last_updated ON class_status(last_updated)',
      
      // Composite index for location and timeslot (most common query pattern)
      'CREATE INDEX IF NOT EXISTS idx_class_status_location_timeslot ON class_status(location, timeslot)',
      
      // Index on updated_by for filtering by updater
      'CREATE INDEX IF NOT EXISTS idx_class_status_updated_by ON class_status(updated_by)',
      
      // Index on coaches username for authentication queries
      'CREATE INDEX IF NOT EXISTS idx_coaches_username ON coaches(username)'
    ];

    for (const indexSql of indexes) {
      try {
        await this.dbConnection.run(indexSql);
      } catch (error) {
        console.warn('Warning: Could not create index:', error.message);
      }
    }

    console.log('Database indexes created successfully');
  }

  async close() {
    await this.dbConnection.close();
  }

  getConnection() {
    return this.dbConnection;
  }
}

module.exports = DatabaseSchema;