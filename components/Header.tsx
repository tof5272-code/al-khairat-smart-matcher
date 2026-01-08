import React from 'react';
import { Layers, Zap, Database, Cpu, Sparkles, User } from 'lucide-react';

const Header: React.FC = () => {
  return (
    <header className="bg-white/80 backdrop-blur-2xl border-b border-slate-200/60 sticky top-0 z-50 shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)]">
      <div className="container mx-auto px-4 sm:px-6 py-3">
        <div className="flex flex-col md:flex-row justify-between items-center gap-4 md:gap-0">
          
          {/* Brand Section */}
          <div className="flex items-center gap-4">
            {/* Logo Icon */}
            <div className="relative group cursor-default">
              <div className="absolute -inset-2 bg-gradient-to-tr from-amber-500 to-orange-600 rounded-full blur opacity-20 group-hover:opacity-40 transition duration-500"></div>
              <div className="relative w-12 h-12 bg-slate-900 rounded-2xl flex items-center justify-center text-white shadow-xl shadow-slate-900/20 ring-4 ring-white">
                <Zap className="w-6 h-6 text-amber-400 fill-amber-400 absolute z-10" />
                <Database className="w-6 h-6 text-slate-700 opacity-50 absolute" />
              </div>
            </div>
            
            <div className="flex flex-col">
              <h1 className="text-lg md:text-xl font-black text-slate-900 tracking-tight font-tajawal leading-none mb-1 flex items-center gap-2">
                نظام المطابقة الذكي
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-bold border border-indigo-100">
                  v2.0
                </span>
              </h1>
              <span className="text-xs md:text-sm font-bold text-transparent bg-clip-text bg-gradient-to-l from-slate-500 to-slate-800 tracking-wide">
                محطة كهرباء الخيرات الغازية
              </span>
            </div>
          </div>

          {/* Right Side Info (Left in RTL) */}
          <div className="flex items-center gap-3 md:gap-6 w-full md:w-auto justify-between md:justify-end">
             
             {/* Gemini Status Badge */}
             <div className="flex items-center gap-2 pl-0 md:pl-6 md:border-l border-slate-200">
                <div className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                </div>
                <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-slate-400 leading-none uppercase tracking-wider">Model Status</span>
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1">
                        Gemini 3.0 Flash <Sparkles size={10} className="text-amber-500" />
                    </span>
                </div>
             </div>

             {/* Designer Credit */}
             <div className="flex items-center gap-3 bg-slate-50 hover:bg-white hover:shadow-md border border-slate-100 pr-1 pl-4 py-1 rounded-full transition-all duration-300 group cursor-default">
                 <div className="flex flex-col items-end">
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider leading-tight group-hover:text-indigo-500 transition-colors">تطوير وتصميم</span>
                    <span className="text-xs font-black text-slate-800 leading-tight">مناف عباس</span>
                 </div>
                 <div className="relative">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 p-[2px] shadow-sm">
                        <div className="w-full h-full rounded-full bg-indigo-100 flex items-center justify-center border-2 border-white">
                           <User size={16} className="text-indigo-600" />
                        </div>
                    </div>
                    <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-blue-500 border-2 border-white rounded-full"></div>
                 </div>
             </div>

          </div>

        </div>
      </div>
    </header>
  );
};

export default Header;