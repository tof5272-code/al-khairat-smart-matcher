import React, { useState, useMemo, useEffect } from 'react';
import { 
  CheckCircle2, XCircle, AlertCircle, Wand2, Download, Search, RefreshCw, 
  FileSpreadsheet, Settings2, ChevronRight, ChevronLeft, ArrowUpDown, 
  ArrowUp, ArrowDown, Sparkles, AlertTriangle, UploadCloud, FileCheck, 
  Trash2, Cpu, BarChart3, GripHorizontal, ChevronDown, Bot, BrainCircuit,
  Maximize2, Split, Fingerprint, Calculator, Database, FileText, Banknote, AlignLeft,
  Gauge, Info
} from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import Header from './components/Header';
import StatsCard from './components/StatsCard';
import { parseExcel, exportToExcel } from './utils/csvParser';
import { findSmartMatches } from './services/geminiService';
import { FileData, MatchResult, MatchStatus, DataRow } from './types';

// Types
type SortKey = 'status' | 'key' | 'val1' | 'val2' | 'aiConfidence' | 'diff';
type SortDirection = 'asc' | 'desc';

interface SortConfig {
  key: SortKey | null;
  direction: SortDirection;
}

// Helper to safely parse numbers from strings like "1,000" or "1000.00"
const parseNumber = (val: string | number | undefined): number => {
  if (!val) return 0;
  const str = String(val).replace(/,/g, '').trim(); 
  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
};

// Safe limit for free tier (approximate daily usage comfort zone)
const DAILY_TOKEN_LIMIT = 1000000; 

function App() {
  // --- State Management ---
  const [file1, setFile1] = useState<FileData | null>(null);
  const [file2, setFile2] = useState<FileData | null>(null);
  const [keyColumn, setKeyColumn] = useState<string>('الاسم');
  const [valueColumn, setValueColumn] = useState<string>('الراتب الاسمي');
  const [results, setResults] = useState<MatchResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [aiProcessing, setAiProcessing] = useState(false);
  const [tokenUsage, setTokenUsage] = useState<number>(0);
  
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [isDragging1, setIsDragging1] = useState(false);
  const [isDragging2, setIsDragging2] = useState(false);
  
  const [filter, setFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [sortConfig, setSortConfig] = useState<SortConfig>({ key: null, direction: 'asc' });
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 50;

  // --- Effects ---
  useEffect(() => {
    setCurrentPage(1);
    setExpandedRows(new Set());
  }, [filter, results, searchTerm]);

  // --- Logic Helpers ---
  const processFile = async (file: File, fileNum: 1 | 2) => {
    try {
      const data = await parseExcel(file);
      if (fileNum === 1) setFile1(data);
      else setFile2(data);
      
      // Auto-detect columns (simple heuristic)
      if (data.headers.includes('الاسم')) setKeyColumn('الاسم');
      if (data.headers.includes('الراتب الاسمي')) setValueColumn('الراتب الاسمي');
      
    } catch (err) {
      alert("خطأ في قراءة الملف.");
      console.error(err);
    }
  };

  // Drag & Drop Handlers
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, fileNum: 1 | 2) => {
    e.preventDefault();
    e.stopPropagation();
    if (fileNum === 1) setIsDragging1(true);
    else setIsDragging2(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>, fileNum: 1 | 2) => {
    e.preventDefault();
    e.stopPropagation();
    if (fileNum === 1) setIsDragging1(false);
    else setIsDragging2(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>, fileNum: 1 | 2) => {
    e.preventDefault();
    e.stopPropagation();
    if (fileNum === 1) setIsDragging1(false);
    else setIsDragging2(false);

    const file = e.dataTransfer.files?.[0];
    if (file) {
      if (!file.name.match(/\.(xlsx|xls|csv)$/)) {
        alert("يرجى رفع ملف إكسل (xlsx, xls, csv) فقط");
        return;
      }
      await processFile(file, fileNum);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, fileNum: 1 | 2) => {
    const file = e.target.files?.[0];
    if (file) await processFile(file, fileNum);
    e.target.value = ''; // Reset input
  };

  const clearFile = (fileNum: 1 | 2) => {
    if (fileNum === 1) setFile1(null);
    else setFile2(null);
    setResults([]); // Clear results as they are no longer valid
    setTokenUsage(0);
  };

  const performMatching = () => {
    if (!file1 || !file2) return;
    setIsProcessing(true);

    setTimeout(() => {
      const map2 = new Map<string, DataRow>(
        file2.data.map(row => [String(row[keyColumn]).trim(), row] as [string, DataRow])
      );
      const newResults: MatchResult[] = [];
      const processedKeysIn2 = new Set<string>();

      file1.data.forEach(row1 => {
        const key = String(row1[keyColumn]).trim();
        const row2 = map2.get(key);

        if (row2) {
          processedKeysIn2.add(key);
          const val1Raw = row1[valueColumn];
          const val2Raw = row2[valueColumn];
          
          const val1Str = String(val1Raw || '').trim();
          const val2Str = String(val2Raw || '').trim();
          
          if (val1Str === val2Str) {
            newResults.push({ key, row1, row2, status: MatchStatus.MATCH });
          } else {
            newResults.push({ key, row1, row2, status: MatchStatus.VALUE_MISMATCH, discrepancyColumn: valueColumn });
          }
        } else {
          newResults.push({ key, row1, status: MatchStatus.MISSING_IN_FILE_2 });
        }
      });

      file2.data.forEach(row2 => {
        const key = String(row2[keyColumn]).trim();
        if (!processedKeysIn2.has(key)) {
          newResults.push({ key, row2, status: MatchStatus.MISSING_IN_FILE_1 });
        }
      });

      setResults(newResults);
      setIsProcessing(false);
      setTokenUsage(0);
    }, 600);
  };

  const performAIMatching = async () => {
    if (results.length === 0) return;
    setAiProcessing(true);
    setTokenUsage(0); // Reset for new run

    // Prepare lists: Source (Missing in File 2) vs Target Candidates (Missing in File 1)
    const missingIn2 = results.filter(r => r.status === MatchStatus.MISSING_IN_FILE_2).map(r => r.row1!);
    const missingIn1 = results.filter(r => r.status === MatchStatus.MISSING_IN_FILE_1).map(r => r.row2!);

    if (missingIn2.length > 0 && missingIn1.length > 0) {
      try {
        const matches = await findSmartMatches(
          missingIn2, 
          missingIn1, 
          keyColumn, 
          (tokens) => setTokenUsage(prev => prev + tokens)
        );
        
        if (matches.length > 0) {
          setResults(prev => {
            const next = [...prev];
            matches.forEach(m => {
              const idx1 = next.findIndex(r => r && r.key === m.original && r.status === MatchStatus.MISSING_IN_FILE_2);
              const idx2 = next.findIndex(r => r && r.key === m.match && r.status === MatchStatus.MISSING_IN_FILE_1);
              
              if (idx1 !== -1 && idx2 !== -1) {
                const row1 = next[idx1].row1;
                const row2 = next[idx2].row2;
                
                next[idx1] = {
                  key: m.original,
                  row1,
                  row2,
                  status: MatchStatus.AI_MATCH,
                  aiConfidence: m.confidence,
                  aiReasoning: m.reason,
                  // @ts-ignore
                  matchType: m.matchType 
                };
                (next as any)[idx2] = null; 
              }
            });
            return next.filter(Boolean);
          });
          
          alert(`✅ تم الانتهاء! \n\nتم العثور على ${matches.length} تطابق ذكي.`);
        } else {
          alert("⚠️ اكتمل البحث دون نتائج.\n\nلم يجد الذكاء الاصطناعي أي تطابقات مؤكدة.\nقد تكون الاختلافات بين الأسماء كبيرة جداً.");
        }
      } catch (e: any) {
        console.error(e);
        // Show the actual error message from the service
        alert("❌ حدث خطأ أثناء المعالجة الذكية:\n" + (e.message || "خطأ غير معروف"));
      }
    } else {
      alert("لا توجد بيانات مفقودة متبادلة تتطلب معالجة ذكية.");
    }
    setAiProcessing(false);
  };

  // --- Memos ---
  const stats = useMemo(() => {
    const match = results.filter(r => r.status === MatchStatus.MATCH).length;
    const mismatch = results.filter(r => r.status === MatchStatus.VALUE_MISMATCH).length;
    const missing1 = results.filter(r => r.status === MatchStatus.MISSING_IN_FILE_1).length;
    const missing2 = results.filter(r => r.status === MatchStatus.MISSING_IN_FILE_2).length;
    const aiMatch = results.filter(r => r.status === MatchStatus.AI_MATCH).length;

    const totalDiff = results.reduce((sum, r) => {
      if ((r.status === MatchStatus.VALUE_MISMATCH || r.status === MatchStatus.AI_MATCH) && r.row1 && r.row2) {
        const v1 = parseNumber(r.row1[valueColumn]);
        const v2 = parseNumber(r.row2[valueColumn]);
        return sum + (v1 - v2);
      }
      return sum;
    }, 0);

    return { match, mismatch, missing1, missing2, aiMatch, totalDiff };
  }, [results, valueColumn]);

  const processedResults = useMemo(() => {
    let data = [...results];
    if (filter !== 'ALL') data = data.filter(r => r.status === filter);
    if (searchTerm.trim() !== '') {
      const lowerTerm = searchTerm.toLowerCase();
      data = data.filter(r => 
        r.key.toLowerCase().includes(lowerTerm) ||
        (r.row1 && String(r.row1[valueColumn] || '').toLowerCase().includes(lowerTerm)) ||
        (r.row2 && String(r.row2[valueColumn] || '').toLowerCase().includes(lowerTerm)) ||
        (r.aiReasoning && r.aiReasoning.toLowerCase().includes(lowerTerm))
      );
    }
    if (sortConfig.key) {
      data.sort((a, b) => {
        let aValue: any = '';
        let bValue: any = '';
        
        if (sortConfig.key === 'diff') {
          const a1 = parseNumber(a.row1?.[valueColumn]);
          const a2 = parseNumber(a.row2?.[valueColumn]);
          const diffA = (a.row1 && a.row2) ? a1 - a2 : -999999999; 

          const b1 = parseNumber(b.row1?.[valueColumn]);
          const b2 = parseNumber(b.row2?.[valueColumn]);
          const diffB = (b.row1 && b.row2) ? b1 - b2 : -999999999;

          return sortConfig.direction === 'asc' ? diffA - diffB : diffB - diffA;
        }

        switch (sortConfig.key) {
          case 'status': aValue = a.status; bValue = b.status; break;
          case 'key': aValue = a.key; bValue = b.key; break;
          case 'val1': aValue = a.row1 ? a.row1[valueColumn] : ''; bValue = b.row1 ? b.row1[valueColumn] : ''; break;
          case 'val2': aValue = a.row2 ? a.row2[valueColumn] : ''; bValue = b.row2 ? b.row2[valueColumn] : ''; break;
          case 'aiConfidence': aValue = a.aiConfidence || 0; bValue = b.aiConfidence || 0; break;
        }
        
        const aNum = parseNumber(aValue);
        const bNum = parseNumber(bValue);
        const isNumeric = !isNaN(parseFloat(String(aValue))) && !isNaN(parseFloat(String(bValue))) && String(aValue).trim() !== '';

        if (isNumeric) {
             return sortConfig.direction === 'asc' ? aNum - bNum : bNum - aNum;
        }
        
        return sortConfig.direction === 'asc' 
          ? String(aValue || '').localeCompare(String(bValue || ''), 'ar') 
          : String(bValue || '').localeCompare(String(aValue || ''), 'ar');
      });
    }
    return data;
  }, [results, filter, searchTerm, sortConfig, valueColumn]);

  const totalPages = Math.ceil(processedResults.length / ITEMS_PER_PAGE);
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return processedResults.slice(start, start + ITEMS_PER_PAGE);
  }, [processedResults, currentPage]);

  // --- Render Helpers ---
  const handleSort = (key: SortKey) => {
    setSortConfig(current => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  const SortIcon = ({ colKey }: { colKey: SortKey }) => {
    if (sortConfig.key !== colKey) return <ArrowUpDown size={14} className="text-slate-500 opacity-40" />;
    return sortConfig.direction === 'asc' ? <ArrowUp size={14} className="text-white" /> : <ArrowDown size={14} className="text-white" />;
  };

  const getMatchTypeBadge = (type: string) => {
    const map: Record<string, string> = {
      'Phonetic': 'تطابق صوتي',
      'Reordered': 'إعادة ترتيب',
      'Partial': 'تطابق جزئي',
      'Typo': 'خطأ إملائي',
      'Normalized Exact': 'تسوية ذكية',
      'Compound Spacing': 'مسافات مركبة'
    };
    return map[type] || type;
  };

  // Helper for Token Progress Bar
  const TokenProgressBar = () => {
    const percentage = Math.min((tokenUsage / DAILY_TOKEN_LIMIT) * 100, 100);
    let color = "bg-emerald-500";
    if (percentage > 50) color = "bg-amber-500";
    if (percentage > 90) color = "bg-rose-500";

    return (
      <div className="w-full">
         <div className="flex justify-between items-center mb-1.5">
            <div className="flex items-center gap-1.5">
              <Gauge size={14} className="text-indigo-200" />
              <span className="text-xs font-bold text-indigo-100">عداد التوكن (Quota)</span>
            </div>
            <span className="text-[10px] font-bold text-indigo-200 bg-indigo-900/50 px-2 py-0.5 rounded-full border border-indigo-500/30">
               {percentage.toFixed(1)}% من حد الأمان
            </span>
         </div>
         <div className="h-3 w-full bg-slate-900/40 rounded-full overflow-hidden border border-white/10 backdrop-blur-sm">
            <div 
              style={{ width: `${percentage}%` }} 
              className={`h-full ${color} transition-all duration-500 relative`}
            >
               {/* Shimmer effect */}
               <div className="absolute inset-0 bg-white/20 animate-[shimmer_2s_infinite]"></div>
            </div>
         </div>
         <div className="flex justify-between mt-1 text-[10px] text-indigo-300 font-medium px-0.5">
            <span>{tokenUsage.toLocaleString()} مستخدم</span>
            <span>{DAILY_TOKEN_LIMIT.toLocaleString()} (الحد اليومي المقترح)</span>
         </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50/50 font-tajawal text-slate-900 pb-32">
      <Header />
      
      {/* --- AI Loading Overlay --- */}
      {aiProcessing && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-md transition-all duration-500">
           <div className="bg-white rounded-3xl shadow-2xl p-8 max-w-sm w-full mx-4 flex flex-col items-center text-center animate-in zoom-in-95 duration-300 border border-white/20">
              <div className="relative mb-8">
                 <div className="absolute inset-0 bg-violet-500 blur-2xl opacity-30 rounded-full animate-pulse"></div>
                 <div className="w-24 h-24 bg-gradient-to-br from-violet-600 to-indigo-600 rounded-full flex items-center justify-center relative z-10 shadow-xl">
                    <BrainCircuit className="w-12 h-12 text-white animate-pulse" />
                 </div>
              </div>
              <h3 className="text-2xl font-black text-slate-800 mb-2">جاري المعالجة الذكية</h3>
              <p className="text-slate-500 font-medium mb-8 leading-relaxed text-sm">
                يقوم النظام الآن بتسوية الأسماء العربية، وتحليل الاختلافات الصوتية، ومقارنة السجلات باستخدام Gemini 3.0 Flash.
              </p>
              
              <div className="w-full bg-slate-50 p-4 rounded-xl border border-slate-100">
                 {/* Reusing logic but slightly different style for light mode overlay */}
                 <div className="flex justify-between text-xs font-bold text-slate-600 mb-2">
                    <span>استهلاك الجلسة</span>
                    <span className="text-violet-600">{tokenUsage.toLocaleString()} توكن</span>
                 </div>
                 <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 w-full animate-[shimmer_1.5s_infinite] rounded-full"></div>
                 </div>
                 <p className="text-[10px] text-slate-400 mt-2 text-right">يتم التحديث لحظياً مع كل دفعة</p>
              </div>
           </div>
        </div>
      )}

      {/* --- Reset Modal --- */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 p-8 max-w-md w-full animate-in zoom-in-95 duration-200">
            <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mb-6 mx-auto">
              <Trash2 size={28} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 mb-3 text-center">تأكيد الحذف</h3>
            <p className="text-slate-500 mb-8 text-center">
              هل أنت متأكد من حذف البيانات؟ سيتم فقدان جميع نتائج المطابقة الحالية.
            </p>
            <div className="flex gap-4">
              <button onClick={() => setShowResetConfirm(false)} className="flex-1 px-4 py-3 rounded-xl border border-slate-200 font-bold hover:bg-slate-50">إلغاء</button>
              <button onClick={() => { setFile1(null); setFile2(null); setResults([]); setShowResetConfirm(false); }} className="flex-1 px-4 py-3 rounded-xl bg-rose-500 text-white font-bold hover:bg-rose-600 shadow-lg shadow-rose-500/20">حذف البيانات</button>
            </div>
          </div>
        </div>
      )}

      <main className="container mx-auto px-4 sm:px-6 mt-10 max-w-[1600px]">
        
        {/* --- Top Control Section --- */}
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-8 mb-10">
           <div className="flex flex-col xl:flex-row gap-8">
              
              {/* File Uploads - Enhanced Design */}
              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-8">
                {[1, 2].map((num) => {
                  const fileNum = num as 1 | 2;
                  const isFile1 = fileNum === 1;
                  const data = isFile1 ? file1 : file2;
                  const isDrag = isFile1 ? isDragging1 : isDragging2;
                  
                  // Configuration for visual distinctness
                  const config = isFile1 ? {
                    label: 'الملف الأساسي (Source)',
                    subLabel: 'قائمة البيانات المعتمدة',
                    borderColor: 'border-violet-200',
                    dragBorder: 'border-violet-500',
                    bgColor: 'bg-violet-50/30',
                    dragBg: 'bg-violet-50',
                    iconColor: 'text-violet-600',
                    iconBg: 'bg-violet-100',
                    gradient: 'from-violet-500 to-fuchsia-500',
                    shadow: 'shadow-violet-500/10',
                    MainIcon: FileSpreadsheet
                  } : {
                    label: 'ملف المقارنة (Target)',
                    subLabel: 'القائمة المراد مطابقتها',
                    borderColor: 'border-cyan-200',
                    dragBorder: 'border-cyan-500',
                    bgColor: 'bg-cyan-50/30',
                    dragBg: 'bg-cyan-50',
                    iconColor: 'text-cyan-600',
                    iconBg: 'bg-cyan-100',
                    gradient: 'from-cyan-500 to-blue-500',
                    shadow: 'shadow-cyan-500/10',
                    MainIcon: Database
                  };

                  return (
                    <div 
                      key={num}
                      onDragOver={(e) => handleDragOver(e, fileNum)}
                      onDragLeave={(e) => handleDragLeave(e, fileNum)}
                      onDrop={(e) => handleDrop(e, fileNum)}
                      className={`
                        relative h-72 rounded-3xl border-2 border-dashed transition-all duration-300 flex flex-col items-center justify-center text-center group overflow-hidden cursor-pointer
                        ${isDrag 
                          ? `${config.dragBorder} ${config.dragBg} scale-[1.02] shadow-2xl` 
                          : data 
                            ? 'border-emerald-200 bg-emerald-50/40' 
                            : `${config.borderColor} hover:border-opacity-100 ${config.bgColor} hover:bg-white hover:shadow-xl`
                        }
                      `}
                    >
                      {/* Invisible Input */}
                      <input 
                        type="file" 
                        accept=".xlsx,.xls,.csv"
                        onChange={(e) => handleFileChange(e, fileNum)} 
                        className="absolute inset-0 opacity-0 cursor-pointer z-20"
                      />
                      
                      {/* Loaded State */}
                      {data ? (
                        <div className="relative z-30 w-full px-6 flex flex-col items-center animate-in zoom-in-50 duration-300">
                          <div className="w-24 h-24 bg-gradient-to-br from-emerald-400 to-emerald-600 text-white rounded-3xl flex items-center justify-center mb-4 shadow-lg shadow-emerald-500/20 group-hover:scale-110 transition-transform">
                            <FileCheck size={40} />
                          </div>
                          
                          <h4 className="font-bold text-slate-800 text-xl max-w-full truncate px-4 mb-2">{data.fileName}</h4>
                          
                          <div className="flex items-center gap-3">
                             <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-4 py-1.5 rounded-full border border-emerald-200">
                               {data.data.length.toLocaleString()} سجل
                             </span>
                             <button 
                               onClick={(e) => {
                                 e.stopPropagation(); 
                                 e.preventDefault();
                                 clearFile(fileNum);
                               }}
                               className="w-8 h-8 flex items-center justify-center bg-white text-rose-500 rounded-full shadow-sm border border-rose-100 hover:bg-rose-50 hover:border-rose-200 transition-colors z-40"
                               title="إزالة الملف"
                             >
                                <Trash2 size={16} />
                             </button>
                          </div>
                        </div>
                      ) : (
                        /* Empty State */
                        <div className="relative z-10 px-6 flex flex-col items-center pointer-events-none">
                           {/* Icon with colored circle */}
                           <div className={`w-24 h-24 rounded-full bg-white shadow-xl ${config.shadow} flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300 relative`}>
                              <div className={`absolute inset-0 rounded-full bg-gradient-to-br ${config.gradient} opacity-10 group-hover:opacity-20 transition-opacity`}></div>
                              <config.MainIcon size={32} className={`relative z-10 ${config.iconColor}`} />
                              {isDrag && (
                                <div className="absolute inset-0 rounded-full border-4 border-white animate-ping opacity-30"></div>
                              )}
                           </div>
                           
                           <h4 className="font-black text-slate-700 text-xl mb-2 group-hover:text-slate-900 transition-colors">
                             {config.label}
                           </h4>
                           <p className="text-sm text-slate-400 font-medium leading-relaxed mb-4">
                             {config.subLabel}
                           </p>
                           
                           <span className={`text-xs font-bold px-4 py-2 rounded-lg bg-white border border-slate-100 shadow-sm ${config.iconColor} group-hover:shadow-md transition-all`}>
                              {isDrag ? 'أفلت الملف الآن...' : 'اضغط للاختيار أو اسحب الملف'}
                           </span>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Controls */}
              <div className="w-full xl:w-80 shrink-0 space-y-4">
                 {/* Re-designed Settings Card */}
                 <div className="bg-white p-6 rounded-3xl border border-indigo-50 shadow-xl shadow-indigo-100/50 relative overflow-hidden group">
                    {/* Decoration */}
                    <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/5 rounded-full blur-3xl -mr-16 -mt-16 pointer-events-none transition-opacity group-hover:opacity-100 opacity-50"></div>
                    
                    <div className="relative z-10">
                        <div className="flex items-center gap-3 mb-6">
                            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/20">
                                <Settings2 size={22} />
                            </div>
                            <div>
                                <h5 className="font-black text-slate-800 text-base leading-tight">تكوين الأعمدة</h5>
                                <p className="text-[11px] font-bold text-slate-400 mt-0.5">تحديد مفاتيح الربط</p>
                            </div>
                        </div>

                        <div className="space-y-4">
                           <div className="group/input">
                              <label className="text-xs font-bold text-slate-500 mb-2 flex items-center gap-1.5">
                                <Fingerprint size={14} className="text-indigo-500" />
                                عمود الاسم (المفتاح)
                              </label>
                              <div className="relative">
                                  <input 
                                    type="text" 
                                    value={keyColumn} 
                                    onChange={(e) => setKeyColumn(e.target.value)} 
                                    className="w-full pl-4 pr-10 py-3 rounded-xl bg-slate-50 border-2 border-slate-100 text-sm font-bold text-slate-700 focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all outline-none" 
                                    placeholder="مثال: الاسم"
                                  />
                                  <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within/input:text-indigo-500 transition-colors pointer-events-none">
                                      <AlignLeft size={16} />
                                  </div>
                              </div>
                           </div>
                           
                           <div className="group/input">
                              <label className="text-xs font-bold text-slate-500 mb-2 flex items-center gap-1.5">
                                <Banknote size={14} className="text-emerald-500" />
                                عمود القيمة (الراتب)
                              </label>
                              <div className="relative">
                                  <input 
                                    type="text" 
                                    value={valueColumn} 
                                    onChange={(e) => setValueColumn(e.target.value)} 
                                    className="w-full pl-4 pr-10 py-3 rounded-xl bg-slate-50 border-2 border-slate-100 text-sm font-bold text-slate-700 focus:bg-white focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 transition-all outline-none" 
                                    placeholder="مثال: الراتب"
                                  />
                                  <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within/input:text-emerald-500 transition-colors pointer-events-none">
                                      <Calculator size={16} />
                                  </div>
                              </div>
                           </div>
                        </div>
                    </div>
                 </div>

                 <button 
                   onClick={performMatching}
                   disabled={!file1 || !file2 || isProcessing}
                   className="w-full h-14 bg-slate-900 text-white rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-slate-800 shadow-xl shadow-slate-900/10 disabled:opacity-50 disabled:shadow-none transition-all active:scale-[0.98] mt-4"
                 >
                    {isProcessing ? <RefreshCw className="animate-spin" /> : <Search />}
                    بدء المطابقة الفورية
                 </button>
                 
                 {results.length > 0 && (
                   <button 
                     onClick={() => setShowResetConfirm(true)} 
                     className="group w-full py-3.5 rounded-xl border border-rose-200 bg-white text-rose-600 font-bold text-sm hover:bg-rose-600 hover:text-white hover:border-rose-600 shadow-sm transition-all duration-200 flex items-center justify-center gap-2 active:scale-[0.98]"
                   >
                      <Trash2 className="w-4 h-4 transition-transform group-hover:scale-110" />
                      <span>تفريغ البيانات وبدء جديد</span>
                   </button>
                 )}
              </div>
           </div>
        </div>

        {/* --- Results Area --- */}
        {results.length > 0 && (
          <div className="animate-in slide-in-from-bottom-8 duration-700 space-y-8">
             
             {/* Stats Grid */}
             <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
                <StatsCard title="مطابقة تامة" value={stats.match} icon={<CheckCircle2 />} colorClass="bg-emerald-500" />
                <StatsCard title="اختلاف في القيمة" value={stats.mismatch} icon={<AlertTriangle />} colorClass="bg-rose-500" />
                <StatsCard title="مفقود (أساسي)" value={stats.missing1} icon={<XCircle />} colorClass="bg-amber-500" />
                <StatsCard title="مفقود (مقارنة)" value={stats.missing2} icon={<XCircle />} colorClass="bg-blue-500" />
                <StatsCard title="معالجة ذكية" value={stats.aiMatch} icon={<BrainCircuit />} colorClass="bg-violet-600" />
                
                {/* Total Differences Card */}
                <div className="relative overflow-hidden bg-cyan-500 rounded-2xl p-6 shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/30 transition-all duration-300 group">
                   <div className="absolute top-0 right-0 w-24 h-24 bg-white/10 rounded-bl-[80px] -mr-4 -mt-4"></div>
                   <div className="relative z-10 flex flex-col h-full justify-between text-white">
                      <div className="mb-4 flex justify-between">
                         <div className="p-2 bg-white/20 rounded-lg backdrop-blur-sm">
                            <Calculator size={22} />
                         </div>
                      </div>
                      <div>
                         <h3 className="text-2xl font-black tabular-nums tracking-tight mb-1 break-all" dir="ltr">
                            {stats.totalDiff.toLocaleString()}
                         </h3>
                         <p className="text-xs font-bold opacity-80 uppercase tracking-wider">
                            صافي الفروقات
                         </p>
                      </div>
                   </div>
                </div>
             </div>

             {/* Main Content Grid */}
             <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                
                {/* Charts */}
                <div className="lg:col-span-1 bg-white rounded-3xl p-6 border border-slate-100 shadow-sm flex flex-col">
                   <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-6">
                      <BarChart3 className="text-slate-400" size={20} /> توزيع النتائج
                   </h3>
                   {/* FIXED: Using inline style for strict height control to prevent Recharts -1 width error */}
                   <div style={{ width: '100%', height: 300 }}>
                      <ResponsiveContainer width="100%" height="100%">
                         <PieChart>
                            <Pie 
                               data={[
                                { name: 'مطابق', value: stats.match, color: '#10b981' },
                                { name: 'اختلاف قيم', value: stats.mismatch, color: '#f43f5e' },
                                { name: 'مفقود 1', value: stats.missing1, color: '#f59e0b' },
                                { name: 'مفقود 2', value: stats.missing2, color: '#3b82f6' },
                                { name: 'ذكاء اصطناعي', value: stats.aiMatch, color: '#7c3aed' }
                               ]}
                               innerRadius={70} outerRadius={90} paddingAngle={4} dataKey="value"
                            >
                               {/* eslint-disable-next-line */}
                               {[0,1,2,3,4].map((i, idx) => <Cell key={idx} fill={['#10b981','#f43f5e','#f59e0b','#3b82f6','#7c3aed'][idx]} strokeWidth={0} />)}
                            </Pie>
                            <Tooltip contentStyle={{borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)'}} />
                         </PieChart>
                      </ResponsiveContainer>
                   </div>
                </div>

                {/* AI & Actions Hero */}
                <div className="lg:col-span-2 bg-gradient-to-br from-slate-900 to-indigo-950 rounded-3xl p-8 relative overflow-hidden flex flex-col justify-center text-white shadow-2xl">
                   {/* Abstract BG */}
                   <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-indigo-500/20 blur-[100px] rounded-full translate-x-1/3 -translate-y-1/3 pointer-events-none"></div>
                   
                   <div className="relative z-10 w-full">
                      <div className="flex flex-col md:flex-row items-start gap-5 mb-8">
                         <div className="w-14 h-14 bg-white/10 rounded-2xl backdrop-blur-md flex items-center justify-center border border-white/10 shrink-0">
                            <Sparkles className="text-indigo-300" size={28} />
                         </div>
                         <div className="flex-1 w-full">
                            <h2 className="text-3xl font-black mb-2">الذكاء الاصطناعي المتقدم</h2>
                            <p className="text-indigo-200 font-medium leading-relaxed max-w-lg mb-6">
                               استخدم الجيل الجديد من Gemini 3.0 Flash مع تقنية التفكير العميق لاكتشاف التطابقات المعقدة.
                            </p>
                            
                            {/* Token Usage Indicator */}
                            <div className="max-w-md bg-indigo-950/40 rounded-xl p-3 border border-indigo-500/20">
                               <TokenProgressBar />
                            </div>
                         </div>
                      </div>

                      <div className="flex flex-wrap gap-4">
                         <button 
                            onClick={performAIMatching}
                            disabled={aiProcessing || (stats.missing1 === 0 && stats.missing2 === 0)}
                            className="h-12 px-8 bg-white text-indigo-950 rounded-xl font-bold shadow-lg hover:bg-indigo-50 transition-all flex items-center gap-2 disabled:opacity-50 active:scale-95"
                         >
                            {aiProcessing ? <RefreshCw className="animate-spin" /> : <Wand2 size={18} />}
                            تشغيل المعالجة الذكية
                         </button>
                         <button 
                            onClick={() => exportToExcel(results, 'Final_Report', valueColumn)}
                            className="h-12 px-6 bg-indigo-600/30 border border-indigo-400/30 text-white rounded-xl font-bold hover:bg-indigo-600/50 transition-all flex items-center gap-2"
                         >
                            <Download size={18} /> تصدير التقرير
                         </button>
                      </div>
                   </div>
                </div>
             </div>

             {/* Data Table */}
             <div className="bg-white rounded-2xl border border-slate-200 shadow-xl shadow-slate-200/50 overflow-hidden">
                <div className="p-6 border-b border-slate-200 flex flex-col md:flex-row gap-4 justify-between items-center bg-white">
                   <div className="flex items-center gap-3 font-black text-slate-800 text-lg">
                      <div className="p-2 bg-indigo-50 rounded-lg text-indigo-600">
                        <GripHorizontal size={20} /> 
                      </div>
                      جدول البيانات التفصيلية
                   </div>
                   
                   <div className="flex w-full md:w-auto gap-3">
                      <div className="relative flex-1 md:w-80">
                         <Search className="absolute right-3 top-3 text-slate-400" size={16} />
                         <input 
                            type="text" 
                            placeholder="بحث..." 
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-4 pr-10 py-2.5 rounded-xl border-2 border-slate-100 bg-slate-50 text-sm font-bold text-slate-700 focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all outline-none"
                         />
                      </div>
                      <div className="flex bg-slate-100 rounded-xl p-1 gap-1">
                         {[
                            { l: 'الكل', v: 'ALL' },
                            { l: 'مطابق', v: MatchStatus.MATCH },
                            { l: 'مشكلة', v: MatchStatus.VALUE_MISMATCH },
                            { l: 'نواقص', v: MatchStatus.MISSING_IN_FILE_2 },
                            { l: 'ذكاء', v: MatchStatus.AI_MATCH },
                         ].map(f => (
                            <button
                               key={f.v}
                               onClick={() => setFilter(f.v)}
                               className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${filter === f.v ? 'bg-white shadow-sm text-indigo-700 ring-1 ring-black/5' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200/50'}`}
                            >
                               {f.l}
                            </button>
                         ))}
                      </div>
                   </div>
                </div>

                <div className="overflow-x-auto">
                   <table className="w-full text-right">
                      <thead>
                         <tr className="bg-slate-900 text-slate-200 text-xs font-bold uppercase tracking-wider">
                            <th className="px-6 py-5 cursor-pointer hover:bg-slate-800 hover:text-white transition-colors w-40 first:rounded-tr-none" onClick={() => handleSort('status')}>
                               <div className="flex items-center gap-1">الحالة <SortIcon colKey='status'/></div>
                            </th>
                            <th className="px-6 py-5 cursor-pointer hover:bg-slate-800 hover:text-white transition-colors" onClick={() => handleSort('key')}>
                               <div className="flex items-center gap-1">الاسم (المفتاح) <SortIcon colKey='key'/></div>
                            </th>
                            <th className="px-6 py-5 cursor-pointer hover:bg-slate-800 hover:text-white transition-colors" onClick={() => handleSort('val1')}>
                               <div className="flex items-center gap-2 group">
                                  <div className="flex flex-col items-start">
                                     <span className="text-[10px] text-slate-500 font-medium leading-none mb-1">القيمة في</span>
                                     <span className="truncate max-w-[120px] font-bold text-white group-hover:text-indigo-300" title={file1?.fileName}>
                                        {file1?.fileName || 'الملف 1'}
                                     </span>
                                  </div>
                                  <SortIcon colKey='val1'/>
                               </div>
                            </th>
                            <th className="px-6 py-5 cursor-pointer hover:bg-slate-800 hover:text-white transition-colors" onClick={() => handleSort('val2')}>
                               <div className="flex items-center gap-2 group">
                                  <div className="flex flex-col items-start">
                                     <span className="text-[10px] text-slate-500 font-medium leading-none mb-1">القيمة في</span>
                                     <span className="truncate max-w-[120px] font-bold text-white group-hover:text-indigo-300" title={file2?.fileName}>
                                        {file2?.fileName || 'الملف 2'}
                                     </span>
                                  </div>
                                  <SortIcon colKey='val2'/>
                               </div>
                            </th>
                            <th className="px-6 py-5 cursor-pointer hover:bg-slate-800 hover:text-white transition-colors" onClick={() => handleSort('diff')}>
                               <div className="flex items-center gap-1">الفرق <SortIcon colKey='diff'/></div>
                            </th>
                            <th className="px-6 py-5 w-1/4 first:rounded-tl-none">ملاحظات</th>
                         </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                         {paginatedData.map((row, idx) => {
                            const isExpanded = expandedRows.has(row.key);
                            const isAI = row.status === MatchStatus.AI_MATCH;
                            
                            // Calculate difference
                            let diffVal = 0;
                            let hasDiff = false;
                            if (row.row1 && row.row2) {
                               const v1 = parseNumber(row.row1[valueColumn]);
                               const v2 = parseNumber(row.row2[valueColumn]);
                               diffVal = v1 - v2;
                               // We show diff for mismatch or AI match (if values differ)
                               if (row.status === MatchStatus.VALUE_MISMATCH || (isAI && diffVal !== 0)) {
                                  hasDiff = true;
                               }
                            }

                            let badgeStyle = "bg-slate-100 text-slate-600 border-slate-200 ring-slate-200/50";
                            let Icon = AlertCircle;
                            let label = "غير محدد";

                            if (row.status === MatchStatus.MATCH) {
                               badgeStyle = "bg-emerald-50 text-emerald-700 border-emerald-200 ring-emerald-200/50"; Icon = CheckCircle2; label = "مطابق";
                            } else if (row.status === MatchStatus.VALUE_MISMATCH) {
                               badgeStyle = "bg-rose-50 text-rose-700 border-rose-200 ring-rose-200/50"; Icon = AlertTriangle; label = "اختلاف قيمة";
                            } else if (row.status === MatchStatus.MISSING_IN_FILE_1) {
                               badgeStyle = "bg-amber-50 text-amber-700 border-amber-200 ring-amber-200/50"; Icon = XCircle; label = "نقص (1)";
                            } else if (row.status === MatchStatus.MISSING_IN_FILE_2) {
                               badgeStyle = "bg-blue-50 text-blue-700 border-blue-200 ring-blue-200/50"; Icon = XCircle; label = "نقص (2)";
                            } else if (isAI) {
                               badgeStyle = "bg-violet-50 text-violet-700 border-violet-200 ring-violet-200/50"; Icon = Wand2; label = "AI Match";
                            }

                            return (
                               <React.Fragment key={idx}>
                                  <tr 
                                    onClick={() => isAI && setExpandedRows(prev => { const n = new Set(prev); n.has(row.key) ? n.delete(row.key) : n.add(row.key); return n; })}
                                    className={`group transition-all duration-200 text-sm border-l-4 ${isAI ? 'cursor-pointer hover:bg-violet-50/30 border-l-violet-500' : 'hover:bg-slate-50 border-l-transparent'}`}
                                  >
                                     <td className="px-6 py-4">
                                        <div className="flex items-center gap-2">
                                           <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold border ring-1 ring-inset ${badgeStyle}`}>
                                              <Icon size={12} /> {label}
                                           </span>
                                           {isAI && (
                                              <ChevronDown size={14} className={`text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                           )}
                                        </div>
                                     </td>
                                     <td className="px-6 py-4 font-bold text-slate-800 text-base">{row.key}</td>
                                     <td className="px-6 py-4 text-slate-600 font-mono font-medium" dir="ltr">{row.row1 ? row.row1[valueColumn] : '-'}</td>
                                     <td className="px-6 py-4 text-slate-600 font-mono font-medium" dir="ltr">{row.row2 ? row.row2[valueColumn] : '-'}</td>
                                     <td className="px-6 py-4 font-mono font-bold text-base" dir="ltr">
                                        {hasDiff ? (
                                           <span className={diffVal < 0 ? 'text-rose-600' : 'text-emerald-600'}>
                                              {diffVal > 0 ? '+' : ''}{diffVal.toLocaleString()}
                                           </span>
                                        ) : (
                                           <span className="text-slate-300">-</span>
                                        )}
                                     </td>
                                     <td className="px-6 py-4">
                                        {isAI && (
                                           <div className="flex items-center gap-2">
                                              <div className="h-2 w-20 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                                                 <div style={{width: `${(row.aiConfidence||0)*100}%`}} className="h-full bg-violet-500"></div>
                                              </div>
                                              <span className="text-xs font-bold text-violet-700">{Math.round((row.aiConfidence||0)*100)}%</span>
                                           </div>
                                        )}
                                        {row.status === MatchStatus.VALUE_MISMATCH && (
                                           <span className="text-xs text-rose-600 font-bold flex items-center gap-1 bg-rose-50 px-2 py-1 rounded-md w-fit">
                                              <AlertTriangle size={12} /> فرق القيمة
                                           </span>
                                        )}
                                     </td>
                                  </tr>
                                  
                                  {/* Expanded AI Reasoning */}
                                  {isExpanded && isAI && (
                                     <tr className="animate-in fade-in slide-in-from-top-1 bg-slate-50/30 shadow-inner">
                                        <td colSpan={6} className="px-6 py-0">
                                           <div className="border-r-4 border-violet-500 pr-4 py-6 my-2 bg-white rounded-l-xl shadow-sm flex flex-col md:flex-row gap-6 ml-4 border border-slate-100">
                                              
                                              {/* Left: Score & Type */}
                                              <div className="w-full md:w-64 shrink-0 space-y-4 border-l border-slate-100 pl-6 ml-6">
                                                 <div>
                                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">نسبة الثقة</span>
                                                    <div className="flex items-end gap-2">
                                                       <span className="text-4xl font-black text-violet-600 tabular-nums">{Math.round((row.aiConfidence||0)*100)}%</span>
                                                       <span className="text-sm font-bold text-violet-400 mb-1">تطابق</span>
                                                    </div>
                                                 </div>
                                                 <div>
                                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">نوع التطابق</span>
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-violet-100 text-violet-700 rounded-md text-xs font-bold">
                                                       <Fingerprint size={12} />
                                                       {/* @ts-ignore */}
                                                       {getMatchTypeBadge(row.matchType || 'General')}
                                                    </span>
                                                 </div>
                                              </div>

                                              {/* Right: Reasoning */}
                                              <div className="flex-1">
                                                 <div className="flex items-center gap-2 mb-3">
                                                    <Bot className="text-violet-500" size={18} />
                                                    <h4 className="font-bold text-slate-800">تحليل الذكاء الاصطناعي</h4>
                                                 </div>
                                                 <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 text-sm leading-relaxed text-slate-700 font-medium">
                                                    {row.aiReasoning}
                                                 </div>
                                                 
                                                 {/* Comparison Visual */}
                                                 <div className="mt-4 flex items-center gap-4 text-xs">
                                                    <div className="flex-1 p-3 bg-rose-50 border border-rose-100 rounded-lg text-rose-800 text-center font-bold shadow-sm">
                                                       {/* @ts-ignore */}
                                                       {row.key} (Source)
                                                    </div>
                                                    <Split size={16} className="text-slate-300" />
                                                    <div className="flex-1 p-3 bg-emerald-50 border border-emerald-100 rounded-lg text-emerald-800 text-center font-bold shadow-sm">
                                                       {/* @ts-ignore */}
                                                       {row.row2 ? row.row2[keyColumn] : '...'} (Target)
                                                    </div>
                                                 </div>
                                              </div>

                                           </div>
                                        </td>
                                     </tr>
                                  )}
                               </React.Fragment>
                            );
                         })}
                      </tbody>
                   </table>
                </div>

                {/* Pagination */}
                <div className="p-4 border-t border-slate-200 flex items-center justify-between bg-slate-50">
                   <span className="text-xs font-bold text-slate-500">صفحة {currentPage} من {totalPages}</span>
                   <div className="flex gap-2">
                      <button 
                        onClick={() => setCurrentPage(p => Math.max(1, p-1))} disabled={currentPage === 1}
                        className="w-8 h-8 flex items-center justify-center bg-white border border-slate-200 rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-50 hover:border-indigo-200 transition-all shadow-sm"
                      >
                         <ChevronRight size={16} className="rtl:rotate-180" />
                      </button>
                      <button 
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p+1))} disabled={currentPage === totalPages}
                        className="w-8 h-8 flex items-center justify-center bg-white border border-slate-200 rounded-lg text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-50 hover:border-indigo-200 transition-all shadow-sm"
                      >
                         <ChevronLeft size={16} className="rtl:rotate-180" />
                      </button>
                   </div>
                </div>

             </div>
          </div>
        )}

      </main>
    </div>
  );
}

export default App;