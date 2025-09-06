/**
 * StatusCell Component
 * Individual cell with visual indicators (green/black lights)
 * Requirements: 1.2, 1.3
 */
class StatusCell {
    constructor(options = {}) {
        this.location = options.location;
        this.timeSlot = options.timeSlot;
        this.isInteractive = options.isInteractive || false;
        this.onStatusChange = options.onStatusChange || null;
        this.status = 'active'; // Default status
        this.timestamp = null;
        this.updatedBy = 'system';
        
        this.element = this.createElement();
        this.tooltip = null;
        
        this.init();
    }
    
    createElement() {
        const cell = document.createElement('div');
        cell.className = 'status-cell';
        
        // Create status indicator (light)
        const indicator = document.createElement('div');
        indicator.className = 'status-indicator';
        
        // Create light element
        const light = document.createElement('div');
        light.className = 'status-light active';
        
        indicator.appendChild(light);
        cell.appendChild(indicator);
        
        return cell;
    }
    
    init() {
        this.attachEventListeners();
        this.updateVisualState();
    }
    
    attachEventListeners() {
        // Click handler for interactive cells (coach dashboard)
        if (this.isInteractive) {
            this.element.addEventListener('click', this.handleClick.bind(this));
            this.element.addEventListener('keydown', this.handleKeydown.bind(this));
            this.element.classList.add('interactive');
            this.element.setAttribute('tabindex', '0');
            this.element.setAttribute('role', 'button');
        }
        
        // Hover handlers for tooltip
        this.element.addEventListener('mouseenter', this.showTooltip.bind(this));
        this.element.addEventListener('mouseleave', this.hideTooltip.bind(this));
        this.element.addEventListener('mousemove', this.updateTooltipPosition.bind(this));
        
        // Focus handlers for keyboard navigation
        this.element.addEventListener('focus', this.showTooltip.bind(this));
        this.element.addEventListener('blur', this.hideTooltip.bind(this));
    }
    
    handleClick(event) {
        if (!this.isInteractive) return;
        
        event.preventDefault();
        event.stopPropagation();
        
        this.toggleStatus();
    }
    
    handleKeydown(event) {
        if (!this.isInteractive) return;
        
        // Handle Enter and Space keys
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            this.toggleStatus();
        }
    }
    
    toggleStatus() {
        // Toggle status
        const newStatus = this.status === 'active' ? 'cancelled' : 'active';
        
        // Provide visual feedback
        this.element.classList.add('updating');
        
        // Call status change handler
        if (this.onStatusChange) {
            this.onStatusChange(this.location, this.timeSlot, newStatus);
        }
        
        // Remove updating class after animation
        setTimeout(() => {
            this.element.classList.remove('updating');
        }, 200);
    }
    
    showTooltip(event) {
        if (!this.tooltip) {
            this.tooltip = new Tooltip();
        }
        
        const tooltipText = this.getTooltipText();
        
        // For focus events, position tooltip near the element
        if (event.type === 'focus') {
            const rect = this.element.getBoundingClientRect();
            this.tooltip.show(tooltipText, rect.left + rect.width / 2, rect.top);
        } else {
            this.tooltip.show(tooltipText, event.pageX, event.pageY);
        }
    }
    
    hideTooltip() {
        if (this.tooltip) {
            this.tooltip.hide();
        }
    }
    
    updateTooltipPosition(event) {
        if (this.tooltip && this.tooltip.isVisible()) {
            this.tooltip.updatePosition(event.pageX, event.pageY);
        }
    }
    
    getTooltipText() {
        const formattedTime = this.timestamp ? 
            DateUtils.formatTimestamp(this.timestamp, this.updatedBy) : 
            'Default status - 6:00 AM';
        
        const statusText = this.status === 'active' ? 'Active' : 'Cancelled';
        const updatedByText = this.updatedBy === 'system' ? 'System' : 'Coach';
        
        return `${statusText}\nLast updated: ${formattedTime}\nUpdated by: ${updatedByText}`;
    }
    
    updateStatus(status, timestamp, updatedBy = 'system') {
        this.status = status;
        this.timestamp = timestamp;
        this.updatedBy = updatedBy;
        
        this.updateVisualState();
    }
    
    updateVisualState() {
        const light = this.element.querySelector('.status-light');
        
        // Remove existing status classes
        light.classList.remove('active', 'cancelled');
        
        // Add current status class
        light.classList.add(this.status);
        
        // Update accessibility attributes
        this.element.setAttribute('aria-label', 
            `${this.location} ${this.timeSlot} class is ${this.status}`);
        
        // Update title for basic tooltip fallback
        this.element.title = this.getTooltipText().replace(/\n/g, ' - ');
    }
    
    getStatus() {
        return {
            location: this.location,
            timeSlot: this.timeSlot,
            status: this.status,
            timestamp: this.timestamp,
            updatedBy: this.updatedBy
        };
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = StatusCell;
} else {
    window.StatusCell = StatusCell;
}