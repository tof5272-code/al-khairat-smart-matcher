export interface DataRow {
  id: string;
  [key: string]: string | number;
}

export interface FileData {
  fileName: string;
  data: DataRow[];
  headers: string[];
}

export enum MatchStatus {
  MATCH = 'MATCH', // Exact match
  VALUE_MISMATCH = 'VALUE_MISMATCH', // Keys match, but values (salary) differ
  MISSING_IN_FILE_1 = 'MISSING_IN_FILE_1',
  MISSING_IN_FILE_2 = 'MISSING_IN_FILE_2',
  AI_MATCH = 'AI_MATCH' // Fuzzy match found by AI
}

export interface MatchResult {
  key: string; // The common identifier (Name)
  row1?: DataRow;
  row2?: DataRow;
  status: MatchStatus;
  aiConfidence?: number;
  aiReasoning?: string;
  discrepancyColumn?: string;
}

export interface ProcessingStats {
  totalMatches: number;
  valueMismatches: number;
  missingFile1: number;
  missingFile2: number;
  aiMatches: number;
}
