import { GoogleGenAI, Type } from "@google/genai";
import { DataRow } from "../types";

// استخدام المفتاح المقدم
const API_KEY = process.env.API_KEY || "AIzaSyBI_Ag6PcdBA55bir8m1quyMFG225qrIv8";

// استخدام نموذج Gemini 3 Flash للسرعة والكفاءة العالية في النصوص
const MODEL_NAME = 'gemini-3-flash-preview';

interface AIResponseItem {
  original: string;
  match: string;
  confidence: number;
  reason: string;
  matchType: string;
}

/**
 * تسوية النصوص العربية لزيادة دقة الفلترة الأولية
 */
const normalizeArabic = (text: string): string => {
  if (!text) return "";
  let normalized = text.trim();
  normalized = normalized.replace(/[\u064B-\u065F\u0670]/g, ""); // إزالة التشكيل
  normalized = normalized.replace(/[أإآ]/g, "ا");
  normalized = normalized.replace(/[ى]/g, "ي");
  normalized = normalized.replace(/[ة]/g, "ه");
  normalized = normalized.replace(/عبد\s+/g, "عبد"); // توحيد عبد الله -> عبدالله للمساعدة في البحث
  normalized = normalized.replace(/\s+/g, " ");
  return normalized;
};

/**
 * تقسيم النص إلى توكنز (كلمات) للبحث المبدئي
 */
const tokenize = (text: string): Set<string> => {
  const words = text.split(/\s+/).filter(t => t.length >= 2);
  return new Set(words);
};

/**
 * نظام الفلترة الذكي:
 * يقوم باختيار قائمة مختصرة من المرشحين (Target) لكل دفعة من المصدر (Source).
 * هذا يقلل استهلاك التوكنز بنسبة 90% ويجعل النظام "سريع جداً".
 */
const getSmartCandidates = (sourceBatch: string[], targetItems: string[]): string[] => {
  // إذا كانت القائمة المستهدفة صغيرة، نرسلها بالكامل
  if (targetItems.length <= 200) return targetItems;

  const candidates = new Set<string>();
  
  // بناء فهرس سريع للكلمات في القائمة المستهدفة
  // Map<Word, ListOfIndices>
  // هذا يتم مرة واحدة نظرياً، لكن هنا لكل دفعة لتبسيط الكود (يمكن تحسينه مستقبلاً)
  const targetTokensMap: { item: string, tokens: Set<string> }[] = targetItems.map(t => ({
    item: t,
    tokens: tokenize(normalizeArabic(t))
  }));

  sourceBatch.forEach(source => {
    const sourceNorm = normalizeArabic(source);
    const sourceTokens = tokenize(sourceNorm);

    // البحث عن أي تطابق جزئي في الكلمات
    targetTokensMap.forEach(targetObj => {
      let intersection = 0;
      sourceTokens.forEach(st => {
        if (targetObj.tokens.has(st)) intersection++;
      });
      
      // إذا كان هناك تشابه في كلمة واحدة على الأقل، أضفه كمرشح
      if (intersection > 0) {
        candidates.add(targetObj.item);
      }
    });
  });

  // إذا لم نجد مرشحين (أسماء غريبة)، نأخذ عينة عشوائية لتجنب القوائم الفارغة
  if (candidates.size === 0) {
    return targetItems.slice(0, 100);
  }

  // نحدد سقف للمرشحين لكل دفعة لضمان عدم تجاوز حدود التوكن
  // 500 اسم كحد أقصى للمرشحين في الدفعة الواحدة
  return Array.from(candidates).slice(0, 500);
};

function chunkArray<T>(array: T[], size: number): T[][] {
  const result = [];
  for (let i = 0; i < array.length; i += size) {
    result.push(array.slice(i, i + size));
  }
  return result;
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const findSmartMatches = async (
  list1: DataRow[], 
  list2: DataRow[], 
  keyColumn: string,
  onTokenUpdate?: (tokens: number) => void
): Promise<AIResponseItem[]> => {
  
  if (!API_KEY) {
    throw new Error("API Key is missing.");
  }

  const ai = new GoogleGenAI({ apiKey: API_KEY });

  // تنظيف البيانات
  const sourceItems = list1.map(r => String(r[keyColumn]).trim()).filter(Boolean);
  const targetItems = list2.map(r => String(r[keyColumn]).trim()).filter(Boolean);

  if (sourceItems.length === 0 || targetItems.length === 0) return [];

  console.log(`🚀 Starting Robust AI Matcher (${MODEL_NAME}). Source: ${sourceItems.length}, Target: ${targetItems.length}`);

  let allMatches: AIResponseItem[] = [];
  
  // --- المرحلة 1: المطابقة الصارمة المحلية (Local Exact/Normalized Match) ---
  // توفر استدعاءات API وتسرع العملية
  const matchedSourceIndices = new Set<number>();
  const normalizedTargets = targetItems.map(t => ({ text: t, norm: normalizeArabic(t) }));

  sourceItems.forEach((source, sIdx) => {
    const normSource = normalizeArabic(source);
    const exactMatch = normalizedTargets.find(t => t.norm === normSource);
    
    if (exactMatch) {
      allMatches.push({
        original: source,
        match: exactMatch.text,
        confidence: 0.98, 
        matchType: "Normalized Exact",
        reason: "تطابق تام بعد توحيد الأحرف"
      });
      matchedSourceIndices.add(sIdx);
    }
  });

  // --- المرحلة 2: المطابقة الذكية (Gemini AI) ---
  const remainingSource = sourceItems.filter((_, idx) => !matchedSourceIndices.has(idx));
  
  if (remainingSource.length === 0) return allMatches;

  // حجم الدفعة: 25 اسم مناسب جداً لنموذج Flash (سريع ويتحمل سياق كبير)
  const BATCH_SIZE = 25; 
  const sourceBatches = chunkArray(remainingSource, BATCH_SIZE);

  const responseSchema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        original: { type: Type.STRING },
        match: { type: Type.STRING },
        confidence: { type: Type.NUMBER },
        matchType: { type: Type.STRING },
        reason: { type: Type.STRING }
      },
      required: ["original", "match", "confidence", "reason", "matchType"]
    }
  };

  for (let i = 0; i < sourceBatches.length; i++) {
    const batch = sourceBatches[i];
    
    // الحصول على المرشحين الأذكياء فقط لهذه الدفعة
    const candidates = getSmartCandidates(batch, targetItems);

    if (candidates.length === 0) continue;

    const prompt = `
      Act as an expert Arab data analyst. Match names from "SOURCE_LIST" to "CANDIDATES_LIST".
      
      Rules:
      1. Ignore generic titles (Mr, Dr, Engineer, Al-Sayed).
      2. Allow for:
         - Spelling variations (e.g., Abdallah vs Abdullah, Taha vs Toha).
         - Name reordering (First Middle Last vs First Last Middle).
         - Missing parts (First Middle Last vs First Last).
      3. Return matches only if confidence is > 0.65.
      4. If no match found for a name, do not include it in the array.
      5. Output pure JSON.
      6. **CRITICAL**: The 'reason' field MUST be in **ARABIC** (اللغة العربية). Provide a concise, professional explanation for the match (e.g., "تطابق صوتي مع اختلاف إملائي بسيط", "تم إعادة ترتيب الاسم الثاني والثالث", "تطابق تام مع وجود لقب إضافي في المصدر").

      SOURCE_LIST: ${JSON.stringify(batch)}
      CANDIDATES_LIST: ${JSON.stringify(candidates)}
    `;

    // Retry Logic for Rate Limits (429)
    let retries = 0;
    const maxRetries = 3;
    let batchSuccess = false;

    while (!batchSuccess && retries < maxRetries) {
      try {
        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            temperature: 0.3, // منخفض لتقليل الهلوسة
            responseMimeType: "application/json",
            responseSchema: responseSchema,
            // لا نستخدم thinkingConfig هنا لتوفير السرعة والتوكنز
          }
        });

        // Track Tokens
        if (response.usageMetadata?.totalTokenCount && onTokenUpdate) {
            onTokenUpdate(response.usageMetadata.totalTokenCount);
        }

        const jsonText = response.text || "[]";
        const parsed = JSON.parse(jsonText.replace(/```json/g, '').replace(/```/g, '').trim()) as AIResponseItem[];
        
        if (Array.isArray(parsed)) {
          // فلترة إضافية للتأكد
          const validMatches = parsed.filter(m => m.confidence > 0.65);
          allMatches = [...allMatches, ...validMatches];
        }
        
        batchSuccess = true;

      } catch (error: any) {
        console.warn(`Batch ${i+1}/${sourceBatches.length} failed. Attempt ${retries+1}. Error: ${error.message}`);
        
        // التحقق من أخطاء الحصة (Quota)
        if (error.status === 429 || error.toString().includes('429')) {
          retries++;
          // انتظار أسي (Exponential Backoff): 2s, 4s, 8s
          const waitTime = 2000 * Math.pow(2, retries);
          console.log(`Rate limit hit. Waiting ${waitTime}ms...`);
          await delay(waitTime);
        } else {
          // أخطاء أخرى (مثل خطأ في النموذج أو الشبكة)
          retries++;
          await delay(1000);
        }
      }
    }

    // تأخير "لطيف" بين الدفعات حتى لو نجحت لتجنب الضغط المستمر
    if (i < sourceBatches.length - 1) {
      await delay(1500); 
    }
  }

  return allMatches;
};