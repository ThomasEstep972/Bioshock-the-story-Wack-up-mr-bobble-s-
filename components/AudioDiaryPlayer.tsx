
import React from 'react';
import { AudioDiary } from '../types';

interface AudioDiaryPlayerProps {
  diary: AudioDiary;
  isVisible: boolean;
  onClose: () => void;
}

const AudioDiaryPlayer: React.FC<AudioDiaryPlayerProps> = ({ diary, isVisible, onClose }) => {
  if (!isVisible) return null;

  return (
    <div className="absolute bottom-24 left-6 w-96 flex flex-col z-40 pointer-events-none">
      <div className="bg-[#1a1a1a]/90 border-4 border-amber-700 p-6 relative rounded-sm shadow-2xl pointer-events-auto backdrop-blur-sm animate-slide-up">
        <div className="absolute -top-4 left-6 bg-amber-700 px-3 py-1 art-deco-font text-white font-bold text-xs uppercase shadow-md">
          Incoming Signal
        </div>
        
        <div className="flex flex-col gap-4">
          <div className="flex justify-between items-start border-b border-amber-900 pb-2">
            <div>
              <h2 className="vintage-font text-lg text-amber-500 italic leading-tight">"{diary.title}"</h2>
              <span className="text-amber-800 font-bold art-deco-font text-[10px] uppercase tracking-wider">{diary.speaker}</span>
            </div>
            <button 
              onClick={onClose}
              className="text-amber-900 hover:text-amber-500 transition-colors"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>

          <div className="text-gray-300 font-serif text-sm leading-relaxed italic max-h-32 overflow-y-auto scrollbar-thin scrollbar-thumb-amber-900 pr-2">
            "{diary.content}"
          </div>

          <div className="flex justify-between items-center bg-black/40 p-2 rounded-sm">
            <div className="flex items-center gap-1">
              {[...Array(8)].map((_, i) => (
                <div 
                  key={i} 
                  className="w-1 bg-amber-600 rounded-full" 
                  style={{ 
                    height: `${6 + Math.random() * 15}px`,
                    animation: `shimmer 0.4s infinite alternate ${i * 0.04}s`
                  }}
                ></div>
              ))}
            </div>
            <div className="flex items-center gap-2 text-amber-600 text-[10px] art-deco-font animate-pulse">
              <i className="fa-solid fa-volume-high"></i>
              PLAYING
            </div>
          </div>
        </div>
      </div>
      
      <style>{`
        @keyframes slide-up {
          from { transform: translateY(20px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        .animate-slide-up {
          animation: slide-up 0.3s ease-out;
        }
      `}</style>
    </div>
  );
};

export default AudioDiaryPlayer;
