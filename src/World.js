import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.module.js';
import { Checkpoint } from './Checkpoint.js';

export class World {
    constructor(scene) {
        this.scene = scene;
        this.buildings = [];
        this.checkpoints = [];
    }

    init() {
        this.createLighting();
        this.createGround();
        this.createBuildings();
        this.createCheckpoints();
    }

    createLighting() {
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        this.scene.add(ambientLight);

        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
        directionalLight.position.set(50, 100, 50);
        directionalLight.castShadow = true;
        directionalLight.shadow.mapSize.width = 2048;
        directionalLight.shadow.mapSize.height = 2048;
        this.scene.add(directionalLight);
    }

    createGround() {
        const groundGeometry = new THREE.PlaneGeometry(500, 500);
        const groundMaterial = new THREE.MeshStandardMaterial({ color: 0x3a8c3a });
        const ground = new THREE.Mesh(groundGeometry, groundMaterial);
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        this.scene.add(ground);

        const gridHelper = new THREE.GridHelper(500, 50, 0x000000, 0x555555);
        this.scene.add(gridHelper);
    }

    createBuildings() {
        for (let i = 0; i < 20; i++) {
            const width = Math.random() * 10 + 5;
            const height = Math.random() * 40 + 10;
            const depth = Math.random() * 10 + 5;
            const building = new THREE.Mesh(
                new THREE.BoxGeometry(width, height, depth),
                new THREE.MeshStandardMaterial({ color: Math.random() * 0xffffff })
            );
            building.position.set(
                Math.random() * 400 - 200,
                height / 2,
                Math.random() * 400 - 200
            );
            building.castShadow = true;
            building.receiveShadow = true;
            building.geometry.computeBoundingBox();
            this.buildings.push(building);
            this.scene.add(building);
        }
    }

    createCheckpoints() {
        // Create a series of checkpoints
        const positions = [
            { x: 0, y: 20, z: -50 },
            { x: 50, y: 30, z: -100 },
            { x: 0, y: 40, z: -150 },
            { x: -50, y: 30, z: -100 },
            { x: 0, y: 20, z: -50 } // Loop back
        ];

        positions.forEach((pos, index) => {
            const checkpoint = new Checkpoint(this.scene, pos, index);
            this.checkpoints.push(checkpoint);
        });
    }

    update(delta) {
        this.checkpoints.forEach(cp => cp.update(delta));
    }
}
