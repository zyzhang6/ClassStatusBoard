// Service for handling daily reset of class statuses at 6:00 AM

const { getMillisecondsUntilReset, createResetTimestamp } = require('../utils/timeUtils');

class ResetService {
  constructor(classStatusRepository, webSocketService = null) {
    this.classStatusRepo = classStatusRepository;
    this.webSocketService = webSocketService;
    this.resetTimer = null;
    this.isRunning = false;
  }

  /**
   * Start the daily reset service
   */
  start() {
    if (this.isRunning) {
      console.log('Reset service is already running');
      return;
    }

    this.isRunning = true;
    this.scheduleNextReset();
    console.log('Daily reset service started');
  }

  /**
   * Stop the daily reset service
   */
  stop() {
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
    this.isRunning = false;
    console.log('Daily reset service stopped');
  }

  /**
   * Schedule the next reset at 6:00 AM
   */
  scheduleNextReset() {
    if (!this.isRunning) return;

    const msUntilReset = getMillisecondsUntilReset();
    const nextResetTime = new Date(Date.now() + msUntilReset);
    
    console.log(`Next class status reset scheduled for: ${nextResetTime.toLocaleString()}`);
    
    this.resetTimer = setTimeout(async () => {
      await this.performReset();
      // Schedule the next reset (24 hours later)
      this.scheduleNextReset();
    }, msUntilReset);
  }

  /**
   * Perform the actual reset of all class statuses
   */
  async performReset() {
    try {
      console.log('Performing daily class status reset...');
      
      const resetCount = await this.classStatusRepo.resetAllClassStatuses();
      
      console.log(`Daily reset completed: ${resetCount} class statuses reset to active at 6:00 AM`);
      
      // Broadcast the reset to all connected WebSocket clients
      if (this.webSocketService) {
        this.webSocketService.broadcastSystemReset({
          resetCount,
          resetTime: new Date().toISOString(),
          message: 'Daily reset: All class statuses have been reset to active at 6:00 AM',
          type: 'daily_reset'
        });
      }
      
    } catch (error) {
      console.error('Error during daily reset:', error);
      
      // Schedule a retry in 5 minutes if reset fails
      setTimeout(() => {
        console.log('Retrying daily reset...');
        this.performReset();
      }, 5 * 60 * 1000);
    }
  }

  /**
   * Manually trigger a reset (for testing or administrative purposes)
   */
  async manualReset() {
    try {
      console.log('Performing manual class status reset...');
      const resetCount = await this.classStatusRepo.resetAllClassStatuses();
      console.log(`Manual reset completed: ${resetCount} class statuses reset to active`);
      return resetCount;
    } catch (error) {
      console.error('Error during manual reset:', error);
      throw error;
    }
  }

  /**
   * Set the WebSocket service for broadcasting
   */
  setWebSocketService(webSocketService) {
    this.webSocketService = webSocketService;
  }

  /**
   * Get status of the reset service
   */
  getStatus() {
    const nextResetTime = this.isRunning ? 
      new Date(Date.now() + getMillisecondsUntilReset()) : null;
    
    return {
      isRunning: this.isRunning,
      nextResetTime: nextResetTime ? nextResetTime.toISOString() : null,
      nextResetDisplay: nextResetTime ? nextResetTime.toLocaleString() : null
    };
  }
}

module.exports = ResetService;