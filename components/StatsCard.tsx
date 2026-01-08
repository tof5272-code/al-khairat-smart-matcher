import React from 'react';

interface StatsCardProps {
  title: string;
  value: number;
  icon: React.ReactNode;
  colorClass: string; 
}

const StatsCard: React.FC<StatsCardProps> = ({ title, value, icon, colorClass }) => {
  const colorName = colorClass.replace('bg-', '').replace('-500', '');

  return (
    <div className="relative overflow-hidden bg-white rounded-2xl p-6 border border-slate-100 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.05)] hover:shadow-[0_10px_30px_-10px_rgba(0,0,0,0.1)] transition-all duration-300 group">
      
      {/* Background decoration */}
      <div className={`absolute top-0 right-0 w-24 h-24 bg-${colorName}-50 rounded-bl-[80px] -mr-4 -mt-4 transition-transform group-hover:scale-110 duration-500`}></div>

      <div className="relative z-10 flex flex-col h-full justify-between">
        <div className="flex justify-between items-start mb-4">
          <div className={`p-3 rounded-xl bg-white shadow-sm border border-${colorName}-100 text-${colorName}-600`}>
             {React.cloneElement(icon as React.ReactElement<any>, { size: 22 })}
          </div>
        </div>

        <div>
          <h3 className="text-3xl font-black text-slate-800 tabular-nums tracking-tight mb-1">
            {value.toLocaleString('en-US')}
          </h3>
          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
            {title}
          </p>
        </div>
      </div>
      
      {/* Bottom accent line */}
      <div className={`absolute bottom-0 left-0 right-0 h-1 bg-${colorName}-500 transform scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left`}></div>
    </div>
  );
};

export default StatsCard;