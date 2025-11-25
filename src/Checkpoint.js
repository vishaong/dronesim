import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.module.js';

export class Checkpoint {
    constructor(scene, position, index) {
        this.scene = scene;
        this.position = position;
        this.index = index;
        this.active = true;
        this.radius = 5;

        this.mesh = this.createMesh();
        this.scene.add(this.mesh);
    }

    createMesh() {
        const geometry = new THREE.TorusGeometry(this.radius, 0.5, 16, 100);
        const material = new THREE.MeshStandardMaterial({
            color: 0xffff00,
            emissive: 0xffaa00,
            emissiveIntensity: 0.5
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(this.position.x, this.position.y, this.position.z);
        mesh.castShadow = true;
        return mesh;
    }

    update(delta) {
        if (this.active) {
            this.mesh.rotation.y += delta;
        }
    }

    collect() {
        if (!this.active) return false;

        this.active = false;
        this.mesh.material.color.setHex(0x00ff00);
        this.mesh.material.emissive.setHex(0x00ff00);

        // Optional: Animate out or keep as collected visual
        // For now, just change color
        return true;
    }
}
