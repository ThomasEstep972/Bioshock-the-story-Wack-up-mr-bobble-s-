
export enum GameState {
  MENU,
  PLAYING,
  AUDIO_DIARY,
  GAMEOVER,
  VICTORY
}

export enum PlasmidType {
  ELECTRO_BOLT = 'Electro-Bolt',
  INCINERATE = 'Incinerate',
  TELEKINESIS = 'Telekinesis'
}

export enum WeaponType {
  DRILL = 'Drill',
  PISTOL = 'Pistol'
}

export interface PlayerStats {
  health: number;
  maxHealth: number;
  eve: number;
  maxEve: number;
  stamina: number;
  maxStamina: number;
  money: number;
  ammo: number;
  maxAmmo: number;
  healthKits: number;
  maxHealthKits: number;
  eveHypos: number;
  maxEveHypos: number;
  currentPlasmid: PlasmidType;
  currentWeapon: WeaponType;
}

export interface Enemy {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  health: number;
  maxHealth: number;
  type: 'Splicer' | 'SecurityBot' | 'BigDaddy' | 'Turret' | 'Camera';
  velocity: { x: number; y: number };
  isDead: boolean;
  isHacked?: boolean;
  isAggroed?: boolean;
}

export interface Projectile {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  type: 'bolt' | 'fire' | 'bullet' | 'object';
  damage: number;
}

export interface AudioDiary {
  title: string;
  speaker: string;
  content: string;
}

export interface Machine {
  x: number;
  type: 'Vending' | 'VitaChamber' | 'GeneBank';
  id: string;
}

export interface Hazard {
  x: number;
  y: number;
  width: number;
  type: 'Water' | 'Oil';
}
