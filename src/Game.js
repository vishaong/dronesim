import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.module.js';
import { World } from './World.js';
import { Drone } from './Drone.js';
import { UI } from './UI.js';

class Game {
    constructor() {
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x87ceeb);
        this.scene.fog = new THREE.Fog(0x87ceeb, 0, 500);

        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.shadowMap.enabled = true;
        document.body.appendChild(this.renderer.domElement);

        this.clock = new THREE.Clock();
        this.keys = {};
        this.viewMode = 'FPS';
        this.score = 0;

        this.world = new World(this.scene);
        this.drone = new Drone(this.scene);
        this.ui = new UI();

        this.ui.bindPhysicsControls(this.drone);

        this.init();
    }

    init() {
        this.world.init();
        this.setupInputs();
        this.animate();

        // Expose restart for UI
        window.restartGame = () => this.restart();
    }

    setupInputs() {
        window.addEventListener('keydown', (e) => {
            const key = e.key.toLowerCase();
            this.keys[key] = true;
            if (key === 'v') this.toggleView();
            if (key === 'r') this.restart();
        });
        window.addEventListener('keyup', (e) => this.keys[e.key.toLowerCase()] = false);
        window.addEventListener('resize', () => this.onWindowResize());
    }

    toggleView() {
        this.viewMode = this.viewMode === 'FPS' ? 'TPS' : 'FPS';
        this.ui.updateViewMode(this.viewMode);
    }

    restart() {
        this.drone.reset();
        this.score = 0;
        this.ui.updateScore(this.score);
        this.ui.hideGameOver();
        this.ui.updateHealth(100, 100);

        // Reset checkpoints
        this.world.checkpoints.forEach(cp => {
            cp.active = true;
            cp.mesh.material.color.setHex(0xffff00);
            cp.mesh.material.emissive.setHex(0xffaa00);
        });
    }

    updateCamera() {
        if (this.viewMode === 'FPS') {
            const localOffset = new THREE.Vector3(0, -0.25, 0.9);
            const worldOffset = localOffset.clone().applyQuaternion(this.drone.group.quaternion);
            this.camera.position.copy(this.drone.group.position).add(worldOffset);

            const rot180 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
            this.camera.quaternion.copy(this.drone.group.quaternion).multiply(rot180);
        } else {
            const tpsDistance = 15;
            const tpsHeight = 5;
            const offset = new THREE.Vector3(0, tpsHeight, -tpsDistance);
            offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.drone.group.rotation.y);
            this.camera.position.copy(this.drone.group.position).add(offset);
            this.camera.lookAt(this.drone.group.position);
        }
    }

    checkCheckpoints() {
        const droneBox = new THREE.Box3().setFromObject(this.drone.group);

        this.world.checkpoints.forEach(cp => {
            if (!cp.active) return;

            const cpBox = new THREE.Box3().setFromObject(cp.mesh);
            if (droneBox.intersectsBox(cpBox)) {
                if (cp.collect()) {
                    this.score += 100;
                    this.ui.updateScore(this.score);
                }
            }
        });
    }

    animate() {
        requestAnimationFrame(() => this.animate());

        const delta = this.clock.getDelta();

        if (this.drone.isAlive) {
            this.drone.update(delta, this.keys, this.world.landingPad);
            this.drone.checkCollisions(this.world.buildings);
            this.checkCheckpoints();
            this.ui.updateHealth(this.drone.health, this.drone.maxHealth);
        } else {
            this.ui.showGameOver();
        }

        this.world.update(delta);
        this.updateCamera();
        this.renderer.render(this.scene, this.camera);
    }

    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }
}

// Start the game
new Game();
