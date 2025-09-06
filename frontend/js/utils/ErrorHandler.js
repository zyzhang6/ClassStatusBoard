/**
 * Frontend Error Handling Utility
 * Provides graceful degradation when real-time features are unavailable
 * Requirements: 3.1, 3.2, 3.3, 3.4
 */

class ErrorHandler {
  constructor() {
    this.errorLog = [];
    this.maxLogSize = 100;
    this.retryAttempts = new Map();
    this.maxRetryAttempts = 3;
    this.retryDelay = 1000; // 1 second initial delay
    this.isOnline = navigator.onLine;
    this.setupEventListeners();
  }

  /**
   * Setup global error event listeners
   */
  setupEventListeners() {
    // Handle online/offline status
    window.addEventListener('online', () => {
      this.isOnline = true;
      this.handleConnectionRestored();
    });

    window.addEventListener('offline', () => {
      this.isOnline = false;
      this.handleConnectionLost();
    });

    // Handle unhandled promise rejections
    window.addEventListener('unhandledrejection', (event) => {
      this.logError('Unhandled Promise Rejection', {
        error: event.reason,
        type: 'unhandled_rejection'
      });
    });

    // Handle JavaScript errors
    window.addEventListener('error', (event) => {
      this.logError('JavaScript Error', {
        error: {
          message: event.message,
          filename: event.filename,
          lineno: event.lineno,
          colno: event.colno,
          stack: event.error?.stack
        },
        type: 'javascript_error'
      });
    });
  }

  /**
   * Log error with timestamp and context
   */
  logError(message, context = {}) {
    const errorEntry = {
      timestamp: new Date().toISOString(),
      message,
      context,
      userAgent: navigator.userAgent,
      url: window.location.href,
      isOnline: this.isOnline
    };

    this.errorLog.push(errorEntry);

    // Keep log size manageable
    if (this.errorLog.length > this.maxLogSize) {
      this.errorLog.shift();
    }

    // Log to console in development
    if (this.isDevelopment()) {
      console.error('ErrorHandler:', message, context);
    }

    // Send to server if possible (implement as needed)
    this.sendErrorToServer(errorEntry);
  }

  /**
   * Handle API request errors with retry logic
   */
  async handleApiError(url, error, options = {}) {
    const retryKey = `${options.method || 'GET'}_${url}`;
    const currentAttempts = this.retryAttempts.get(retryKey) || 0;

    this.logError('API Request Failed', {
      url,
      method: options.method || 'GET',
      error: error.message,
      attempt: currentAttempts + 1,
      maxAttempts: this.maxRetryAttempts
    });

    // Check if we should retry
    if (this.shouldRetry(error, currentAttempts)) {
      this.retryAttempts.set(retryKey, currentAttempts + 1);
      
      const delay = this.calculateRetryDelay(currentAttempts);
      await this.delay(delay);
      
      try {
        return await this.retryApiRequest(url, options);
      } catch (retryError) {
        return this.handleApiError(url, retryError, options);
      }
    } else {
      // Max retries reached, clear retry counter
      this.retryAttempts.delete(retryKey);
      
      // Return graceful fallback
      return this.getGracefulFallback(url, error);
    }
  }

  /**
   * Determine if request should be retried
   */
  shouldRetry(error, currentAttempts) {
    if (currentAttempts >= this.maxRetryAttempts) {
      return false;
    }

    // Don't retry client errors (4xx) except for specific cases
    if (error.status >= 400 && error.status < 500) {
      // Retry on 408 (timeout), 429 (rate limit), and network errors
      return error.status === 408 || error.status === 429 || !error.status;
    }

    // Retry server errors (5xx) and network errors
    return error.status >= 500 || !error.status;
  }

  /**
   * Calculate retry delay with exponential backoff
   */
  calculateRetryDelay(attempt) {
    return Math.min(this.retryDelay * Math.pow(2, attempt), 30000); // Max 30 seconds
  }

  /**
   * Retry API request
   */
  async retryApiRequest(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers
      }
    });

    if (!response.ok) {
      const error = new Error(`HTTP ${response.status}: ${response.statusText}`);
      error.status = response.status;
      throw error;
    }

    return response.json();
  }

  /**
   * Get graceful fallback data when API fails
   */
  getGracefulFallback(url, error) {
    this.logError('Using graceful fallback', {
      url,
      error: error.message,
      fallbackType: 'default_data'
    });

    // Return appropriate fallback based on URL
    if (url.includes('/api/status')) {
      return this.getDefaultStatusData();
    }

    // Generic fallback
    return {
      success: false,
      error: 'Service temporarily unavailable',
      message: 'Using cached or default data',
      fallback: true
    };
  }

  /**
   * Get default status data for graceful degradation
   */
  getDefaultStatusData() {
    const locations = ['Location A', 'Location B', 'Location C', 'Location D', 'Location E'];
    const timeslots = ['9am', '10am', '11am', '12pm'];
    const defaultTime = new Date();
    defaultTime.setHours(6, 0, 0, 0); // 6:00 AM today

    const defaultStatuses = [];
    locations.forEach(location => {
      timeslots.forEach(timeslot => {
        defaultStatuses.push({
          id: `${location}_${timeslot}`,
          location,
          timeslot,
          status: 'active',
          lastUpdated: defaultTime.toISOString(),
          updatedBy: 'system',
          displayTimestamp: 'Default status - 6:00 AM'
        });
      });
    });

    return {
      success: true,
      data: defaultStatuses,
      count: defaultStatuses.length,
      fallback: true,
      message: 'Showing default status data - real-time updates unavailable'
    };
  }

  /**
   * Handle WebSocket connection errors
   */
  handleWebSocketError(error, socket) {
    this.logError('WebSocket Error', {
      error: error.message || error,
      socketState: socket?.readyState,
      type: 'websocket_error'
    });

    // Show user notification about connection issues
    this.showConnectionError('Real-time updates temporarily unavailable');
  }

  /**
   * Handle WebSocket connection lost
   */
  handleWebSocketDisconnect(reason, socket) {
    this.logError('WebSocket Disconnected', {
      reason,
      socketState: socket?.readyState,
      type: 'websocket_disconnect'
    });

    // Show user notification
    this.showConnectionError('Connection lost - attempting to reconnect...');
  }

  /**
   * Handle connection restored
   */
  handleConnectionRestored() {
    this.logError('Connection Restored', {
      type: 'connection_restored'
    });

    // Clear retry counters
    this.retryAttempts.clear();

    // Show success notification
    this.showConnectionSuccess('Connection restored - real-time updates active');

    // Trigger data refresh
    this.triggerDataRefresh();
  }

  /**
   * Handle connection lost
   */
  handleConnectionLost() {
    this.logError('Connection Lost', {
      type: 'connection_lost'
    });

    // Show offline notification
    this.showConnectionError('You are offline - showing last known data');
  }

  /**
   * Show connection error notification
   */
  showConnectionError(message) {
    this.showNotification(message, 'error', 0); // Persistent notification
  }

  /**
   * Show connection success notification
   */
  showConnectionSuccess(message) {
    this.showNotification(message, 'success', 3000);
  }

  /**
   * Show notification to user
   */
  showNotification(message, type = 'info', duration = 5000) {
    // Try to use existing notification system
    if (window.showNotification) {
      window.showNotification(message, type, duration);
      return;
    }

    // Fallback notification system
    const notification = document.createElement('div');
    notification.className = `error-notification error-notification-${type}`;
    notification.innerHTML = `
      <div class="error-notification-content">
        <span class="error-notification-message">${message}</span>
        <button class="error-notification-close" aria-label="Close">&times;</button>
      </div>
    `;

    // Add styles if not already present
    this.ensureNotificationStyles();

    // Add close handler
    const closeButton = notification.querySelector('.error-notification-close');
    closeButton.addEventListener('click', () => {
      this.removeNotification(notification);
    });

    // Add to page
    document.body.appendChild(notification);

    // Auto-remove if duration is set
    if (duration > 0) {
      setTimeout(() => {
        this.removeNotification(notification);
      }, duration);
    }

    // Animate in
    setTimeout(() => {
      notification.classList.add('error-notification-show');
    }, 10);
  }

  /**
   * Remove notification
   */
  removeNotification(notification) {
    if (notification && notification.parentNode) {
      notification.classList.remove('error-notification-show');
      setTimeout(() => {
        if (notification.parentNode) {
          notification.parentNode.removeChild(notification);
        }
      }, 300);
    }
  }

  /**
   * Ensure notification styles are present
   */
  ensureNotificationStyles() {
    if (document.getElementById('error-handler-styles')) {
      return;
    }

    const styles = document.createElement('style');
    styles.id = 'error-handler-styles';
    styles.textContent = `
      .error-notification {
        position: fixed;
        top: 20px;
        right: 20px;
        background: #fff;
        border-radius: 4px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        padding: 16px;
        max-width: 400px;
        z-index: 10000;
        transform: translateX(100%);
        transition: transform 0.3s ease;
      }
      .error-notification-show {
        transform: translateX(0);
      }
      .error-notification-error {
        border-left: 4px solid #e74c3c;
      }
      .error-notification-success {
        border-left: 4px solid #27ae60;
      }
      .error-notification-info {
        border-left: 4px solid #3498db;
      }
      .error-notification-content {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .error-notification-message {
        flex: 1;
        margin-right: 12px;
      }
      .error-notification-close {
        background: none;
        border: none;
        font-size: 18px;
        cursor: pointer;
        padding: 0;
        width: 24px;
        height: 24px;
        display: flex;
        align-items: center;
        justify-content: center;
      }
    `;
    document.head.appendChild(styles);
  }

  /**
   * Trigger data refresh after connection restored
   */
  triggerDataRefresh() {
    // Dispatch custom event for app to handle
    window.dispatchEvent(new CustomEvent('connectionRestored', {
      detail: { timestamp: new Date().toISOString() }
    }));
  }

  /**
   * Send error to server for monitoring (implement as needed)
   */
  async sendErrorToServer(errorEntry) {
    if (!this.isOnline || this.isDevelopment()) {
      return;
    }

    try {
      // Only send critical errors to avoid spam
      if (this.isCriticalError(errorEntry)) {
        await fetch('/api/errors', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(errorEntry)
        });
      }
    } catch (error) {
      // Silently fail - don't create error loops
      console.warn('Failed to send error to server:', error);
    }
  }

  /**
   * Check if error is critical enough to report
   */
  isCriticalError(errorEntry) {
    const criticalTypes = [
      'javascript_error',
      'unhandled_rejection',
      'websocket_error'
    ];
    return criticalTypes.includes(errorEntry.context.type);
  }

  /**
   * Check if running in development mode
   */
  isDevelopment() {
    return window.location.hostname === 'localhost' || 
           window.location.hostname === '127.0.0.1' ||
           window.location.protocol === 'file:';
  }

  /**
   * Delay utility for retry logic
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get error log for debugging
   */
  getErrorLog() {
    return [...this.errorLog];
  }

  /**
   * Clear error log
   */
  clearErrorLog() {
    this.errorLog = [];
  }

  /**
   * Get retry statistics
   */
  getRetryStats() {
    const stats = {};
    this.retryAttempts.forEach((attempts, key) => {
      stats[key] = attempts;
    });
    return stats;
  }
}

// Create singleton instance
const errorHandler = new ErrorHandler();

// Export for use in other modules
if (typeof window !== 'undefined') {
  window.ErrorHandler = errorHandler;
}

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ErrorHandler;
}