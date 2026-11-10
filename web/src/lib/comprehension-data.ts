import source from '../data/n5/comprehension.json' with { type: 'json' };
import type { ComprehensionItem } from '../types/drills.ts';

export const COMPREHENSION_DATA_VERSION = source.version;

// Nội dung do người soạn viết tay và đã qua kiểm tự động; app đọc nguyên văn, không sinh thêm.
export const COMPREHENSION_ITEMS: ComprehensionItem[] = source.items as ComprehensionItem[];
