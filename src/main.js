import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import GUI from 'lil-gui';
import { PhysicsEngine, ProjectileManager } from './physics.js';

//this class handles the scene and models/textures
class SceneManager {
  constructor(scene) {
    this.scene = scene;
    this.loader = new GLTFLoader();
    this.textureLoader = new THREE.TextureLoader();

    this.cannonPosition = { x: -15, z: 0 }; // can adjust through GUI
    this.cannonAngle = 0;  // the angle of the cannon barrel
    this.cannonRotation = 0;    // the rotation of the cannon

    // expose reference so ProjectileManager can query barrel direction
    this.scene.userData.sceneManager = this;
    
this.swingState = 'idle'; 
this.swingAngle = -Math.PI / 8; 
  }
  
createGolfClub() {
    // 1. إنشاء الحاوية (Group) التي تحمل قوانين الفيزياء والدوران
    this.golfClub = new THREE.Group();

    // 2. ضبط نقطة الارتكاز بجوار الكرة ومرتفعة للأعلى (مكان يد اللاعب)
    const ballRadius = 0.25; 
    const launchPointX = this.cannonPosition.x;
    const launchPointZ = this.cannonPosition.z;

    this.golfClub.position.set(launchPointX - 0.35, ballRadius + 2.0, launchPointZ);
    this.golfClub.rotation.x = -Math.PI / 8; // وضع الاستعداد

    this.scene.add(this.golfClub);

    // 3. تحميل الموديل الحقيقي
    this.loader.load('./textures/club.glb', (gltf) => {
        const model = gltf.scene;
        
        // تفعيل الظلال للموديل
        model.traverse((child) => {
            if (child.isMesh) {
                child.castShadow = true;
                child.receiveShadow = true;
            }
        });

        // --- منطقة الضبط البصري (التعديل الهندسي للموديل الجاهز) ---
        
        // 1. الحجم: إذا ظهر المضرب ضخماً جداً أو صغيراً، عدل هذه القيم
        model.scale.set(1, 1, 1); 
        
        // 2. الموقع: إزاحة الموديل للأسفل ليكون رأسه عند الكرة ومقبضه عند الارتكاز
        model.position.set(0, -2.0, 0); 
        
        // 3. الدوران: قم بإزالة علامتي (//) من السطر التالي إذا كان رأس المضرب يواجه الاتجاه الخاطئ
        // model.rotation.y = Math.PI / 2; 

        // ---------------------------------------------------------

        // إضافة الموديل الجاهز داخل حاوية الدوران
        this.golfClub.add(model);
        
    }, undefined, (error) => {
        console.error('حدث خطأ أثناء تحميل الموديل:', error);
    });
}
  createGround(tex) {
    const geo = new THREE.PlaneGeometry(1000, 1000);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(200, 200);
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    this.ground = new THREE.Mesh(geo, mat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
  }

  //load the models and textures
  async loadAssets() {
   const groundTex = await new Promise((resolve, reject) => {
    this.textureLoader.load('./textures/Ground.jpeg', resolve, undefined, reject);
  });
  this.createGround(groundTex);

  await Promise.all([
   // this.loadCannon(),
    this.loadCloud()
  ]);
}
  loadCannon() {
    return new Promise((res, rej) => {
      this.loader.load('./textures/cannon.glb', (gltf) => {
        this.cannonModel = gltf.scene;
        this.cannonModel.scale.set(0.009, 0.009, 0.009);
        this.cannonModel.position.set(this.cannonPosition.x, 0.6, this.cannonPosition.z);
        this.cannonModel.traverse(c => { if (c.isMesh) { c.castShadow = c.receiveShadow = true; } });
        this.scene.add(this.cannonModel);
        this.createBarrelLine();
        res();
      }, undefined, rej);
    });
  }
  loadCloud() {
    return new Promise((res, rej) => {
      this.loader.load('./textures/cloud.glb', (gltf) => {
        this.cloudModel = gltf.scene;
        this.cloudModel.scale.set(3, 3, 3);
        this.cloudModel.position.set(-400, 60, -10);
        this.cloudModel.traverse(c => { if (c.isMesh) { c.material.transparent = true; c.material.opacity = 0.6; } });
        this.scene.add(this.cloudModel);
        res();
      }, undefined, rej);
    });
  }

// the following two methods's job is to create an invisible line and make it rotate with the cannon barrel so that we can 
//lauch the projectile from the end of the invisible line (make it appear as if it were fired from the barrel itselfl)
createBarrelLine() {
    const len = 3.5;

    const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, len)];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0 });

    this.barrelLine = new THREE.Line(geo, mat);

    this.barrelLine.rotation.order = 'YXZ';
    this.scene.add(this.barrelLine);
    this.updateBarrelLine();
}

updateBarrelLine() {
    if (!this.barrelLine) return;
    
    // 1. Position the base of the barrel line
    this.barrelLine.position.set(this.cannonPosition.x, 1.6, this.cannonPosition.z);
    
    // 2. Rotate the line to match the cannon barrel angle
    this.barrelLine.rotation.y = THREE.MathUtils.degToRad(this.cannonRotation);
    this.barrelLine.rotation.x = THREE.MathUtils.degToRad(-this.cannonAngle*1.1);
}



updateCannonPosition() { 
    // تحريك المضرب ليلحق بموقع الإطلاق الجديد X و Z
    if (this.golfClub) { 
        this.golfClub.position.x = this.cannonPosition.x - 0.35; 
        this.golfClub.position.z = this.cannonPosition.z; 
    } 
}

updateCannonAngle() { 
    
}

updateCannonRotation() { 
    // تدوير المضرب ليلتفت يميناً ويساراً مع اتجاه الإطلاق الجديد
    if (this.golfClub) { 
        // المضرب يلتف حول محور Y ليتجه نحو مسار الكرة
        this.golfClub.rotation.y = THREE.MathUtils.degToRad(this.cannonRotation); 
    } 
}
getBarrelTipPosition() {
    // بما أن المدفع غير موجود، سنجعل نقطة الانطلاق هي نفس موقع كرة الغولف
    const ballRadius = 0.25; 
    return new THREE.Vector3(this.cannonPosition.x, ballRadius, this.cannonPosition.z);
}

getBarrelDirection() {
    // حساب اتجاه الإطلاق رياضياً بناءً على الزوايا المدخلة في الـ GUI
    const pitch = THREE.MathUtils.degToRad(this.cannonAngle);    // زاوية الارتفاع
    const yaw = THREE.MathUtils.degToRad(this.cannonRotation);   // زاوية الدوران يمين/يسار

    // إنشاء متجه الاتجاه (Vector3)
    const direction = new THREE.Vector3(
        Math.cos(pitch) * Math.sin(yaw), 
        Math.sin(pitch),                 
        Math.cos(pitch) * Math.cos(yaw)  
    );
    
    // إذا كانت كل الزوايا صفر، نطلقها للأمام على محور Z كقيمة افتراضية
    if (direction.length() === 0) {
        return new THREE.Vector3(0, 0, 1);
    }
    
    return direction.normalize();
}
// أضف هذه الدالة داخل كلاس SceneManager
updateSwing(dt, onImpactCallback) {
    if (this.swingState === 'idle' || !this.golfClub) return;

    const backswingSpeed = 2.5; 
    const downswingSpeed = 15.0; // تسريع الضربة قليلاً لزيادة الواقعية

    if (this.swingState === 'backswing') {
        // سحب المضرب للخلف وللأعلى
        this.swingAngle -= backswingSpeed * dt;
        if (this.swingAngle <= -Math.PI / 1.5) { // أقصى نقطة للخلف
            this.swingState = 'downswing';
        }
    } else if (this.swingState === 'downswing') {
        // هوى المضرب للأمام لضرب الكرة
        this.swingAngle += downswingSpeed * dt;
        
        // نقطة الاصطدام (عندما يصبح المضرب عمودياً عند الصفر تقريباً)
        if (this.swingAngle >= 0) { 
            this.swingState = 'followthrough'; 
            if (onImpactCallback) onImpactCallback(); 
        }
    } else if (this.swingState === 'followthrough') {
        // إكمال الحركة للأمام وللأعلى (Follow-through)
        this.swingAngle += downswingSpeed * 0.4 * dt;
        if (this.swingAngle >= Math.PI / 2) { // يتوقف عند مستوى الكتف
            this.swingState = 'return';
        }
    } else if (this.swingState === 'return') {
        // عودة المضرب ببطء لوضع الاستعداد
        this.swingAngle -= backswingSpeed * dt;
        if (this.swingAngle <= -Math.PI / 8) {
            this.swingAngle = -Math.PI / 8;
            this.swingState = 'idle'; 
        }
    }

    // تطبيق الدوران على المحور الصحيح (X) لحركة الغولف
    this.golfClub.rotation.x = this.swingAngle;
}
}

//a class to manage the audio
class AudioManager {
  constructor() {
    this.listener = new THREE.AudioListener();
    this.audioLoader = new THREE.AudioLoader();
    this.isWindPlaying = false;
  }
  load(url) { return new Promise((res, rej)=>this.audioLoader.load(url,res,undefined,rej)); }
  async loadAudio() {
    try {
      this.launchSound = new THREE.Audio(this.listener);
      //this.launchSound.setBuffer(await this.load('/sounds/launch_sound.mp3'));
      this.launchSound.setVolume(0.7);
      this.windSound = new THREE.Audio(this.listener);
     // this.windSound.setBuffer(await this.load('/sounds/wind.mp3'));
      this.windSound.setVolume(0.3); this.windSound.setLoop(true);
    } catch { this.createSilent(); }
  }
  createSilent() { this.launchSound = { play(){}, stop(){}, isPlaying:false }; this.windSound = { play(){}, stop(){}, isPlaying:false }; }
  playLaunchSound() { if (this.launchSound?.play) { if (this.launchSound.isPlaying) this.launchSound.stop(); this.launchSound.play(); } }
  startWindSound() { if (this.windSound?.play && !this.isWindPlaying) { this.windSound.play(); this.isWindPlaying=true; } }
  stopWindSound()  { if (this.windSound?.stop && this.isWindPlaying) { this.windSound.stop(); this.isWindPlaying=false; } }
  getListener() { return this.listener; }
}

// this is the main entry point to the class , it combines all the other classes and add GUI controls
class ProjectileSimulator {
  constructor() {
    // basic Three.js setup
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth/window.innerHeight, 0.1, 1000);
    this.renderer = new THREE.WebGLRenderer({ antialias:true });
    this.gui = new GUI();

    // instantiate the classes 
    this.sceneManager   = new SceneManager(this.scene);
    this.physicsEngine  = new PhysicsEngine();
    this.audioManager   = new AudioManager();
    this.projectileMgr  = new ProjectileManager(this.scene, this.physicsEngine, this.audioManager);

    // a clock for updating the scene each frame
    this.clock = new THREE.Clock();
    this.isAnimating = false;

    this.init();
  }

  //init function is the entry function
  async init() {
    this.setupRenderer();
    this.setupCamera();
    this.setupControls();
    this.setupLights();
    try {
      await Promise.all([this.sceneManager.loadAssets(), this.audioManager.loadAudio()]);
      this.sceneManager.createGolfClub();
      this.setupGUI();
      this.setupEvents();
      this.hideLoading();
      this.animate();
    } catch (e) { console.error('Failed to init', e);document.getElementById('loading').textContent='Failed to load assets.'; }
  }
  setupRenderer() { this.renderer.setSize(window.innerWidth, window.innerHeight); this.renderer.setClearColor(0x87CEEB); this.renderer.shadowMap.enabled=true; this.renderer.outputColorSpace=THREE.SRGBColorSpace; document.getElementById('app').appendChild(this.renderer.domElement); }
  setupCamera()   { this.camera.position.set(-5,6,12); this.camera.lookAt(this.sceneManager.cannonPosition.x,1,0); }
  setupControls() { this.controls=new OrbitControls(this.camera, this.renderer.domElement); this.controls.enableDamping=true; this.controls.dampingFactor=0.05; this.controls.maxPolarAngle=Math.PI/2-0.1; this.controls.minDistance=5; this.controls.maxDistance=50; this.controls.target.set(this.sceneManager.cannonPosition.x,1,0); this.controls.update(); }
  setupLights()   { this.scene.add(new THREE.AmbientLight(0x404040,0.6)); const sun=new THREE.DirectionalLight(0xffffff,1); sun.position.set(10,20,5); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); Object.assign(sun.shadow.camera,{ near:0.5, far:50, left:-25, right:25, top:25, bottom:-25 }); this.scene.add(sun); }

  //GUI
  setupGUI() {
    this.gui.title('Controls');
    // cannon
    const Cannon=this.gui.addFolder('Cannon');
    Cannon.add(this.sceneManager.cannonPosition,'x',-100,0,0.1).name('Pos X').onChange(()=>this.sceneManager.updateCannonPosition());
    Cannon.add(this.sceneManager.cannonPosition,'z',-50,50,0.1).name('Pos Z').onChange(()=>this.sceneManager.updateCannonPosition());
    Cannon.add(this.sceneManager,'cannonAngle',0,60,1).name('Angle°').onChange(()=>{ this.sceneManager.updateCannonAngle(); this.physicsEngine.parameters.launchAngle=this.sceneManager.cannonAngle; });
    Cannon.add(this.sceneManager,'cannonRotation',-180,180,1).name('Rotation_Angle').onChange(()=>this.sceneManager.updateCannonRotation());

    // physics
    const Physics=this.gui.addFolder('Physics');
    const p=this.physicsEngine.parameters;
    Physics.add(p,'initialSpeed',5,50,0.5).name('Speed');
    Physics.add(p,'mass',0.1,10,0.1).name('Mass');
    Physics.add(p,'gravity',1,20,0.1).name('Gravity');
    Physics.add(p,'airResistance',0,2,0.01).name('Air Resistance');
    Physics.add(p,'restitution',0,1,0.05).name('Bounce');

    // balls
    const ballsFolder=this.gui.addFolder('Choose Ball:');
    const balls={ /*football:'football', basketball:'basketball', 'Tennis Ball':'tennis', 'Bowling Ball':'bowling', */'Golf Ball':'golf' };
    Object.entries(balls).forEach(([label,key])=>ballsFolder.add({use:()=>{this.physicsEngine.setPreset(key); this.projectileMgr.setBallType(key);} },'use').name(label));

    // controls
    const Control=this.gui.addFolder('Simulation controls');
    Control.add({launch:()=>this.launch()},'launch').name('Launch');
    Control.add({reset:()=>this.reset()},'reset').name('Reset');
    Control.add({clear:()=>this.projectileMgr.clearTrails()},'clear').name('Clear Trails');

    Cannon.open(); Physics.open(); Control.open();
  }

 // handle resizes and keyboard keys control
  setupEvents() {
    window.addEventListener('resize', ()=>this.onResize());
    document.addEventListener('keydown', e=>{ if(e.code==='Space'){e.preventDefault(); this.launch();} if(e.code==='KeyR')this.reset(); if(e.code==='KeyC')this.projectileMgr.clearTrails(); });
  }

  //simulation controls
  launch() { 
    // لا تفعل شيئاً إذا كان المضرب يتحرك بالفعل
    if(this.sceneManager.swingState !== 'idle') return; 
    
    // بدلاً من إطلاق الكرة فوراً، نبدأ حركة المضرب
    this.sceneManager.swingState = 'backswing'; 
    this.isAnimating = true; 
}
  reset()  { this.projectileMgr.reset(); this.isAnimating=false; }
 onResize() { this.camera.aspect=window.innerWidth/window.innerHeight; this.camera.updateProjectionMatrix(); this.renderer.setSize(window.innerWidth,window.innerHeight); }
  hideLoading(){ const el=document.getElementById('loading'); if(el) el.style.display='none'; }

  //render the scene each frame using the clock  in a loop
  animate() {
    requestAnimationFrame(() => this.animate());
    const dt = this.clock.getDelta();
    
    // 1. تحديث حركة المضرب، وتمرير دالة (Callback) تُنفذ لحظة الاصطدام تماماً
    this.sceneManager.updateSwing(dt, () => {
        // هذا الكود يتنفذ في جزء الثانية الذي يلامس فيه المضرب الكرة
        this.projectileMgr.launch(this.sceneManager.getBarrelTipPosition());
    });

    // 2. تحديث حركة الكرات
    const isProjectileMoving = this.projectileMgr.update(dt);
    const isSwinging = this.sceneManager.swingState !== 'idle';
    
    // استمرار حلقة الأنيميشن طالما هناك كرة تتحرك أو مضرب يتأرجح
    this.isAnimating = isProjectileMoving || isSwinging;

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
}
}

// main Entry point 
new ProjectileSimulator();
