
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GameState, PlayerStats, PlasmidType, WeaponType, Enemy, Projectile, AudioDiary, Machine, Hazard } from './types';
import { CANVAS_WIDTH, CANVAS_HEIGHT, GRAVITY, JUMP_STRENGTH, PLAYER_SPEED, FRICTION, COLORS } from './constants';
import HUD from './components/HUD';
import AudioDiaryPlayer from './components/AudioDiaryPlayer';
import { generateAudioDiary, generateSpeech } from './services/geminiService';

const LEVEL_END_X = 15000;
const ENEMY_AGGRO_RANGE = 400;
const ENEMY_PATROL_SPEED = 1.2;
const ENEMY_CHASE_SPEED = 2.5;
const INVULNERABILITY_DURATION = 3000; 
const INTERACT_RANGE = 100;

function decodeBase64(base64: string) {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);
  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

interface EnhancedEnemy extends Enemy {
  startX: number;
  isAggroed: boolean;
  attackCooldown: number;
  hackProgress?: number;
}

interface WorldDiary {
  x: number;
  id: string;
  collected: boolean;
  zone: string;
}

type Interactable = { type: 'machine'; obj: Machine; dist: number } | { type: 'diary'; obj: WorldDiary; dist: number };

const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // Audio Refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const activeAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const drillOscRef = useRef<OscillatorNode | null>(null);
  const drillGainRef = useRef<GainNode | null>(null);
  const drillFilterRef = useRef<BiquadFilterNode | null>(null);
  const ambientGainRef = useRef<GainNode | null>(null);
  
  const [gameState, setGameState] = useState<GameState>(GameState.MENU);
  const gameStateRef = useRef<GameState>(GameState.MENU);
  
  const [stats, setStats] = useState<PlayerStats>({
    health: 100, maxHealth: 100, eve: 100, maxEve: 100,
    stamina: 100, maxStamina: 100, money: 50, ammo: 24, maxAmmo: 60,
    healthKits: 2, maxHealthKits: 5, eveHypos: 1, maxEveHypos: 5,
    currentPlasmid: PlasmidType.ELECTRO_BOLT, currentWeapon: WeaponType.DRILL
  });

  const statsRef = useRef<PlayerStats>(stats);
  const [currentDiary, setCurrentDiary] = useState<AudioDiary | null>(null);
  const [isLoadingLore, setIsLoadingLore] = useState(false);
  const [showVitaChamberMsg, setShowVitaChamberMsg] = useState(false);
  const [interactionMsg, setInteractionMsg] = useState<string | null>(null);

  const playerRef = useRef({
    x: 100, y: 350, width: 40, height: 60,
    vx: 0, vy: 0, grounded: false, direction: 1,
    isAttacking: false, attackAnimFrame: 0,
    isExhausted: false, walkCycle: 0, invulnerableUntil: 0
  });
  
  const enemiesRef = useRef<EnhancedEnemy[]>([]);
  const diariesRef = useRef<WorldDiary[]>([]);
  const machinesRef = useRef<Machine[]>([]);
  const hazardsRef = useRef<Hazard[]>([]);
  const projectilesRef = useRef<Projectile[]>([]);
  const keysRef = useRef<{ [key: string]: boolean }>({});
  const lastTimeRef = useRef<number>(0);
  const logicalTimeRef = useRef<number>(0);
  const worldOffsetRef = useRef<number>(0);
  const lastPlasmidTimeRef = useRef<number>(0);
  const lastWeaponTimeRef = useRef<number>(0);
  const lastInteractTimeRef = useRef<number>(0);
  const nearestInteractableRef = useRef<Interactable | null>(null);

  const kelpRef = useRef(Array.from({ length: 60 }, () => ({
    x: Math.random() * LEVEL_END_X,
    h: 150 + Math.random() * 300,
    w: 15 + Math.random() * 20,
    speed: 0.001 + Math.random() * 0.002
  })));

  useEffect(() => {
    gameStateRef.current = gameState;
    if (gameState === GameState.PLAYING) {
      startAmbientAudio();
    } else {
      stopAmbientAudio();
    }
  }, [gameState]);

  // Procedural Audio Initialization
  const initAudio = () => {
    if (audioContextRef.current) return;
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    audioContextRef.current = ctx;

    const drillOsc = ctx.createOscillator();
    const drillGain = ctx.createGain();
    const drillFilter = ctx.createBiquadFilter();
    
    drillOsc.type = 'triangle'; 
    drillOsc.frequency.setValueAtTime(45, ctx.currentTime);
    
    drillFilter.type = 'lowpass';
    drillFilter.frequency.setValueAtTime(300, ctx.currentTime); 
    drillFilter.Q.setValueAtTime(1, ctx.currentTime);

    drillGain.gain.setValueAtTime(0, ctx.currentTime);
    
    drillOsc.connect(drillFilter);
    drillFilter.connect(drillGain);
    drillGain.connect(ctx.destination);
    
    drillOsc.start();
    drillOscRef.current = drillOsc;
    drillGainRef.current = drillGain;
    drillFilterRef.current = drillFilter;

    const ambientGain = ctx.createGain();
    ambientGain.gain.setValueAtTime(0, ctx.currentTime);
    ambientGain.connect(ctx.destination);
    ambientGainRef.current = ambientGain;

    const rumble = ctx.createOscillator();
    rumble.type = 'sine';
    rumble.frequency.setValueAtTime(30, ctx.currentTime);
    rumble.connect(ambientGain);
    rumble.start();
  };

  const startAmbientAudio = () => {
    if (!audioContextRef.current || !ambientGainRef.current) return;
    ambientGainRef.current.gain.setTargetAtTime(0.12, audioContextRef.current.currentTime, 1);
  };

  const stopAmbientAudio = () => {
    if (!audioContextRef.current || !ambientGainRef.current) return;
    ambientGainRef.current.gain.setTargetAtTime(0, audioContextRef.current.currentTime, 0.5);
  };

  const playSoundEffect = (freq: number, type: OscillatorType, duration: number, volume: number = 0.1) => {
    if (!audioContextRef.current) return;
    const ctx = audioContextRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  };

  const initLevel = () => {
    initAudio();
    const enemies: EnhancedEnemy[] = [];
    for (let i = 0; i < 60; i++) {
      const xPos = 1200 + (i * 250);
      const isBigDaddy = i > 0 && i % 10 === 0;
      if (isBigDaddy) {
        enemies.push({
          id: `bd-${i}`, x: xPos, startX: xPos, y: 340, width: 70, height: 80,
          health: 800, maxHealth: 800, type: 'BigDaddy', velocity: { x: -0.4, y: 0 },
          isDead: false, isAggroed: false, attackCooldown: 0
        });
      } else {
        enemies.push({
          id: `e-${i}`, x: xPos, startX: xPos, y: 350, width: 32, height: 48,
          health: 120, maxHealth: 120, type: 'Splicer', velocity: { x: -ENEMY_PATROL_SPEED, y: 0 },
          isDead: false, isAggroed: false, attackCooldown: 0
        });
      }
    }
    enemiesRef.current = enemies;
    machinesRef.current = [ { x: 2000, type: 'Vending', id: 'm1' }, { x: 5000, type: 'Vending', id: 'm2' }, { x: 9000, type: 'Vending', id: 'm3' } ];
    hazardsRef.current = [ { x: 3000, y: 395, width: 300, type: 'Water' } ];
    diariesRef.current = [ 
      { x: 1400, id: 'd1', collected: false, zone: 'Upper Wharf' },
      { x: 4200, id: 'd2', collected: false, zone: 'Industrial Sector' },
      { x: 7500, id: 'd3', collected: false, zone: 'Medical Wing' },
      { x: 11000, id: 'd4', collected: false, zone: 'Point Prometheus' }
    ];
    projectilesRef.current = [];
    worldOffsetRef.current = 0;
    playerRef.current.x = 200;
    playerRef.current.y = 350;
    logicalTimeRef.current = 0;
    lastTimeRef.current = 0;
    statsRef.current = {
      health: 100, maxHealth: 100, eve: 100, maxEve: 100,
      stamina: 100, maxStamina: 100, money: 75, ammo: 24, maxAmmo: 60,
      healthKits: 2, maxHealthKits: 5, eveHypos: 1, maxEveHypos: 5,
      currentPlasmid: PlasmidType.ELECTRO_BOLT, currentWeapon: WeaponType.DRILL
    };
    setStats({ ...statsRef.current });
  };

  const stopAudio = () => {
    if (activeAudioSourceRef.current) {
      activeAudioSourceRef.current.stop();
      activeAudioSourceRef.current = null;
    }
  };

  const playDiaryAudio = async (base64Data: string) => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }
      const ctx = audioContextRef.current;
      const audioBytes = decodeBase64(base64Data);
      const audioBuffer = await decodeAudioData(audioBytes, ctx, 24000, 1);
      stopAudio();
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);
      source.start();
      activeAudioSourceRef.current = source;
    } catch (e) { console.error(e); }
  };

  const pickupDiary = async (diaryData: WorldDiary) => {
    if (isLoadingLore || diaryData.collected) return;
    setIsLoadingLore(true);
    diaryData.collected = true;
    setGameState(GameState.AUDIO_DIARY);
    playerRef.current.vx = 0;
    playSoundEffect(880, 'sine', 0.2, 0.05); 
    try {
      const lore = await generateAudioDiary(diaryData.zone);
      const voiceData = await generateSpeech(lore.content);
      setCurrentDiary(lore);
      setIsLoadingLore(false);
      if (voiceData) playDiaryAudio(voiceData);
    } catch (err) {
      console.error(err);
      setIsLoadingLore(false);
      setGameState(GameState.PLAYING);
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => { 
    keysRef.current[e.code] = true; 
    if (gameStateRef.current === GameState.PLAYING) {
      if (e.code === 'KeyR') useHealthKit();
      if (e.code === 'KeyF') useEveHypo();
      if (e.code === 'KeyC') handleInteraction();
      if (e.code === 'Digit1') statsRef.current.currentWeapon = WeaponType.DRILL;
      if (e.code === 'Digit2') statsRef.current.currentWeapon = WeaponType.PISTOL;
      if (e.code === 'KeyQ') {
        const pArr = Object.values(PlasmidType);
        statsRef.current.currentPlasmid = pArr[(pArr.indexOf(statsRef.current.currentPlasmid) + 1) % pArr.length];
        setStats({...statsRef.current});
        playSoundEffect(440, 'triangle', 0.1, 0.02); 
      }
      if (e.code === 'KeyE') executePlasmidAttack(logicalTimeRef.current);
    }
  };

  const handleKeyUp = (e: KeyboardEvent) => { keysRef.current[e.code] = false; };
  const handleMouseDown = () => { 
    if (gameStateRef.current === GameState.MENU) {
      initLevel();
      setGameState(GameState.PLAYING);
    } else if (gameStateRef.current === GameState.PLAYING) {
      executeWeaponAttack(logicalTimeRef.current);
    }
  };

  const useHealthKit = () => {
    if (statsRef.current.healthKits > 0 && statsRef.current.health < statsRef.current.maxHealth) {
      statsRef.current.health = Math.min(statsRef.current.maxHealth, statsRef.current.health + 40);
      statsRef.current.healthKits--; setStats({ ...statsRef.current });
      playSoundEffect(220, 'sine', 0.5, 0.1); 
    }
  };

  const useEveHypo = () => {
    if (statsRef.current.eveHypos > 0 && statsRef.current.eve < statsRef.current.maxEve) {
      statsRef.current.eve = Math.min(statsRef.current.maxEve, statsRef.current.eve + 60);
      statsRef.current.eveHypos--; setStats({ ...statsRef.current });
      playSoundEffect(330, 'square', 0.3, 0.05); 
    }
  };

  const handleInteraction = () => {
    const time = logicalTimeRef.current;
    if (time - lastInteractTimeRef.current < 500) return; // Cooldown
    
    const target = nearestInteractableRef.current;
    if (!target) return;

    lastInteractTimeRef.current = time;

    if (target.type === 'machine') {
      if (statsRef.current.money >= 20) {
        statsRef.current.money -= 20;
        statsRef.current.ammo = Math.min(statsRef.current.maxAmmo, statsRef.current.ammo + 12);
        setInteractionMsg("BOUGHT AMMO!");
        setTimeout(() => setInteractionMsg(null), 1500);
        setStats({...statsRef.current});
        playSoundEffect(660, 'square', 0.1, 0.05);
      } else {
        setInteractionMsg("INSUFFICIENT FUNDS!");
        setTimeout(() => setInteractionMsg(null), 1500);
        playSoundEffect(100, 'square', 0.3, 0.05); // Error sound
      }
    } else if (target.type === 'diary') {
      pickupDiary(target.obj);
    }
  };

  const executeWeaponAttack = (time: number) => {
    const p = playerRef.current;
    if (statsRef.current.currentWeapon === WeaponType.DRILL) {
      if (time - lastWeaponTimeRef.current < 450) return;
      lastWeaponTimeRef.current = time;
      p.isAttacking = true; p.attackAnimFrame = 25;
      playSoundEffect(100, 'triangle', 0.3, 0.15); 
      enemiesRef.current.forEach(enemy => {
        if (!enemy.isDead && Math.abs(p.x - enemy.x) < 120 && Math.abs(p.y - enemy.y) < 70) {
          enemy.health -= 60; enemy.velocity.x = p.direction * 15; enemy.isAggroed = true;
          if (enemy.health <= 0) enemy.isDead = true;
          playSoundEffect(50, 'square', 0.1, 0.2); 
        }
      });
    } else {
      if (statsRef.current.ammo <= 0 || time - lastWeaponTimeRef.current < 200) return;
      statsRef.current.ammo--; lastWeaponTimeRef.current = time;
      projectilesRef.current.push({
        id: Math.random().toString(), x: p.x + (p.direction * 40), y: p.y + 20,
        vx: p.direction * 25, vy: 0, radius: 4, type: 'bullet', damage: 25
      });
      setStats({...statsRef.current});
      playSoundEffect(1200, 'square', 0.05, 0.08); 
    }
  };

  const executePlasmidAttack = (time: number) => {
    if (statsRef.current.eve < 25 || time - lastPlasmidTimeRef.current < 800) return;
    statsRef.current.eve -= 25; lastPlasmidTimeRef.current = time;
    projectilesRef.current.push({
      id: Math.random().toString(), x: playerRef.current.x + (playerRef.current.direction * 40), y: playerRef.current.y + 30,
      vx: playerRef.current.direction * 15, vy: 0, radius: 10, type: 'bolt', damage: 45
    });
    setStats({...statsRef.current});
    playSoundEffect(800, 'sawtooth', 0.4, 0.12); 
  };

  const update = (time: number) => {
    if (gameStateRef.current === GameState.MENU || gameStateRef.current === GameState.GAMEOVER) { 
      lastTimeRef.current = 0; 
      if (drillGainRef.current) drillGainRef.current.gain.setTargetAtTime(0, audioContextRef.current?.currentTime || 0, 0.1);
      return; 
    }
    if (!lastTimeRef.current) { lastTimeRef.current = time; return; }
    const frameTime = time - lastTimeRef.current;
    const delta = Math.min(frameTime / 16.66, 2.0);
    lastTimeRef.current = time; 
    logicalTimeRef.current += frameTime;
    
    if (gameStateRef.current === GameState.AUDIO_DIARY) {
       if (drillGainRef.current) drillGainRef.current.gain.setTargetAtTime(0, audioContextRef.current?.currentTime || 0, 0.1);
       return;
    }

    const p = playerRef.current;

    // Drill Audio Update 
    if (audioContextRef.current && drillOscRef.current && drillGainRef.current) {
        const ctx = audioContextRef.current;
        const isSpinning = p.isAttacking || Math.abs(p.vx) > 0.1;
        const baseFreq = isSpinning ? (p.isAttacking ? 100 : 55) : 32;
        const volume = isSpinning ? (p.isAttacking ? 0.12 : 0.04) : 0.015;
        drillOscRef.current.frequency.setTargetAtTime(baseFreq + Math.sin(time*0.008)*3, ctx.currentTime, 0.15);
        drillGainRef.current.gain.setTargetAtTime(volume, ctx.currentTime, 0.2);
    }

    if (keysRef.current['KeyA']) { p.vx = -PLAYER_SPEED; p.direction = -1; p.walkCycle += 0.2 * delta; }
    else if (keysRef.current['KeyD']) { p.vx = PLAYER_SPEED; p.direction = 1; p.walkCycle += 0.2 * delta; }
    else { p.vx *= Math.pow(FRICTION, delta); p.walkCycle = 0; }
    if (keysRef.current['Space'] && p.grounded) { p.vy = JUMP_STRENGTH; p.grounded = false; playSoundEffect(150, 'sine', 0.2, 0.08); }

    p.vy += GRAVITY * delta; p.x += p.vx * delta; p.y += p.vy * delta;
    if (p.y + p.height > 400) { 
      if (!p.grounded && p.vy > 2) playSoundEffect(80, 'sine', 0.1, 0.1); 
      p.y = 400 - p.height; p.vy = 0; p.grounded = true; 
    }

    enemiesRef.current.forEach(e => {
      if (e.isDead) return;
      const dist = Math.abs(p.x - e.x);
      if (dist < ENEMY_AGGRO_RANGE) e.isAggroed = true;
      if (e.isAggroed) e.x += (p.x > e.x ? 1.5 : -1.5) * delta;
      if (dist < 50 && logicalTimeRef.current > p.invulnerableUntil) {
        statsRef.current.health -= 20; p.invulnerableUntil = logicalTimeRef.current + 1000;
        setStats({...statsRef.current});
        playSoundEffect(60, 'square', 0.2, 0.25); 
      }
    });

    projectilesRef.current = projectilesRef.current.filter(proj => {
      proj.x += proj.vx * delta;
      enemiesRef.current.forEach(e => {
        if (!e.isDead && Math.abs(proj.x - e.x) < 40) { 
            e.health -= proj.damage; 
            e.isDead = e.health <= 0; 
            playSoundEffect(100, 'square', 0.1, 0.08); 
        }
      });
      return Math.abs(proj.x - p.x) < 1000;
    });

    worldOffsetRef.current += (p.x - CANVAS_WIDTH * 0.45 - worldOffsetRef.current) * 0.1 * delta;

    // Nearest Interactable Logic
    let nearest: Interactable | null = null;
    let minDist = INTERACT_RANGE;

    diariesRef.current.forEach(d => {
      if (!d.collected) {
        const dist = Math.abs(p.x - d.x);
        if (dist < minDist) {
          minDist = dist;
          nearest = { type: 'diary', obj: d, dist };
        }
      }
    });

    machinesRef.current.forEach(m => {
      const dist = Math.abs(p.x - m.x);
      if (dist < minDist) {
        minDist = dist;
        nearest = { type: 'machine', obj: m, dist };
      }
    });

    nearestInteractableRef.current = nearest;

    if (nearest) {
      if (nearest.type === 'diary') {
        setInteractionMsg("AUDIO LOG DETECTED - [C] TO PLAY");
      } else {
        setInteractionMsg(`CIRCUS OF VALUES - [C] TO BUY AMMO ($20)`);
      }
    } else {
      setInteractionMsg(null);
    }

    if (statsRef.current.health <= 0) { 
      statsRef.current.health = 100; p.x = 200; 
      setStats({...statsRef.current}); 
      setShowVitaChamberMsg(true); 
      setTimeout(() => setShowVitaChamberMsg(false), 2000); 
      playSoundEffect(50, 'sawtooth', 0.8, 0.15); 
    }

    if (Math.floor(time / 12000) % 2 === 0 && Math.floor((time + frameTime) / 12000) % 2 !== 0) {
        playSoundEffect(1100, 'sine', 2.0, 0.015); 
    }
  };

  const drawBigDaddy = (ctx: CanvasRenderingContext2D, x: number, y: number, p: any, isEnemy = false, health = 100, maxHealth = 100) => {
    const time = logicalTimeRef.current;
    const direction = isEnemy ? (p.x < playerRef.current.x ? 1 : -1) : p.direction;
    const isAttacking = !isEnemy && p.isAttacking;
    
    ctx.save();
    ctx.translate(x + p.width / 2, y + p.height / 2);
    if (direction === -1) ctx.scale(-1, 1);

    ctx.fillStyle = '#2d1a0a';
    ctx.fillRect(-25, 20, 20, 15);
    ctx.fillRect(5, 20, 20, 15);

    const bodyGrad = ctx.createLinearGradient(0, -20, 0, 20);
    bodyGrad.addColorStop(0, '#506e6e'); bodyGrad.addColorStop(0.5, '#2f4f4f'); bodyGrad.addColorStop(1, '#1a2e2e');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath(); ctx.roundRect(-30, -15, 60, 40, 10); ctx.fill();
    ctx.strokeStyle = '#1e3030'; ctx.lineWidth = 2; ctx.stroke();

    const helmGrad = ctx.createRadialGradient(0, -30, 5, 0, -30, 35);
    helmGrad.addColorStop(0, '#b8860b'); helmGrad.addColorStop(1, '#664a06');
    ctx.fillStyle = helmGrad;
    ctx.beginPath(); ctx.arc(0, -35, 30, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3d2b04'; ctx.stroke();

    const portholeColor = isEnemy ? (isEnemy && p.isAggroed ? '#ff0000' : '#ffff00') : '#ffff00';
    ctx.fillStyle = portholeColor;
    ctx.shadowBlur = 10; ctx.shadowColor = portholeColor;
    for(let i=0; i<8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        ctx.beginPath(); ctx.arc(Math.cos(ang)*18, -35 + Math.sin(ang)*18, 4, 0, Math.PI*2); ctx.fill();
    }
    ctx.shadowBlur = 0;

    ctx.strokeStyle = '#3d2b04'; ctx.lineWidth = 1.5;
    for(let i=0; i<4; i++) {
        ctx.beginPath(); ctx.arc(0, -35, 30 + i*2, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(-35, -35); ctx.lineTo(35, -35); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -70); ctx.lineTo(0, 0); ctx.stroke();

    ctx.save();
    ctx.translate(28, 10);
    const spinSpeed = isAttacking ? 2.5 : 0.4;
    const spin = (time * spinSpeed) % (Math.PI * 2);
    ctx.fillStyle = '#3d2b04';
    ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(55, 0); ctx.lineTo(0, 20); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 2;
    for(let i=0; i<3; i++) {
        const spiralAng = spin + (i/3) * Math.PI * 2;
        const offset = Math.sin(spiralAng) * 15;
        ctx.beginPath(); 
        ctx.moveTo(0, offset); 
        ctx.bezierCurveTo(20, offset + 15, 40, offset - 15, 55, 0); 
        ctx.stroke();
    }
    ctx.restore();

    if (isEnemy) {
        ctx.fillStyle = '#000'; ctx.fillRect(-30, -75, 60, 6);
        ctx.fillStyle = '#ff0000'; ctx.fillRect(-30, -75, (health/maxHealth)*60, 6);
    }
    ctx.restore();
  };

  const drawSplicer = (ctx: CanvasRenderingContext2D, e: EnhancedEnemy, offset: number) => {
    ctx.save();
    ctx.translate(e.x - offset + 16, e.y + 24);
    if (e.velocity.x > 0) ctx.scale(-1, 1);
    ctx.fillStyle = '#1e1b4b'; ctx.fillRect(-10, -5, 20, 30);
    ctx.fillStyle = '#fef3c7'; ctx.beginPath(); ctx.arc(0, -15, 10, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, -15, 11, 8, 0, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  };

  const drawDiary = (ctx: CanvasRenderingContext2D, diary: WorldDiary, offset: number) => {
    const dx = diary.x - offset;
    if (diary.collected || dx < -50 || dx > CANVAS_WIDTH + 50) return;
    const bounce = Math.sin(logicalTimeRef.current * 0.005) * 5;
    ctx.save();
    ctx.translate(dx, 360 + bounce);
    ctx.fillStyle = '#b8860b';
    ctx.fillRect(-12, -8, 24, 16);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1;
    ctx.strokeRect(-12, -8, 24, 16);
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.arc(-6, 0, 4, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(6, 0, 4, 0, Math.PI*2); ctx.fill();
    ctx.shadowBlur = 10; ctx.shadowColor = '#f59e0b';
    ctx.strokeStyle = '#f59e0b';
    ctx.strokeRect(-14, -10, 28, 20);
    ctx.restore();
  };

  const draw = () => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const offset = worldOffsetRef.current;
    const time = logicalTimeRef.current;

    const water = ctx.createLinearGradient(0, 0, 0, 400);
    water.addColorStop(0, '#042f2e'); water.addColorStop(0.7, '#064e3b'); water.addColorStop(1, '#022c22');
    ctx.fillStyle = water; ctx.fillRect(0, 0, CANVAS_WIDTH, 400);

    kelpRef.current.forEach(k => {
      const kx = (k.x - offset * 0.3) % (LEVEL_END_X + 100);
      const sway = Math.sin(time * k.speed) * 10;
      ctx.strokeStyle = '#065f46'; ctx.lineWidth = k.w; ctx.globalAlpha = 0.3;
      ctx.beginPath(); ctx.moveTo(kx, 400); ctx.quadraticCurveTo(kx + sway, 400 - k.h/2, kx, 400 - k.h); ctx.stroke();
      ctx.globalAlpha = 1.0;
    });

    for(let i=0; i<15; i++) {
        const fx = (i * 400) - (offset % 400);
        ctx.strokeStyle = '#451a03'; ctx.lineWidth = 20;
        ctx.beginPath(); ctx.arc(fx, 400, 400, Math.PI, 0); ctx.stroke();
        ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(fx, 400, 405, Math.PI, 0); ctx.stroke();
    }

    ctx.fillStyle = '#022c22'; ctx.fillRect(0, 400, CANVAS_WIDTH, 100);
    ctx.strokeStyle = '#064e3b'; ctx.lineWidth = 1;
    for(let i=0; i<10; i++) {
        const ty = 400 + i*10; ctx.beginPath(); ctx.moveTo(0, ty); ctx.lineTo(CANVAS_WIDTH, ty); ctx.stroke();
    }

    machinesRef.current.forEach(m => {
        const mx = m.x - offset;
        ctx.fillStyle = '#7c2d12'; ctx.fillRect(mx - 30, 280, 60, 120);
        ctx.strokeStyle = '#f59e0b'; ctx.strokeRect(mx - 30, 280, 60, 120);
    });

    diariesRef.current.forEach(d => drawDiary(ctx, d, offset));

    enemiesRef.current.forEach(e => {
      if (e.isDead) return;
      if (e.type === 'BigDaddy') drawBigDaddy(ctx, e.x - offset, e.y, e, true, e.health, e.maxHealth);
      else drawSplicer(ctx, e, offset);
    });

    drawBigDaddy(ctx, playerRef.current.x - offset, playerRef.current.y, playerRef.current);

    projectilesRef.current.forEach(p => {
        ctx.fillStyle = '#60a5fa'; ctx.shadowBlur = 15; ctx.shadowColor = '#60a5fa';
        ctx.beginPath(); ctx.arc(p.x - offset, p.y, p.radius, 0, Math.PI*2); ctx.fill();
        ctx.shadowBlur = 0;
    });

    // Draw interaction indicator
    if (nearestInteractableRef.current) {
      const target = nearestInteractableRef.current;
      let tx = 0;
      let ty = 300;
      if (target.type === 'diary') tx = target.obj.x - offset;
      else tx = target.obj.x - offset;

      ctx.save();
      ctx.translate(tx, ty + Math.sin(time*0.005)*10);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.8)';
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#f59e0b';
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#000';
      ctx.font = 'bold 16px "Cinzel"';
      ctx.textAlign = 'center';
      ctx.fillText('C', 0, 6);
      ctx.restore();
    }
  };

  const gameLoop = useCallback((time: number) => { update(time); draw(); requestAnimationFrame(gameLoop); }, []);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown); window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('mousedown', handleMouseDown);
    const animId = requestAnimationFrame(gameLoop);
    return () => { 
      window.removeEventListener('keydown', handleKeyDown); 
      window.removeEventListener('keyup', handleKeyUp); 
      window.removeEventListener('mousedown', handleMouseDown); 
      cancelAnimationFrame(animId); 
    };
  }, [gameLoop]);

  return (
    <div className="relative w-full h-screen bg-slate-950 flex items-center justify-center overflow-hidden">
      <div className="absolute inset-0 water-overlay" />
      <div className="absolute inset-0 scanlines" />
      <div className="absolute inset-0 vignette" />
      <div className="relative border-4 border-amber-900 shadow-[0_0_50px_rgba(180,83,9,0.3)] rounded-sm overflow-hidden bg-black z-30">
        <canvas ref={canvasRef} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} className="cursor-crosshair" />
        
        {(gameState === GameState.PLAYING || gameState === GameState.AUDIO_DIARY) && <HUD stats={stats} />}
        
        {interactionMsg && (
          <div className="absolute bottom-40 left-1/2 -translate-x-1/2 art-deco-font text-amber-500 font-bold text-lg px-8 py-3 bg-black/90 border-2 border-amber-900 animate-pulse rounded-sm z-50 shadow-[0_0_20px_rgba(0,0,0,1)]">
            {interactionMsg}
          </div>
        )}

        {currentDiary && (
          <AudioDiaryPlayer 
            diary={currentDiary} 
            isVisible={gameState === GameState.AUDIO_DIARY}
            onClose={() => { stopAudio(); setGameState(GameState.PLAYING); }} 
          />
        )}

        {isLoadingLore && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50 z-[60]">
             <div className="art-deco-font text-amber-500 text-2xl animate-pulse">CONNECTING TO RADIO NETWORK...</div>
          </div>
        )}

        {gameState === GameState.MENU && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/95 z-50">
             <h1 className="text-7xl text-amber-500 art-deco-font font-bold mb-2 uppercase tracking-tighter">SUB-LEVEL DELTA</h1>
             <p className="text-amber-700 vintage-font italic mb-12 text-2xl tracking-[0.2em]">The Ocean Still Calls</p>
             <div className="text-amber-600 vintage-font text-sm mb-4 animate-pulse uppercase tracking-[0.1em]">Click to Wake Up</div>
             <button onClick={() => { initLevel(); setGameState(GameState.PLAYING); }} className="px-16 py-5 bg-amber-950/20 hover:bg-amber-800 text-amber-500 art-deco-font font-bold border-2 border-amber-700 transition-all uppercase tracking-widest text-xl">WAKE UP, MR. BUBBLES</button>
          </div>
        )}

        {showVitaChamberMsg && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[100] pointer-events-none bg-amber-950/95 border-4 border-amber-600 p-10 rounded shadow-[0_0_100px_rgba(245,158,11,0.5)]">
              <h2 className="art-deco-font text-amber-500 text-5xl font-bold text-center tracking-widest mb-2">VITA-CHAMBER</h2>
              <p className="vintage-font text-amber-100 text-2xl italic text-center uppercase tracking-[0.3em]">RECONSTITUTED</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default App;
