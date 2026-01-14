
import React from 'react';
import { PlayerStats, PlasmidType, WeaponType } from '../types';

interface HUDProps {
  stats: PlayerStats;
}

const HUD: React.FC<HUDProps> = ({ stats }) => {
  const healthPercent = (stats.health / stats.maxHealth) * 100;
  const evePercent = (stats.eve / stats.maxEve) * 100;
  const staminaPercent = (stats.stamina / stats.maxStamina) * 100;

  return (
    <div className="absolute top-0 left-0 w-full p-6 flex justify-between items-start pointer-events-none z-10">
      <div className="flex flex-col gap-2">
        {/* Health Bar */}
        <div className="w-80 h-10 bg-black/60 border-2 border-amber-900 overflow-hidden relative rounded-r-xl shadow-lg flex items-center">
          <div 
            className="h-full bg-red-700 transition-all duration-300 shadow-[inset_0_0_20px_rgba(0,0,0,0.8)]"
            style={{ width: `${healthPercent}%` }}
          />
          <div className="absolute right-4 flex gap-1">
             {[...Array(stats.maxHealthKits)].map((_, i) => (
               <div key={i} className={`w-3 h-5 border border-red-900 ${i < stats.healthKits ? 'bg-red-500 shadow-[0_0_5px_red]' : 'bg-black/40'}`}></div>
             ))}
             <span className="text-[10px] text-white font-bold ml-1">[R]</span>
          </div>
          <span className="absolute inset-0 flex items-center px-4 text-white font-bold text-xs uppercase tracking-widest art-deco-font drop-shadow-md">
            Vitality
          </span>
        </div>

        {/* EVE Bar */}
        <div className="w-64 h-7 bg-black/60 border-2 border-amber-900 overflow-hidden relative rounded-r-xl shadow-lg flex items-center">
          <div 
            className="h-full bg-blue-600 transition-all duration-300 shadow-[inset_0_0_20px_rgba(0,0,0,0.8)]"
            style={{ width: `${evePercent}%` }}
          />
          <div className="absolute right-3 flex gap-1">
             {[...Array(stats.maxEveHypos)].map((_, i) => (
               <div key={i} className={`w-2 h-4 border border-blue-900 ${i < stats.eveHypos ? 'bg-blue-400 shadow-[0_0_5px_cyan]' : 'bg-black/40'}`}></div>
             ))}
             <span className="text-[8px] text-white font-bold ml-1">[F]</span>
          </div>
          <span className="absolute inset-0 flex items-center px-4 text-white font-bold text-[9px] uppercase tracking-widest art-deco-font drop-shadow-md">
            EVE
          </span>
        </div>

        {/* Stamina Bar */}
        <div className="w-48 h-4 bg-black/60 border-2 border-amber-900 overflow-hidden relative rounded-r-xl shadow-lg">
          <div 
            className="h-full bg-yellow-600 transition-all duration-300 shadow-[inset_0_0_15px_rgba(0,0,0,0.6)]"
            style={{ width: `${staminaPercent}%` }}
          />
        </div>
      </div>

      <div className="flex flex-col items-end gap-3">
        <div className="flex gap-4">
           <div className="bg-black/70 border-2 border-amber-600 px-5 py-2 text-amber-400 font-bold art-deco-font rounded-xl flex items-center gap-3 shadow-lg">
            <i className="fa-solid fa-coins text-amber-500"></i>
            <span className="text-lg">${stats.money}</span>
          </div>
          
          <div className="bg-black/70 border-2 border-slate-500 px-5 py-2 text-slate-200 font-bold art-deco-font rounded-xl flex items-center gap-3 shadow-lg">
            <i className="fa-solid fa-gun text-slate-400"></i>
            <span className="text-lg">{stats.ammo} / {stats.maxAmmo}</span>
          </div>
        </div>

        <div className="flex flex-col gap-2 items-end">
          <div className="bg-black/70 border-2 border-blue-600 px-5 py-2 text-blue-300 font-bold art-deco-font rounded-xl flex items-center gap-3 shadow-lg min-w-[200px] justify-end">
            <span className="text-[10px] opacity-80 uppercase tracking-tighter">[E] to use / [Q] switch</span>
            <span className="text-sm font-bold uppercase">{stats.currentPlasmid}</span>
            <i className={`fa-solid ${stats.currentPlasmid === PlasmidType.ELECTRO_BOLT ? 'fa-bolt' : stats.currentPlasmid === PlasmidType.INCINERATE ? 'fa-fire-flame-curved' : 'fa-hand'}`}></i>
          </div>
          
          <div className="bg-black/70 border-2 border-amber-800 px-5 py-2 text-amber-500 font-bold art-deco-font rounded-xl flex items-center gap-3 shadow-lg min-w-[200px] justify-end">
            <span className="text-[10px] opacity-80 uppercase tracking-tighter">[1/2] switch</span>
            <span className="text-sm font-bold uppercase">{stats.currentWeapon}</span>
            <i className={`fa-solid ${stats.currentWeapon === WeaponType.DRILL ? 'fa-screwdriver-wrench' : 'fa-crosshairs'}`}></i>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HUD;
