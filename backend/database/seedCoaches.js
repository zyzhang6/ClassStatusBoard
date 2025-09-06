const CoachRepository = require('./coachRepository');

/**
 * Seed default coaches for testing and initial setup
 */
async function seedCoaches() {
  const coachRepo = new CoachRepository();
  
  try {
    await coachRepo.initialize();
    console.log('Seeding coaches...');

    // Default coaches for testing
    const defaultCoaches = [
      { username: 'admin', password: 'admin123' },
      { username: 'coach1', password: 'coach123' },
      { username: 'coach2', password: 'coach456' }
    ];

    for (const coachData of defaultCoaches) {
      try {
        const coach = await coachRepo.createCoach(coachData.username, coachData.password);
        console.log(`✓ Created coach: ${coach.username} (ID: ${coach.id})`);
      } catch (error) {
        if (error.name === 'ValidationError') {
          console.log(`- Coach '${coachData.username}' already exists, skipping...`);
        } else {
          console.error(`✗ Failed to create coach '${coachData.username}':`, error.message);
        }
      }
    }

    console.log('Coach seeding completed');
    
    // Display all coaches
    const allCoaches = await coachRepo.getAllCoaches();
    console.log('\nCurrent coaches in database:');
    allCoaches.forEach(coach => {
      console.log(`- ${coach.username} (ID: ${coach.id}, Created: ${coach.created_at})`);
    });

  } catch (error) {
    console.error('Error seeding coaches:', error);
  } finally {
    await coachRepo.close();
  }
}

// Run seeding if this file is executed directly
if (require.main === module) {
  seedCoaches().catch(console.error);
}

module.exports = { seedCoaches };