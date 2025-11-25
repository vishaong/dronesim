export class UI {
    constructor() {
        this.healthBar = document.getElementById('health-bar');
        this.scoreElement = document.getElementById('score-value');
        this.viewModeElement = document.getElementById('viewMode');
        this.gameOverElement = document.getElementById('game-over');

        this.setupPhysicsControls();
    }

    updateHealth(current, max) {
        const percentage = (current / max) * 100;
        this.healthBar.style.width = `${percentage}%`;
        this.healthBar.style.background = percentage > 50 ? '#2ecc71' :
            percentage > 25 ? '#f1c40f' : '#e74c3c';
    }

    updateScore(score) {
        if (this.scoreElement) {
            this.scoreElement.textContent = score;
        }
    }

    updateViewMode(mode) {
        this.viewModeElement.textContent = `시점: ${mode}`;
    }

    showGameOver() {
        this.gameOverElement.style.display = 'block';
    }

    hideGameOver() {
        this.gameOverElement.style.display = 'none';
    }

    setupPhysicsControls() {
        // This will need to be connected to the drone instance in Game.js
        // We can dispatch events or expose a method to bind controls
        // For simplicity, let's assume Game.js calls a bind method on UI
    }

    bindPhysicsControls(drone) {
        const parameters = [
            'bounceForce', 'drag', 'maxSpeed', 'collisionRestitution',
            'rollLateralDistance', 'rollForwardDistance', 'rollSpeed', 'stability'
        ];

        parameters.forEach(param => {
            const domIdMap = {
                rollLateralDistance: 'rollLateral',
                rollForwardDistance: 'rollForward',
                rollSpeed: 'rollSpeed',
                stability: 'stability'
            };
            const domId = domIdMap[param] || param;
            const slider = document.getElementById(domId);
            const valueDisplay = document.getElementById(`${domId}-value`);

            if (slider && valueDisplay) {
                // Set initial value from drone
                const dronePropMap = {
                    rollLateral: 'rollLateralDistance',
                    rollForward: 'rollForwardDistance',
                    rollSpeed: 'rollSpeed',
                    stability: 'stability'
                };
                const propName = dronePropMap[domId] || param;

                if (drone[propName] !== undefined) {
                    slider.value = drone[propName];
                    valueDisplay.textContent = drone[propName].toFixed(2);
                }

                slider.addEventListener('input', (e) => {
                    const value = parseFloat(e.target.value);
                    drone[propName] = value;
                    valueDisplay.textContent = value.toFixed(2);
                });
            }
        });
    }
}
