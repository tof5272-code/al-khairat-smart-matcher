import * as XLSX from 'xlsx';
import { DataRow, FileData, MatchResult, MatchStatus } from '../types';

export const parseExcel = async (file: File): Promise<FileData> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'array' });
        
        // Read the first sheet
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        
        // Convert to JSON (Array of Arrays) to handle headers properly
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];
        
        if (!jsonData || jsonData.length < 2) {
          reject(new Error("الملف فارغ أو لا يحتوي على صف رؤوس"));
          return;
        }

        // Filter out completely empty rows
        const filteredData = jsonData.filter(row => 
          row.length > 0 && row.some((cell: any) => cell !== undefined && cell !== null && cell !== '')
        );

        // Assume first row is headers
        const headers = filteredData[0].map((h: any) => String(h).trim());
        const rows = filteredData.slice(1);

        const parsedData: DataRow[] = rows.map((row, index) => {
          const dataRow: DataRow = { id: `row-${index}` };
          headers.forEach((header: string, i: number) => {
            let val = row[i];
            // Normalize values
            if (val === undefined || val === null) {
              val = '';
            }
            dataRow[header] = val;
          });
          return dataRow;
        });

        resolve({
          fileName: file.name,
          headers,
          data: parsedData
        });

      } catch (err) {
        console.error(err);
        reject(new Error("فشل في قراءة ملف الإكسل"));
      }
    };

    reader.onerror = () => reject(new Error("خطأ في قراءة الملف"));
    reader.readAsArrayBuffer(file);
  });
};

export const exportToExcel = (results: MatchResult[], filename: string, valueColumn: string) => {
  if (!results || results.length === 0) return;

  // 1. Mapping Status to Arabic
  const statusMap: Record<string, string> = {
    [MatchStatus.MATCH]: "مطابق تماماً",
    [MatchStatus.VALUE_MISMATCH]: "اختلاف في القيمة",
    [MatchStatus.MISSING_IN_FILE_1]: "مفقود من الملف الأساسي",
    [MatchStatus.MISSING_IN_FILE_2]: "مفقود من ملف المقارنة",
    [MatchStatus.AI_MATCH]: "تم المطابقة بواسطة الذكاء الاصطناعي (AI)"
  };

  // 2. Prepare Data for Export
  const exportData = results.map(r => {
    // Get the specific value we are comparing (e.g., Salary)
    const val1 = r.row1 ? r.row1[valueColumn] : '';
    const val2 = r.row2 ? r.row2[valueColumn] : '';
    
    // Calculate difference if numeric
    let difference = '';
    if (r.status === MatchStatus.VALUE_MISMATCH) {
      const num1 = parseFloat(String(val1));
      const num2 = parseFloat(String(val2));
      if (!isNaN(num1) && !isNaN(num2)) {
        difference = (num1 - num2).toString();
      } else {
        difference = 'اختلاف نصي';
      }
    }

    return {
      'حالة المطابقة': statusMap[r.status] || r.status,
      'الاسم (المفتاح)': r.key,
      [`القيمة في الملف 1 (${valueColumn})`]: val1,
      [`القيمة في الملف 2 (${valueColumn})`]: val2,
      'الفرق (ملف 1 - ملف 2)': difference,
      'ملاحظات الذكاء الاصطناعي': r.aiReasoning || '',
      'نسبة الثقة (AI)': r.aiConfidence ? `${Math.round(r.aiConfidence * 100)}%` : '',
      'بيانات إضافية (ملف 1)': r.row1 ? JSON.stringify(Object.values(r.row1).slice(0, 3)) : '', // Preview of other data
    };
  });

  // 3. Create Workbook and Worksheet
  const worksheet = XLSX.utils.json_to_sheet(exportData);
  
  // 4. Set Column Widths (Visually pleasing)
  const wscols = [
    { wch: 25 }, // Status
    { wch: 35 }, // Key / Name
    { wch: 20 }, // Val 1
    { wch: 20 }, // Val 2
    { wch: 15 }, // Difference
    { wch: 40 }, // AI Reason
    { wch: 15 }, // AI Confidence
    { wch: 30 }, // Extra Data
  ];
  worksheet['!cols'] = wscols;

  // 5. Create Book and Save
  const workbook = XLSX.utils.book_new();
  // RTL Support for the sheet view
  (workbook as any).Views = [{ RTL: true }]; 
  
  XLSX.utils.book_append_sheet(workbook, worksheet, "تقرير المطابقة");
  
  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(workbook, finalName);
};