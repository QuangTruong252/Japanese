import source from '../data/n5/drills.json' with { type: 'json' };
import type { Drill } from '../types/drills.ts';

export const DRILLS_DATA_VERSION = source.version;

// Nội dung do người soạn viết tay và đã qua kiểm tự động; app đọc nguyên văn, không sinh thêm.
export const DRILLS: Drill[] = source.items as Drill[];
