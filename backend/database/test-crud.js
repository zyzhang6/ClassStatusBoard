const { ClassStatusRepository, CoachRepository } = require('./index');

async function testCRUDOperations() {
  const classStatusRepo = new ClassStatusRepository();
  const coachRepo = new CoachRepository();
  
  try {
    console.log('Testing CRUD operations...');
    
    // Initialize repositories
    await classStatusRepo.initialize();
    await coachRepo.initialize();
    
    // Test ClassStatusRepository
    console.log('\n=== Testing ClassStatusRepository ===');
    
    // Test getting all class statuses
    const allStatuses = await classStatusRepo.getAllClassStatuses();
    console.log(`Total class statuses: ${allStatuses.length}`);
    
    // Test getting specific class status
    const specificStatus = await classStatusRepo.getClassStatus('Location A', '9am');
    console.log('Specific status:', specificStatus);
    
    // Test updating class status
    const updatedStatus = await classStatusRepo.updateClassStatus('Location A', '9am', 'cancelled', 'test-coach');
    console.log('Updated status:', updatedStatus);
    
    // Test getting by location
    const locationStatuses = await classStatusRepo.getClassStatusesByLocation('Location A');
    console.log(`Location A statuses: ${locationStatuses.length}`);
    
    // Reset the status back to active
    await classStatusRepo.updateClassStatus('Location A', '9am', 'active', 'system');
    console.log('Reset status back to active');
    
    // Test CoachRepository
    console.log('\n=== Testing CoachRepository ===');
    
    // Test creating a coach
    try {
      const newCoach = await coachRepo.createCoach('testcoach', 'password123');
      console.log('Created coach:', newCoach);
      
      // Test verifying password
      const verifiedCoach = await coachRepo.verifyCoachPassword('testcoach', 'password123');
      console.log('Verified coach:', verifiedCoach);
      
      // Test wrong password
      const wrongPassword = await coachRepo.verifyCoachPassword('testcoach', 'wrongpassword');
      console.log('Wrong password result:', wrongPassword);
      
      // Test getting all coaches
      const allCoaches = await coachRepo.getAllCoaches();
      console.log('All coaches:', allCoaches);
      
      // Clean up test coach
      await coachRepo.deleteCoach(newCoach.id);
      console.log('Deleted test coach');
      
    } catch (error) {
      if (error.message === 'Username already exists') {
        console.log('Test coach already exists, skipping creation test');
      } else {
        throw error;
      }
    }
    
    console.log('\n✅ All CRUD operations completed successfully!');
    
  } catch (error) {
    console.error('❌ Error during CRUD testing:', error);
  } finally {
    await classStatusRepo.close();
    await coachRepo.close();
  }
}

// Run the test
if (require.main === module) {
  testCRUDOperations()
    .then(() => {
      console.log('CRUD testing completed');
      process.exit(0);
    })
    .catch((error) => {
      console.error('CRUD testing failed:', error);
      process.exit(1);
    });
}

module.exports = testCRUDOperations;