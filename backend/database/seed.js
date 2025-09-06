const DatabaseSchema = require('./schema');
const ClassStatusRepository = require('./classStatusRepository');

class DatabaseSeeder {
  constructor() {
    this.schema = new DatabaseSchema();
    this.classStatusRepo = new ClassStatusRepository();
  }

  async seedDatabase() {
    try {
      console.log('Starting database seeding...');
      
      // Initialize schema and repository
      await this.schema.initialize();
      await this.classStatusRepo.initialize();
      
      // Seed class status data
      await this.seedClassStatuses();
      
      console.log('Database seeding completed successfully');
    } catch (error) {
      console.error('Error seeding database:', error);
      throw error;
    } finally {
      await this.classStatusRepo.close();
      await this.schema.close();
    }
  }

  async seedClassStatuses() {
    const locations = ['Location A', 'Location B', 'Location C', 'Location D', 'Location E'];
    const timeslots = ['9am', '10am', '11am', '12pm'];
    
    // Set default time to 6:00 AM for initial seeding
    const defaultTime = new Date();
    defaultTime.setHours(6, 0, 0, 0);
    const defaultTimestamp = defaultTime.toISOString();
    
    console.log('Seeding class status records...');
    
    let seedCount = 0;
    
    for (const location of locations) {
      for (const timeslot of timeslots) {
        try {
          // Check if record already exists
          const existing = await this.classStatusRepo.getClassStatus(location, timeslot);
          
          if (!existing) {
            await this.classStatusRepo.upsertClassStatus(
              location,
              timeslot,
              'active',
              'system'
            );
            seedCount++;
            console.log(`Seeded: ${location} - ${timeslot}`);
          } else {
            console.log(`Skipped existing: ${location} - ${timeslot}`);
          }
        } catch (error) {
          console.error(`Error seeding ${location} - ${timeslot}:`, error);
        }
      }
    }
    
    console.log(`Seeded ${seedCount} new class status records`);
    
    // Verify seeding
    const allStatuses = await this.classStatusRepo.getAllClassStatuses();
    console.log(`Total class status records in database: ${allStatuses.length}`);
    
    if (allStatuses.length !== 20) {
      console.warn(`Expected 20 records, but found ${allStatuses.length}`);
    }
  }

  // Method to reset and re-seed the database (useful for testing)
  async resetAndSeed() {
    try {
      console.log('Resetting and re-seeding database...');
      
      await this.schema.initialize();
      await this.classStatusRepo.initialize();
      
      // Clear existing data
      const dbConnection = this.schema.getConnection();
      await dbConnection.run('DELETE FROM class_status');
      console.log('Cleared existing class status records');
      
      // Re-seed
      await this.seedClassStatuses();
      
      console.log('Database reset and re-seeding completed');
    } catch (error) {
      console.error('Error resetting and seeding database:', error);
      throw error;
    } finally {
      await this.classStatusRepo.close();
      await this.schema.close();
    }
  }
}

// Allow running this script directly
if (require.main === module) {
  const seeder = new DatabaseSeeder();
  
  const command = process.argv[2];
  
  if (command === 'reset') {
    seeder.resetAndSeed()
      .then(() => {
        console.log('Reset and seed completed');
        process.exit(0);
      })
      .catch((error) => {
        console.error('Reset and seed failed:', error);
        process.exit(1);
      });
  } else {
    seeder.seedDatabase()
      .then(() => {
        console.log('Seeding completed');
        process.exit(0);
      })
      .catch((error) => {
        console.error('Seeding failed:', error);
        process.exit(1);
      });
  }
}

module.exports = DatabaseSeeder;