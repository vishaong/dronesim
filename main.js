import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.module.js';

// Scene setup
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 0, 500);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

// Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
directionalLight.position.set(50, 100, 50);
directionalLight.castShadow = true;
directionalLight.shadow.mapSize.width = 2048;
directionalLight.shadow.mapSize.height = 2048;
scene.add(directionalLight);

// Ground
const groundGeometry = new THREE.PlaneGeometry(500, 500);
const groundMaterial = new THREE.MeshStandardMaterial({ color: 0x3a8c3a });
const ground = new THREE.Mesh(groundGeometry, groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Grid
const gridHelper = new THREE.GridHelper(500, 50, 0x000000, 0x555555);
scene.add(gridHelper);

// Buildings
const buildings = [];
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
    buildings.push(building);
    scene.add(building);
}

// Create a landing zone on top of the first building
const landingZones = [];
if (buildings.length > 0) {
    const target = buildings[0];
    const bBox = new THREE.Box3().setFromObject(target);
    const bSize = new THREE.Vector3();
    bBox.getSize(bSize);
    const zoneRadius = Math.max(bSize.x, bSize.z) * 0.6;
    const zoneHeight = 0.2;
    const zoneMat = new THREE.MeshStandardMaterial({
        color: 0x00ffee,
        emissive: 0x00aaff,
        emissiveIntensity: 1.2,
        transparent: true,
        opacity: 0.9
    });
    const zone = new THREE.Mesh(new THREE.CylinderGeometry(zoneRadius, zoneRadius, zoneHeight, 32), zoneMat);
    zone.position.x = target.position.x;
    zone.position.z = target.position.z;
    zone.position.y = bBox.max.y + zoneHeight / 2 + 0.01;
    zone.rotation.x = 0;
    zone.receiveShadow = false;
    zone.userData.isLandingZone = true;
    landingZones.push(zone);
    scene.add(zone);
}

// Drone
const droneGroup = new THREE.Group();
// Use YXZ rotation order so yaw (Y) is applied before pitch (X) and roll (Z).
// This makes pitch/roll behave as local rotations when yaw changes (avoids tilt desync when rotating).
droneGroup.rotation.order = 'YXZ';

const droneBody = new THREE.Mesh(
    new THREE.BoxGeometry(2, 0.5, 2),
    new THREE.MeshStandardMaterial({ color: 0xff0000 })
);
droneBody.castShadow = true;
droneGroup.add(droneBody);

const armPositions = [
    [1, 0, 1], [1, 0, -1], [-1, 0, 1], [-1, 0, -1]
];

const propellers = [];

armPositions.forEach(pos => {
    const arm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.1, 1.5),
        new THREE.MeshStandardMaterial({ color: 0x333333 })
    );
    arm.position.set(pos[0], pos[1], pos[2]);
    arm.rotation.z = Math.PI / 2;
    droneGroup.add(arm);

    const propeller = new THREE.Mesh(
        new THREE.CylinderGeometry(0.8, 0.8, 0.1),
        new THREE.MeshStandardMaterial({ color: 0x00ff00 })
    );
    propeller.position.set(pos[0] * 1.5, pos[1], pos[2] * 1.5);
    propeller.castShadow = true;
    droneGroup.add(propeller);
    propellers.push(propeller);
});

droneGroup.position.set(0, 10, 0);
scene.add(droneGroup);

// Clock for delta timing
const clock = new THREE.Clock();

// Drone state
const drone = {
    velocity: new THREE.Vector3(),
    rotation: 0,
    speed: 0.3,
    rotationSpeed: 0.03,
    // Roll maneuver state
    isRolling: false,
    rollDirection: 1, // 1 for right, -1 for left
    rollProgress: 0,
    rollSpeed: 0.15, // complete roll in ~1.3 seconds
    rollDelay: 0, // cooldown between rolls
    rollPrevOffset: 0,
    rollLateralDistance: 2.0,
    rollForwardDistance: 0.5,
    // Roll inertia applied to velocity during roll (set at roll start)
    rollInertia: new THREE.Vector3(0, 0, 0),
    rollInertiaFactor: 0.6,
    // Hover animation state
    hoverOffset: 0,
    hoverSpeed: 0.002,
    hoverAmplitude: 0.05,
    wobbleOffset: 0,
    wobbleSpeed: 0.003,
    wobbleAmplitude: 0.015,
    // Health and collision
    maxHealth: 100,
    health: 100,
    collisionDamage: 20,
    invulnerableTime: 1000,  // 1 second of invulnerability after collision
    lastCollisionTime: 0,
    isAlive: true,
        // Physics parameters
        bounceForce: 0.5,
        drag: 0.1,
        maxSpeed: 2.0,
        collisionRestitution: 0.5,
        mass: 1.0
};

    // Physics controls setup
    function setupPhysicsControls() {
        const parameters = ['bounceForce', 'drag', 'maxSpeed', 'collisionRestitution', 'rollLateralDistance', 'rollForwardDistance', 'rollSpeed'];
    
        parameters.forEach(param => {
            // map param names to DOM ids for roll params
            const domIdMap = {
                rollLateralDistance: 'rollLateral',
                rollForwardDistance: 'rollForward',
                rollSpeed: 'rollSpeed'
            };
            const domId = domIdMap[param] || param;
            const slider = document.getElementById(domId);
            const valueDisplay = document.getElementById(`${domId}-value`);
        
            slider.addEventListener('input', (e) => {
                const value = parseFloat(e.target.value);
                // map back to drone property names for roll parameters
                const dronePropMap = {
                    rollLateral: 'rollLateralDistance',
                    rollForward: 'rollForwardDistance',
                    rollSpeed: 'rollSpeed'
                };
                const propName = dronePropMap[domId] || param;
                drone[propName] = value;
                valueDisplay.textContent = value.toFixed(2);
            });
            // set initial display and ensure drone has value from slider if different
            const initialVal = parseFloat(slider.value);
            const dronePropMapInit = { rollLateral: 'rollLateralDistance', rollForward: 'rollForwardDistance', rollSpeed: 'rollSpeed' };
            const propNameInit = dronePropMapInit[domId] || param;
            drone[propNameInit] = initialVal;
            if (valueDisplay) valueDisplay.textContent = initialVal.toFixed(2);
        });
    }

// Controls
const keys = {};
window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    keys[key] = true;
    if (key === 'v') toggleView();
    if (key === 'r') restartGame();
    // Roll maneuvers (only start if not already rolling and cooldown is over)
    if ((key === 'z' || key === 'c') && !drone.isRolling && drone.rollDelay <= 0) {
        drone.isRolling = true;
        drone.rollDirection = key === 'c' ? 1 : -1; // right roll for C, left for Z
        drone.rollProgress = 0;
        drone.rollDelay = 0.5; // set cooldown time
        drone.rollPrevOffset = 0;
        // compute inertia vector based on current orientation
        const right = new THREE.Vector3(-1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), droneGroup.rotation.y);
        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), droneGroup.rotation.y);
        // scale inertia magnitude from distances (tunable): use a fraction so velocity impulse isn't excessive
        const lateralMag = drone.rollLateralDistance * 0.35 * drone.rollDirection;
        const forwardMag = drone.rollForwardDistance * 0.35;
        drone.rollInertia.copy(right).multiplyScalar(lateralMag).add(forward.clone().multiplyScalar(forwardMag));
    }
});
window.addEventListener('keyup', (e) => keys[e.key.toLowerCase()] = false);

function updateHealthBar() {
    const healthBar = document.getElementById('health-bar');
    const percentage = (drone.health / drone.maxHealth) * 100;
    healthBar.style.width = `${percentage}%`;
    healthBar.style.background = percentage > 50 ? '#2ecc71' : 
                               percentage > 25 ? '#f1c40f' : '#e74c3c';
}

// Landing state will be managed separately
// Add landing-related state to drone
drone.landed = false;
drone.landingZone = null;
drone.healRate = 20; // health per second while landed

function checkCollisions() {
    // Ignore collisions while landed or performing an evasive roll
    if (!drone.isAlive || drone.landed || drone.isRolling) return;

    const droneBox = new THREE.Box3().setFromObject(droneGroup);
    const droneCenter = new THREE.Vector3();
    droneBox.getCenter(droneCenter);
    
    for (const building of buildings) {
        const buildingBox = new THREE.Box3().setFromObject(building);
        
        if (droneBox.intersectsBox(buildingBox)) {
            const buildingCenter = new THREE.Vector3();
            buildingBox.getCenter(buildingCenter);
            
            // Calculate collision normal (direction from building to drone)
            const collisionNormal = new THREE.Vector3()
                .subVectors(droneCenter, buildingCenter)
                .normalize();
            
            // Calculate penetration depth
            const penetrationDepth = new THREE.Vector3();
            const droneSize = new THREE.Vector3();
            const buildingSize = new THREE.Vector3();
            droneBox.getSize(droneSize);
            buildingBox.getSize(buildingSize);
            
            // Find the minimum penetration axis
            const xPen = (droneSize.x + buildingSize.x) / 2 - Math.abs(droneCenter.x - buildingCenter.x);
            const yPen = (droneSize.y + buildingSize.y) / 2 - Math.abs(droneCenter.y - buildingCenter.y);
            const zPen = (droneSize.z + buildingSize.z) / 2 - Math.abs(droneCenter.z - buildingCenter.z);
            
            // Push drone out along the axis of least penetration
            if (xPen <= yPen && xPen <= zPen) {
                droneGroup.position.x += collisionNormal.x * xPen;
            } else if (yPen <= xPen && yPen <= zPen) {
                droneGroup.position.y += collisionNormal.y * yPen;
            } else {
                droneGroup.position.z += collisionNormal.z * zPen;
            }
            
            // Apply bounce force
            if (Date.now() - drone.lastCollisionTime >= drone.invulnerableTime) {
                drone.velocity.addScaledVector(collisionNormal, drone.bounceForce);
                
                // Add some random rotation based on collision
                const randomRotation = new THREE.Vector3(
                    (Math.random() - 0.5) * 0.2,
                    (Math.random() - 0.5) * 0.2,
                    (Math.random() - 0.5) * 0.2
                );
                droneGroup.rotation.x += randomRotation.x;
                droneGroup.rotation.z += randomRotation.z;
                
                handleCollision();
            }
            break;
        }
    }
}

function checkLandingZones() {
    if (!drone.isAlive) return;

    const droneBox = new THREE.Box3().setFromObject(droneGroup);
    const droneCenter = new THREE.Vector3();
    droneBox.getCenter(droneCenter);

    for (const zone of landingZones) {
        const zoneBox = new THREE.Box3().setFromObject(zone);
        if (droneBox.intersectsBox(zoneBox)) {
            // Land only if coming down onto the zone (approx)
            const zoneTop = zoneBox.max.y;
            if (droneGroup.position.y <= zoneTop + 1.2 && !drone.landed) {
                // Snap to center and stop motion
                drone.landed = true;
                drone.landingZone = zone;
                drone.velocity.set(0, 0, 0);
                droneGroup.position.x = zone.position.x;
                droneGroup.position.z = zone.position.z;
                droneGroup.position.y = zoneTop + 0.25 + 0.01; // sit on top
                // Level the drone
                droneGroup.rotation.x = 0;
                droneGroup.rotation.z = 0;
                // Visual feedback
                zone.material.emissiveIntensity = 2.0;
            }
            return;
        }
    }
    // If not intersecting any zone, ensure highlight off
    landingZones.forEach(z => z.material.emissiveIntensity = 1.2);
}

function handleCollision() {
    drone.lastCollisionTime = Date.now();
    drone.health = Math.max(0, drone.health - drone.collisionDamage);
    updateHealthBar();
    
    if (drone.health <= 0) {
        crashDrone();
    } else {
        // Collision feedback
        droneBody.material.color.setHex(0xff0000);
        setTimeout(() => {
            droneBody.material.color.setHex(0xff0000);
        }, 100);
    }
}

function crashDrone() {
    drone.isAlive = false;
    document.getElementById('game-over').style.display = 'block';
    
    // Add crash animation
    const crashAnimation = () => {
        droneGroup.rotation.x += 0.05;
        droneGroup.position.y -= 0.5;
        
        if (droneGroup.position.y > 0) {
            requestAnimationFrame(crashAnimation);
        }
    };
    crashAnimation();
}

function restartGame() {
    // Reset drone state
    drone.health = drone.maxHealth;
    drone.isAlive = true;
    drone.velocity.set(0, 0, 0);
    drone.lastCollisionTime = 0;
    drone.rotation = 0;

    // Reset position and rotation
    droneGroup.position.set(0, 10, 0);
    droneGroup.rotation.set(0, 0, 0);

    // Reset UI
    document.getElementById('game-over').style.display = 'none';
    updateHealthBar();

    // Reset key states
    Object.keys(keys).forEach(key => keys[key] = false);
    // Reset landing state
    drone.landed = false;
    drone.landingZone = null;
}

// Make restartGame globally accessible for the UI button
window.restartGame = restartGame;

// View mode
let viewMode = 'FPS'; // FPS or TPS
const tpsDistance = 15;
const tpsHeight = 5;

function toggleView() {
    viewMode = viewMode === 'FPS' ? 'TPS' : 'FPS';
    document.getElementById('viewMode').textContent = `시점: ${viewMode}`;
}

function updateCamera() {
    if (viewMode === 'FPS') {
        // Place camera at a front-lower FPV position relative to the drone
        // Use the drone's quaternion so the camera follows drone orientation exactly
        const localOffset = new THREE.Vector3(0, -0.25, 0.9); // x,right y,up z,forward
        const worldOffset = localOffset.clone().applyQuaternion(droneGroup.quaternion);
        camera.position.copy(droneGroup.position).add(worldOffset);
        // Match camera orientation to the drone so rotations affect the drone, not camera separately
        // Camera looks along its -Z axis, but the drone's forward in this project is +Z,
        // so rotate the camera 180deg around Y after copying the drone quaternion so
        // the camera actually looks in the drone's forward direction.
        const rot180 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
        camera.quaternion.copy(droneGroup.quaternion).multiply(rot180);
    } else {
        const offset = new THREE.Vector3(0, tpsHeight, -tpsDistance);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), droneGroup.rotation.y);
        camera.position.copy(droneGroup.position).add(offset);
        camera.lookAt(droneGroup.position);
    }
}

// Animation
function animate() {
    requestAnimationFrame(animate);

    if (!drone.isAlive) return;

    const delta = clock.getDelta();

    // Apply physics (position update from velocity)
    if (drone.velocity.length() > 0) {
        // Apply velocity to position (frame-rate independent scaled)
        const dv = drone.velocity.clone().multiplyScalar(delta * 60);
        droneGroup.position.add(dv);
        
        // Apply drag
        drone.velocity.multiplyScalar(Math.max(0, 1 - drone.drag * delta * 60));
        
        // Clamp velocity to max speed
        if (drone.velocity.length() > drone.maxSpeed) {
            drone.velocity.normalize().multiplyScalar(drone.maxSpeed);
        }
    }

    // Check for landing first
    checkLandingZones();

    // If landed, heal over time and require space to take off
    if (drone.landed) {
        // Heal
        if (drone.health < drone.maxHealth) {
            drone.health = Math.min(drone.maxHealth, drone.health + drone.healRate * delta);
            updateHealthBar();
        }

        // Require space to take off
        if (keys[' ']) {
            // take off
            drone.landed = false;
            drone.landingZone = null;
            // give small upward velocity
            drone.velocity.set(0, 0.6, 0);
        } else {
            // while landed, skip further movement handling
            updateCamera();
            renderer.render(scene, camera);
            return;
        }
    }

    // Check for collisions
    checkCollisions();

    // Movement
    const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), droneGroup.rotation.y);
    // Use -1 on the X axis so 'd' moves visually to the right relative to the camera/drone
    // (previously this produced movement opposite to the input)
    const right = new THREE.Vector3(-1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), droneGroup.rotation.y);

    let tiltX = 0, tiltZ = 0;

    if (keys['w']) {
        droneGroup.position.add(forward.multiplyScalar(drone.speed));
        // nose down when moving forward (positive pitch toward -Z in this setup)
        tiltX = 0.2;
    }
    if (keys['s']) {
        droneGroup.position.add(forward.multiplyScalar(-drone.speed));
        // nose up when moving backward
        tiltX = -0.2;
    }
    if (keys['d']) {
        droneGroup.position.add(right.multiplyScalar(drone.speed));
        tiltZ = 0.2;
    }
    if (keys['a']) {
        droneGroup.position.add(right.multiplyScalar(-drone.speed));
        tiltZ = -0.2;
    }
    if (keys['q']) droneGroup.rotation.y += drone.rotationSpeed;
    if (keys['e']) droneGroup.rotation.y -= drone.rotationSpeed;
    if (keys[' ']) droneGroup.position.y += drone.speed;
    if (keys['shift']) droneGroup.position.y -= drone.speed;

    // Smooth tilting
    droneGroup.rotation.x += (tiltX - droneGroup.rotation.x) * 0.1;
    droneGroup.rotation.z += (tiltZ - droneGroup.rotation.z) * 0.1;

    // Boundaries
    droneGroup.position.y = Math.max(1, Math.min(100, droneGroup.position.y));
    droneGroup.position.x = Math.max(-240, Math.min(240, droneGroup.position.x));
    droneGroup.position.z = Math.max(-240, Math.min(240, droneGroup.position.z));

    // Propeller rotation
    propellers.forEach(propeller => {
        propeller.rotation.y += 0.3;
    });

    // Apply hover animation
    drone.hoverOffset += drone.hoverSpeed;
    drone.wobbleOffset += drone.wobbleSpeed;
    
    // Vertical hovering movement (slight up/down)
    const hoverY = Math.sin(drone.hoverOffset) * drone.hoverAmplitude;
    // Random-looking wobble by combining different frequencies
    const wobbleX = Math.sin(drone.wobbleOffset) * drone.wobbleAmplitude;
    const wobbleZ = Math.cos(drone.wobbleOffset * 1.3) * drone.wobbleAmplitude;
    
    // Handle roll maneuver animation
    if (drone.isRolling) {
        // Progress the roll
        drone.rollProgress += drone.rollSpeed;

    // Compute lateral offset (use a monotonic ease so final offset remains)
    const p = Math.min(1, drone.rollProgress);
    // use sin(p * PI/2) to smoothly go from 0 -> 1 (final offset = distance)
    const lateralOffset = Math.sin(p * Math.PI / 2) * drone.rollLateralDistance * drone.rollDirection;
    const lateralDelta = lateralOffset - drone.rollPrevOffset;

        // Compute world right vector (same convention used elsewhere)
        const right = new THREE.Vector3(-1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), droneGroup.rotation.y);
        droneGroup.position.add(right.multiplyScalar(lateralDelta));

    // Forward/back offset for evasive motion (smoothly move forward during roll)
    const forwardOffset = Math.sin(p * Math.PI / 2) * drone.rollForwardDistance;
        const forwardVec = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), droneGroup.rotation.y);
        // Apply forward delta similarly
        const forwardDelta = forwardOffset - (drone._prevForwardOffset || 0);
        droneGroup.position.add(forwardVec.multiplyScalar(forwardDelta));
        drone._prevForwardOffset = forwardOffset;

        // Apply roll rotation (full 360 degrees = 2*PI radians)
        droneGroup.rotation.z = drone.rollDirection * (p * Math.PI * 2);

        // Apply inertia to velocity during roll (adds momentum for dramatic evasion)
        if (drone.rollInertia && drone.rollInertia.lengthSq() > 0) {
            // scale by delta and an inertia factor; use frame-rate-independent scalar
            const inertiaScale = drone.rollInertiaFactor * delta * 60;
            drone.velocity.add(drone.rollInertia.clone().multiplyScalar(inertiaScale));
        }

        // Save prev lateral offset
        drone.rollPrevOffset = lateralOffset;

        // Check if roll is complete
        if (drone.rollProgress >= 1) {
            drone.isRolling = false;
            drone.rollProgress = 0;
            droneGroup.rotation.z = 0; // reset to level
            // clear temporary offsets and inertia (stop adding further impulse)
            drone.rollPrevOffset = 0;
            drone._prevForwardOffset = 0;
            drone.rollInertia.set(0, 0, 0);
        }
    } else {
        // Apply normal micro-movements only when not rolling
        droneGroup.position.y += hoverY;
        droneGroup.rotation.x += wobbleX;
        droneGroup.rotation.z += wobbleZ;
    }

    // Update roll cooldown
    if (drone.rollDelay > 0) {
        drone.rollDelay = Math.max(0, drone.rollDelay - delta);
    }

    updateCamera();
    renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();

// Initialize physics controls
setupPhysicsControls();
