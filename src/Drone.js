import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.module.js';

export class Drone {
    constructor(scene) {
        this.scene = scene;
        this.group = new THREE.Group();
        this.group.rotation.order = 'YXZ';

        // State
        this.velocity = new THREE.Vector3();
        this.rotation = 0;
        this.speed = 0.3;
        this.rotationSpeed = 0.03;
        this.maxSpeed = 2.0;
        this.drag = 0.1;
        this.bounceForce = 0.5;
        this.collisionRestitution = 0.5;
        this.stability = 0.8; // 0.0 (unstable) to 1.0 (perfectly stable)

        // Health
        this.maxHealth = 100;
        this.health = 100;
        this.isAlive = true;
        this.collisionDamage = 20;
        this.invulnerableTime = 1000;
        this.lastCollisionTime = 0;

        // Roll Maneuver
        this.isRolling = false;
        this.rollDirection = 1;
        this.rollProgress = 0;
        this.rollSpeed = 0.15;
        this.rollDelay = 0;
        this.rollPrevOffset = 0;
        this.rollLateralDistance = 2.0;
        this.rollForwardDistance = 0.5;
        this.rollInertia = new THREE.Vector3();
        this.rollInertiaFactor = 0.6;
        this._prevForwardOffset = 0;

        // Idling / Noise
        this.noiseTime = Math.random() * 100;

        // Landing
        this.landed = false;
        this.landingZone = null;
        this.healRate = 20;

        this.createMesh();
        this.scene.add(this.group);
        this.reset();
    }

    createMesh() {
        // Body - slimmer design
        this.body = new THREE.Mesh(
            new THREE.BoxGeometry(1.2, 0.4, 1.2),
            new THREE.MeshStandardMaterial({ color: 0xff0000 })
        );
        this.body.castShadow = true;
        this.group.add(this.body);

        // Arms and Propellers
        const armPositions = [
            [1, 0, 1], [1, 0, -1], [-1, 0, 1], [-1, 0, -1]
        ];
        this.rotors = [];
        const rotationDirections = [1, -1, -1, 1]; // FL/CW, FR/CCW, RL/CCW, RR/CW

        armPositions.forEach((pos, index) => {
            // start point is the corner of the body (scaled to body half‑size)
            const start = new THREE.Vector3(pos[0] * 0.6, pos[1], pos[2] * 0.6);
            const end = new THREE.Vector3(pos[0] * 1.5, pos[1], pos[2] * 1.5);
            const length = start.distanceTo(end);
            const midpoint = start.clone().add(end).multiplyScalar(0.5);
            const direction = new THREE.Vector3().subVectors(end, start).normalize();
            const quaternion = new THREE.Quaternion();
            quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
            const arm = new THREE.Mesh(
                new THREE.CylinderGeometry(0.08, 0.08, length),
                new THREE.MeshStandardMaterial({ color: 0x333333 })
            );
            arm.position.copy(midpoint);
            arm.quaternion.copy(quaternion);
            this.group.add(arm);

            const rotor = this.createRotor(rotationDirections[index]);
            rotor.position.set(end.x, end.y, end.z);
            this.group.add(rotor);
            this.rotors.push(rotor);
            this.rotors.push(rotor);
        });

        // Landing Guide Line
        const lineGeometry = new THREE.BufferGeometry();
        const lineMaterial = new THREE.LineDashedMaterial({
            color: 0xffff00,
            dashSize: 0.5,
            gapSize: 0.2,
            scale: 1
        });
        this.guideLine = new THREE.Line(lineGeometry, lineMaterial);
        this.guideLine.visible = false;
        this.scene.add(this.guideLine);
    }

    reset() {
        this.health = this.maxHealth;
        this.isAlive = true;
        this.velocity.set(0, 0, 0);
        this.lastCollisionTime = 0;
        this.group.position.set(0, 10, 0);
        this.group.rotation.set(0, 0, 0);
        this.landed = false;
        this.landingZone = null;
        this.body.material.color.setHex(0xff0000);
    }

    update(delta, keys, landingPad) {
        if (!this.isAlive) return;
        this.noiseTime += delta;

        if (this.landed) {
            // Regenerate health
            if (this.health < this.maxHealth) {
                this.health = Math.min(this.maxHealth, this.health + this.healRate * delta);
                // Visual feedback for healing could go here
            }
            this.handleInput(keys, delta); // Allow takeoff input
            // Skip physics and animation when landed
        } else {
            this.handlePhysics(delta);
            this.handleInput(keys, delta);
            this.handleAnimation(delta);
            this.updatePropellers();
            this.checkLanding(landingPad);
        }

        // Update Guide Line
        if (landingPad && this.isAlive) {
            const padWorldPos = new THREE.Vector3();
            landingPad.mesh.getWorldPosition(padWorldPos);
            const dx = this.group.position.x - padWorldPos.x;
            const dz = this.group.position.z - padWorldPos.z;
            const dist = Math.sqrt(dx * dx + dz * dz);

            if (dist < 10) {
                this.guideLine.visible = true;
                const points = [
                    this.group.position.clone(),
                    new THREE.Vector3(this.group.position.x, padWorldPos.y + landingPad.height / 2, this.group.position.z)
                ];
                this.guideLine.geometry.setFromPoints(points);
                this.guideLine.computeLineDistances();
            } else {
                this.guideLine.visible = false;
            }
        } else {
            this.guideLine.visible = false;
        }
    }

    handlePhysics(delta) {
        if (this.velocity.length() > 0) {
            const dv = this.velocity.clone().multiplyScalar(delta * 60);
            this.group.position.add(dv);
            this.velocity.multiplyScalar(Math.max(0, 1 - this.drag * delta * 60));
            if (this.velocity.length() > this.maxSpeed) {
                this.velocity.normalize().multiplyScalar(this.maxSpeed);
            }
        }
        if (!this.landed && !this.isRolling) {
            const instability = 1.0 - this.stability;
            const drift = (Math.sin(this.noiseTime * 2) + Math.sin(this.noiseTime * 5.1)) * 0.005 * instability;
            this.group.position.y += drift;
        }
        this.group.position.y = Math.max(1, Math.min(100, this.group.position.y));
        this.group.position.x = Math.max(-240, Math.min(240, this.group.position.x));
        this.group.position.z = Math.max(-240, Math.min(240, this.group.position.z));
    }

    handleInput(keys, delta) {
        if (this.landed) {
            if (keys[' ']) {
                this.landed = false;
                this.landingZone = null;
                this.velocity.set(0, 2.0, 0);
            }
            return;
        }

        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
        const right = new THREE.Vector3(-1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);

        let tiltX = 0, tiltZ = 0;
        const accel = this.speed * 0.5;

        if (keys['w']) {
            this.velocity.add(forward.multiplyScalar(accel));
            tiltX = 0.2;
        }
        if (keys['s']) {
            this.velocity.add(forward.multiplyScalar(-accel));
            tiltX = -0.2;
        }
        if (keys['d']) {
            this.velocity.add(right.multiplyScalar(accel));
            tiltZ = 0.2;
        }
        if (keys['a']) {
            this.velocity.add(right.multiplyScalar(-accel));
            tiltZ = -0.2;
        }
        if (keys['q']) this.group.rotation.y += this.rotationSpeed;
        if (keys['e']) this.group.rotation.y -= this.rotationSpeed;
        if (keys[' ']) this.velocity.y += accel;
        if (keys['shift']) this.velocity.y -= accel;

        if ((keys['z'] || keys['c']) && !this.isRolling && this.rollDelay <= 0) {
            this.startRoll(keys['c'] ? 1 : -1);
        }

        if (!this.isRolling) {
            const instability = 1.0 - this.stability;
            const noiseX = (Math.sin(this.noiseTime * 8) * 0.5 + Math.cos(this.noiseTime * 17) * 0.25) * 0.1 * instability;
            const noiseZ = (Math.cos(this.noiseTime * 7) * 0.5 + Math.sin(this.noiseTime * 19) * 0.25) * 0.1 * instability;
            const targetX = tiltX + noiseX;
            const targetZ = tiltZ + noiseZ;
            this.group.rotation.x += (targetX - this.group.rotation.x) * 0.1;
            this.group.rotation.z += (targetZ - this.group.rotation.z) * 0.1;
        }
    }

    startRoll(direction) {
        this.isRolling = true;
        this.rollDirection = direction;
        this.rollProgress = 0;
        this.rollDelay = 0.5;
        this.rollPrevOffset = 0;
        this._prevForwardOffset = 0;

        const right = new THREE.Vector3(-1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);

        const lateralMag = this.rollLateralDistance * 0.35 * this.rollDirection;
        const forwardMag = this.rollForwardDistance * 0.35;
        this.rollInertia.copy(right).multiplyScalar(lateralMag).add(forward.clone().multiplyScalar(forwardMag));
    }

    handleAnimation(delta) {
        if (this.isRolling) {
            this.rollProgress += this.rollSpeed;
            const p = Math.min(1, this.rollProgress);
            const lateralOffset = Math.sin(p * Math.PI / 2) * this.rollLateralDistance * this.rollDirection;
            const lateralDelta = lateralOffset - this.rollPrevOffset;
            const right = new THREE.Vector3(-1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
            this.group.position.add(right.multiplyScalar(lateralDelta));
            this.rollPrevOffset = lateralOffset;
            const forwardOffset = Math.sin(p * Math.PI / 2) * this.rollForwardDistance;
            const forwardDelta = forwardOffset - this._prevForwardOffset;
            const forwardVec = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
            this.group.position.add(forwardVec.multiplyScalar(forwardDelta));
            this._prevForwardOffset = forwardOffset;
            this.group.rotation.z = this.rollDirection * (p * Math.PI * 2);
            if (this.rollInertia.lengthSq() > 0) {
                const inertiaScale = this.rollInertiaFactor * delta * 60;
                this.velocity.add(this.rollInertia.clone().multiplyScalar(inertiaScale));
            }
            if (this.rollProgress >= 1) {
                this.isRolling = false;
                this.rollProgress = 0;
                this.group.rotation.z = 0;
                this.rollPrevOffset = 0;
                this._prevForwardOffset = 0;
                this.rollInertia.set(0, 0, 0);
            }
        }
        if (this.rollDelay > 0) {
            this.rollDelay = Math.max(0, this.rollDelay - delta);
        }
    }

    handleHover(delta) {
        if (this.isRolling || this.landed) return;
        this.hoverOffset += this.hoverSpeed;
        this.wobbleOffset += this.wobbleSpeed;
        const hoverY = Math.sin(this.hoverOffset) * this.hoverAmplitude;
        const wobbleX = Math.sin(this.wobbleOffset) * this.wobbleAmplitude;
        const wobbleZ = Math.cos(this.wobbleOffset * 1.3) * this.wobbleAmplitude;
        this.group.position.y += hoverY;
        this.group.rotation.x += wobbleX;
        this.group.rotation.z += wobbleZ;
    }

    createRotor(direction) {
        const rotorGroup = new THREE.Group();
        rotorGroup.userData.rotationDirection = direction;
        const hub = new THREE.Mesh(
            new THREE.CylinderGeometry(0.15, 0.15, 0.1),
            new THREE.MeshStandardMaterial({ color: 0x222222 })
        );
        hub.castShadow = true;
        rotorGroup.add(hub);
        for (let i = 0; i < 2; i++) {
            const blade = new THREE.Mesh(
                new THREE.BoxGeometry(1.2, 0.02, 0.15),
                new THREE.MeshStandardMaterial({
                    color: 0x00ff00,
                    transparent: true,
                    opacity: 0.7,
                    side: THREE.DoubleSide
                })
            );
            blade.rotation.y = Math.PI * i;
            blade.castShadow = true;
            rotorGroup.add(blade);
        }
        const guard = new THREE.Mesh(
            new THREE.TorusGeometry(0.7, 0.05, 8, 24),
            new THREE.MeshStandardMaterial({
                color: 0x444444,
                transparent: true,
                opacity: 0.8
            })
        );
        guard.rotation.x = Math.PI / 2;
        guard.castShadow = true;
        rotorGroup.add(guard);
        return rotorGroup;
    }

    updatePropellers() {
        this.rotors.forEach(rotor => {
            const direction = rotor.userData.rotationDirection;
            rotor.rotation.y += 0.3 * direction;
        });
    }

    checkCollisions(buildings) {
        if (!this.isAlive || this.landed || this.isRolling) return false;
        const droneBox = new THREE.Box3().setFromObject(this.group);
        const droneCenter = new THREE.Vector3();
        droneBox.getCenter(droneCenter);
        for (const building of buildings) {
            const buildingBox = new THREE.Box3().setFromObject(building);
            if (droneBox.intersectsBox(buildingBox)) {
                this.resolveCollision(buildingBox, droneBox, droneCenter);
                return true;
            }
        }
        return false;
    }

    checkLanding(landingPad) {
        if (!landingPad || !this.isAlive || this.isRolling) return;

        // Get pad world position
        const padWorldPos = new THREE.Vector3();
        landingPad.mesh.getWorldPosition(padWorldPos);

        // Check horizontal distance
        const dx = this.group.position.x - padWorldPos.x;
        const dz = this.group.position.z - padWorldPos.z;
        const dist = Math.sqrt(dx * dx + dz * dz);

        // Check vertical distance (drone should be slightly above pad)
        const dy = this.group.position.y - (padWorldPos.y + landingPad.height / 2);

        // Landing condition: close to center, close to surface, and moving slowly
        if (dist < landingPad.radius && dy > 0 && dy < 2.0 && this.velocity.length() < 1.0 && this.velocity.y <= 0) {
            if (!this.landed) {
                this.landed = true;
                this.landingZone = landingPad;
                this.velocity.set(0, 0, 0);
                // Snap to center of pad
                this.group.position.x = padWorldPos.x;
                this.group.position.z = padWorldPos.z;
                this.group.position.y = padWorldPos.y + landingPad.height / 2 + 0.2; // Sit on top
                this.group.rotation.x = 0;
                this.group.rotation.z = 0;
            }
        }
    }

    resolveCollision(buildingBox, droneBox, droneCenter) {
        const buildingCenter = new THREE.Vector3();
        buildingBox.getCenter(buildingCenter);
        const collisionNormal = new THREE.Vector3().subVectors(droneCenter, buildingCenter).normalize();
        const droneSize = new THREE.Vector3(); droneBox.getSize(droneSize);
        const buildingSize = new THREE.Vector3(); buildingBox.getSize(buildingSize);
        const xPen = (droneSize.x + buildingSize.x) / 2 - Math.abs(droneCenter.x - buildingCenter.x);
        const yPen = (droneSize.y + buildingSize.y) / 2 - Math.abs(droneCenter.y - buildingCenter.y);
        const zPen = (droneSize.z + buildingSize.z) / 2 - Math.abs(droneCenter.z - buildingCenter.z);
        if (xPen <= yPen && xPen <= zPen) {
            this.group.position.x += collisionNormal.x * xPen;
        } else if (yPen <= xPen && yPen <= zPen) {
            this.group.position.y += collisionNormal.y * yPen;
        } else {
            this.group.position.z += collisionNormal.z * zPen;
        }
        if (Date.now() - this.lastCollisionTime >= this.invulnerableTime) {
            this.velocity.reflect(collisionNormal);
            this.velocity.multiplyScalar(this.collisionRestitution);
            this.velocity.addScaledVector(collisionNormal, this.bounceForce);
            this.takeDamage(this.collisionDamage);
            this.lastCollisionTime = Date.now();
        }
    }

    takeDamage(amount) {
        this.health = Math.max(0, this.health - amount);
        this.body.material.color.setHex(0xff0000);
        setTimeout(() => this.body.material.color.setHex(0xff0000), 100);
        if (this.health <= 0) {
            this.crash();
        }
    }

    crash() {
        this.isAlive = false;
    }
}
