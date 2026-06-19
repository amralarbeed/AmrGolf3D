import * as THREE from 'three';

// Constant air density at sea level (kg/m^3)
const AIR_DENSITY = 1.225;

//Physics class handles all the physics and equations
export class PhysicsEngine {
  //the constructor will have default parameteres but each object have its own parameters defiend in this.configs
  constructor() {
    this.parameters = {
      initialSpeed: 25,
      launchAngle: 45,
      mass: 1,
      gravity: 9.8,
      airResistance: 0.47,
      restitution: 0.8
    };
    // Preset configurations for different ball types
    this.configs = {
      golf: { mass: 0.045, airResistance: 0.24, restitution: 0.6}
    };
  }
 
//override the object default parameters with the ball's configs
  setPreset(presetName) {
    if (this.configs[presetName]) {
      Object.assign(this.parameters, this.configs[presetName]);
    }
  }

  // vx=v*sin(theta) , vy=v*cos(theta)
  CalculateTheVelocityVector() {
    const angleRad = (this.parameters.launchAngle * Math.PI) / 180;
    const speed = this.parameters.initialSpeed;
    return new THREE.Vector3(0, speed * Math.sin(angleRad), speed * Math.cos(angleRad));
  }

  // Update the position and velocity, and handling the bouncing logic
  updateProjectile(projectile, deltaTime) {

    const { position, velocity, radius } = projectile;
    const { mass, gravity, airResistance } = this.parameters;
    
    // get the velocity magnitude (speed)
    const speed = velocity.length();

    // Cross-sectional area (π r²) using the projectile's  radius
    const crossSectionalArea = Math.PI * radius * radius;

    // Acceleration due to drag is the drag force over the mass: -0.5 * ρ * Cd * A * v² / m
    const dragAcceleration = new THREE.Vector3()
      .copy(velocity)
      .normalize()
      .multiplyScalar(-0.5 * AIR_DENSITY * airResistance * crossSectionalArea * speed * speed / mass);
    
    // v=a.DT x=v.DT 
    const acceleration = new THREE.Vector3(dragAcceleration.x, -gravity + dragAcceleration.y, dragAcceleration.z);
    velocity.add(acceleration.clone().multiplyScalar(deltaTime));
    position.add(velocity.clone().multiplyScalar(deltaTime));
    
    //if the ball's center has reached its radius, the ball hit the ground and then we apply the bouncing and friction
    // if the ball's center has reached its radius, the ball hit the ground
if (position.y <= radius) {
    position.y = radius;
    
    // 1. التعامل مع الارتداد العمودي (Bouncing)
    if (velocity.y < 0) {
        velocity.y *= -this.parameters.restitution;
        
        // إيقاف الارتداد إذا أصبح ضعيفاً جداً لمنع الارتجاف
        if (Math.abs(velocity.y) < 0.1) velocity.y = 0;
    }

    // 2. التعامل مع الاحتكاك والدحرجة على العشب (Friction/Rolling)
    // نضع هذا خارج شرط الارتداد لكي يعمل طالما الكرة تلامس الأرض
    const friction = 0.98; // معامل دحرجة الغولف (قريب من 1 يعني تتدحرج مسافة أطول)
    velocity.x *= friction;
    velocity.z *= friction;

    // 3. التوقف التام
    // إذا أصبحت السرعة الكلية للكرة (العمودية والأفقية) شبه معدومة، نوقفها تماماً
    if (velocity.length() < 0.1) {
        velocity.set(0, 0, 0);
    }
}
    
    // Check if the projectile is still moving
    return velocity.length() > 0;
  }
}


 //Projectile Manager - Handles projectile objects, trails, and visual effects
 //each projectileManager instance has a scene and physicsEngine and an audioManagerProperty 
export class ProjectileManager {
  constructor(scene, physicsEngine, audioManager) {
    this.scene = scene;
    this.physicsEngine = physicsEngine;
    this.audioManager = audioManager;
    //array of projectiles to hold each projectile's properties such as the position and the velocity and its trailPoints
    this.projectiles = [];
    //this is an array of trails (each trail represent a projectile's trail points)
    this.trails = [];
    this.maxProjectiles = 5;
    this.maxTrailPoints = 200;
    this.currentBallType = 'golf';
    
    // hold each ball with its texture path and radius
    this.ballConfigs = {
     // tennis: { texture: '/textures/tenisball.jpg', radius: 0.15 },
     // football: { texture: '/textures/football.jpg', radius: 0.30 },
     // basketball: { texture: '/textures/basketball.jpg', radius: 0.34 },
     // bowling: { texture: '/textures/bowlingball.jpg', radius: 0.41 },
      golf: {texture: '/textures/golfball.jpg', radius: 0.1 }
    };
    
    this.textureLoader = new THREE.TextureLoader();
    this.loadedTextures = {}; //array to store all the textures of all balls
    this.loadTextures();
  }
 
  // Load all ball textures asynchronously (key value pairs)
  async loadTextures() {
    const loadPromises = Object.entries(this.ballConfigs).map(([type, config]) => {
      return new Promise((resolve, reject) => {
        this.textureLoader.load(config.texture, 
          (texture) => { this.loadedTextures[type] = texture; resolve(); },
          undefined, reject);
      });
    });
    
    try {
      await Promise.all(loadPromises);
      console.log('All ball textures loaded successfully');
    } catch (error) {
      console.error('Error loading ball textures:', error);
    }
  }
 
  setBallType(ballType) {
    if (this.ballConfigs[ballType]) this.currentBallType = ballType;
  }

  // Launch the projectile
  launch(startPosition) {
   //get the barrel direction vector, if you didn't find it, default to a forward direction vector
    const direction = this.scene.userData.sceneManager.getBarrelDirection?.() || new THREE.Vector3(0,0,1);
    this.audioManager.playLaunchSound();
    this.audioManager.startWindSound();
    
    const projectile = this.createProjectile(startPosition, direction);
    if (this.projectiles.length >= this.maxProjectiles) this.removeOldestProjectile();
    
    this.projectiles.push(projectile);
    this.trails.push(this.createTrail());
  }

  // Create a new projectile mesh with texture
  createProjectile(startPosition, direction) {
    const ballConfig = this.ballConfigs[this.currentBallType];
    const geometry = new THREE.SphereGeometry(ballConfig.radius, 32, 32);
    const texture = this.loadedTextures[this.currentBallType];
    
    const material = texture ? 
      new THREE.MeshPhongMaterial({ map: texture}) :
      new THREE.MeshPhongMaterial({ color: 0xff4444});
    
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(startPosition);
    mesh.castShadow = true;
    this.scene.add(mesh);
    
    return {
      mesh,
      position: startPosition.clone(),
      velocity: direction.clone().multiplyScalar(this.physicsEngine.parameters.initialSpeed),
      isActive: true,
      trailPoints: [],
      radius: ballConfig.radius
    };
  }

  // Create trail line for projectile path
  createTrail() {
    const geometry = new THREE.BufferGeometry();
    const material = new THREE.LineBasicMaterial({ color: 0xff6666, transparent: true, opacity: 0.6, linewidth: 2 });
    const positions = new Float32Array(this.maxTrailPoints * 3);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setDrawRange(0, 0);
    
    const line = new THREE.Line(geometry, material);
    this.scene.add(line);
    return { line, points: [], geometry };
  }

  // Update all projectiles and trails
  update(deltaTime) {
    let anyProjectileMoving = false;
    
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const projectile = this.projectiles[i];
      const trail = this.trails[i];
      
      if (projectile.isActive) {
        const isMoving = this.physicsEngine.updateProjectile(projectile, deltaTime);
        projectile.mesh.position.copy(projectile.position);
        this.updateTrail(trail, projectile.position.clone());
        
        if (isMoving) {
          anyProjectileMoving = true;
        } else {
          projectile.isActive = false;
        }
      }
    }
    
    if (!anyProjectileMoving) this.audioManager.stopWindSound();
    return anyProjectileMoving;
  }

  // Update trail geometry with new point
  updateTrail(trail, newPoint) {
    trail.points.push(newPoint);
    if (trail.points.length > this.maxTrailPoints) trail.points.shift();
    
    const positions = trail.geometry.attributes.position.array;
    for (let i = 0; i < trail.points.length; i++) {
      const point = trail.points[i];
      positions[i * 3] = point.x;
      positions[i * 3 + 1] = point.y;
      positions[i * 3 + 2] = point.z;
    }
    
    trail.geometry.setDrawRange(0, trail.points.length);
    trail.geometry.attributes.position.needsUpdate = true;
  }

  // Remove oldest projectile to maintain limit
  removeOldestProjectile() {
    if (this.projectiles.length > 0) {
      const oldProjectile = this.projectiles.shift();
      const oldTrail = this.trails.shift();
      
      this.scene.remove(oldProjectile.mesh);
      this.scene.remove(oldTrail.line);
      
      // Clean up memory
      oldProjectile.mesh.geometry.dispose();
      if (oldProjectile.mesh.material.map) oldProjectile.mesh.material.map.dispose();
      oldProjectile.mesh.material.dispose();
      oldTrail.geometry.dispose();
      oldTrail.line.material.dispose();
    }
  }

  // Clear all trail paths
  clearTrails() {
    this.trails.forEach(trail => {
      trail.points = [];
      trail.geometry.setDrawRange(0, 0);
      trail.geometry.attributes.position.needsUpdate = true;
    });
  }

  // Reset all projectiles
  reset() {
    while (this.projectiles.length > 0) this.removeOldestProjectile();
    this.audioManager.stopWindSound();
  }
}
