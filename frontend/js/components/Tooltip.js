/**
 * Tooltip Component
 * Displays timestamp information on hover
 * Requirements: 1.3, 1.4
 */
class Tooltip {
    constructor() {
        this.element = null;
        this.visible = false;
        this.offset = { x: 10, y: 10 };
        
        this.createTooltipElement();
    }
    
    createTooltipElement() {
        this.element = document.createElement('div');
        this.element.className = 'tooltip';
        this.element.style.position = 'absolute';
        this.element.style.zIndex = '1000';
        this.element.style.visibility = 'hidden';
        this.element.style.opacity = '0';
        this.element.style.pointerEvents = 'none';
        
        // Add to document body
        document.body.appendChild(this.element);
    }
    
    show(text, x, y) {
        if (!this.element) return;
        
        // Set tooltip content
        this.element.innerHTML = this.formatText(text);
        
        // Position tooltip
        this.updatePosition(x, y);
        
        // Show tooltip
        this.element.style.visibility = 'visible';
        this.element.style.opacity = '1';
        this.visible = true;
        
        // Add show class for CSS animations
        this.element.classList.add('tooltip-show');
    }
    
    hide() {
        if (!this.element || !this.visible) return;
        
        this.element.style.visibility = 'hidden';
        this.element.style.opacity = '0';
        this.visible = false;
        
        // Remove show class
        this.element.classList.remove('tooltip-show');
    }
    
    updatePosition(x, y) {
        if (!this.element) return;
        
        // Calculate position with offset
        let left = x + this.offset.x;
        let top = y + this.offset.y;
        
        // Get tooltip dimensions
        const rect = this.element.getBoundingClientRect();
        const tooltipWidth = rect.width;
        const tooltipHeight = rect.height;
        
        // Get viewport dimensions
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        
        // Adjust position to keep tooltip in viewport
        if (left + tooltipWidth > viewportWidth) {
            left = x - tooltipWidth - this.offset.x;
        }
        
        if (top + tooltipHeight > viewportHeight) {
            top = y - tooltipHeight - this.offset.y;
        }
        
        // Ensure tooltip doesn't go off-screen
        left = Math.max(5, left);
        top = Math.max(5, top);
        
        this.element.style.left = `${left}px`;
        this.element.style.top = `${top}px`;
    }
    
    formatText(text) {
        // Convert newlines to HTML breaks and escape HTML
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/\n/g, '<br>');
    }
    
    isVisible() {
        return this.visible;
    }
    
    destroy() {
        if (this.element && this.element.parentNode) {
            this.element.parentNode.removeChild(this.element);
        }
        this.element = null;
        this.visible = false;
    }
    
    // Static method to create and manage a global tooltip instance
    static getInstance() {
        if (!Tooltip._instance) {
            Tooltip._instance = new Tooltip();
        }
        return Tooltip._instance;
    }
    
    // Static method to clean up global instance
    static destroyInstance() {
        if (Tooltip._instance) {
            Tooltip._instance.destroy();
            Tooltip._instance = null;
        }
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = Tooltip;
} else {
    window.Tooltip = Tooltip;
}