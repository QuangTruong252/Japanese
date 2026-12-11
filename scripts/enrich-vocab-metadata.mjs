import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SOURCES_DIR = path.join(ROOT_DIR, '.work', 'sources');
const VOCAB_DIR = path.join(ROOT_DIR, 'web', 'src', 'data', 'n5', 'vocab');
const KANJI_DIR = path.join(ROOT_DIR, 'web', 'src', 'data', 'n5', 'kanji');

// Cache nguồn tham chiếu trong .work/sources/ (tải lần đầu ngày 2026-12-09).
const ACCENTS_URL =
  'https://raw.githubusercontent.com/mifunetoshiro/kanjium/master/data/source_files/raw/accents.txt';
const UNIHAN_URL = 'https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip';

const ACCENTS_PATH = path.join(SOURCES_DIR, 'accents.txt');
const UNIHAN_ZIP_PATH = path.join(SOURCES_DIR, 'Unihan.zip');
const UNIHAN_EXTRACT_DIR = path.join(SOURCES_DIR, 'unihan');
const UNIHAN_READINGS_PATH = path.join(UNIHAN_EXTRACT_DIR, 'Unihan_Readings.txt');

const KANJI_RUN_WITH_READING = /([\u4e00-\u9fff\u3400-\u4dbf々〆〇ヶ]+)\[([^\]]+)\]/g;
const KANJI_CHAR_RE = /[\u4e00-\u9faf]/;
const COMBINING_KANA = new Set([
  'ゃ', 'ゅ', 'ょ', 'ぁ', 'ぃ', 'ぅ', 'ぇ', 'ぉ', 'ゎ',
  'ャ', 'ュ', 'ョ', 'ァ', 'ィ', 'ゥ', 'ェ', 'ォ', 'ヮ',
]);

function stripFurigana(text) {
  return text.replace(KANJI_RUN_WITH_READING, '$1');
}

function extractHeadword(text) {
  return stripFurigana(text).replace(/\[[^\]]*\]/g, '').replace(/[〜～]/g, '');
}

function splitMorae(kana) {
  const cleaned = kana.normalize('NFKC').replace(/[\s・[\]()（）]/g, '');
  const morae = [];
  for (const ch of cleaned) {
    if (COMBINING_KANA.has(ch) && morae.length > 0) {
      morae[morae.length - 1] += ch;
    } else {
      morae.push(ch);
    }
  }
  return morae;
}

function defaultMasuPitch(masuKana) {
  const morae = splitMorae(masuKana);
  if (morae.length < 2) return null;
  if (morae[morae.length - 2] !== 'ま' || morae[morae.length - 1] !== 'す') {
    return null;
  }
  return morae.length - 1;
}

/**
 * Curated Sino-Vietnamese readings for:
 * 1) N5 compounds & polyphones where character-by-character lookup is ambiguous or wrong.
 * 2) Single-kanji polyphones/Shinjitai missing from kanji/*.json & Unihan kVietnamese.
 */
const COMPOUND_OVERRIDES = new Map([
  // Music / Enjoyment (楽 = NHẠC vs LẠC)
  ['音楽', 'ÂM NHẠC'],
  ['楽しい', 'LẠC'],
  ['楽しむ', 'LẠC'],

  // 大 (ĐẠI), 切 (THIẾT), 重 (TRỌNG), 長 (TRƯỜNG vs TRƯỞNG), 行 (HÀNH vs HÀNG)
  ['大変', 'ĐẠI BIẾN'],
  ['大学', 'ĐẠI HỌC'],
  ['大学院', 'ĐẠI HỌC VIỆN'],
  ['大学生', 'ĐẠI HỌC SINH'],
  ['大人', 'ĐẠI NHÂN'],
  ['大切', 'ĐẠI THIẾT'],
  ['大丈夫', 'ĐẠI TRƯỢNG PHU'],
  ['大使館', 'ĐẠI SỨ QUÁN'],
  ['大勢', 'ĐẠI THẾ'],
  ['大きい', 'ĐẠI'],
  ['大好き', 'ĐẠI HẢO'],
  ['長い', 'TRƯỜNG'],
  ['社長', 'XÃ TRƯỞNG'],
  ['課長', 'KHÓA TRƯỞNG'],
  ['部長', 'BỘ TRƯỞNG'],
  ['校長', 'HIỆU TRƯỞNG'],
  ['駅長', 'DỊCH TRƯỞNG'],
  ['重い', 'TRỌNG'],
  ['食事', 'THỰC SỰ'],
  ['散歩', 'TẢN BỘ'],
  ['散歩する', 'TẢN BỘ'],
  ['銀行', 'NGÂN HÀNG'],
  ['銀行員', 'NGÂN HÀNG VIÊN'],
  ['旅行', 'LỮ HÀNH'],
  ['旅行する', 'LỮ HÀNH'],
  ['飛行機', 'PHI HÀNH CƠ'],
  ['急行', 'CẤP HÀNH'],
  ['行く', 'HÀNH'],
  ['行きます', 'HÀNH'],
  ['連れて行く', 'LIÊN HÀNH'],
  ['持って行く', 'TRÌ HÀNH'],

  // Convenience, kindness, energy, weather, electricity, illness, study
  ['便利', 'TIỆN LỢI'],
  ['不便', 'BẤT TIỆN'],
  ['親切', 'THÂN THIẾT'],
  ['元気', 'NGUYÊN KHÍ'],
  ['天気', 'THIÊN KHÍ'],
  ['電気', 'ĐIỆN KHÍ'],
  ['病気', 'BỆNH KHÍ'],
  ['勉強', 'MIỄN CƯỠNG'],
  ['勉強する', 'MIỄN CƯỠNG'],

  // 上手 / 下手 / 切手 / 切符
  ['上手', 'THƯỢNG THỦ'],
  ['下手', 'HẠ THỦ'],
  ['切手', 'THIẾT THỦ'],
  ['切符', 'THIẾT PHÙ'],
  ['切る', 'THIẾT'],

  // 分 (PHÂN / PHẦN), 間 (GIAN), 番 (PHIÊN), 眼 (NHÃN), 案 (ÁN)
  ['半分', 'BÁN PHÂN'],
  ['自分', 'TỰ PHÂN'],
  ['十分', 'THẬP PHÂN'],
  ['時間', 'THỜI GIAN'],
  ['週間', 'CHU GIAN'],
  ['人間', 'NHÂN GIAN'],
  ['番号', 'PHIÊN HIỆU'],
  ['何番', 'HÀ PHIÊN'],
  ['番線', 'PHIÊN TUYẾN'],
  ['番', 'PHIÊN'],
  ['暗証番号', 'ÁM CHỨNG PHIÊN HIỆU'],
  ['眼鏡', 'NHÃN KÍNH'],
  ['案内', 'ÁN NỘI'],
  ['案内する', 'ÁN NỘI'],

  // Common N5 nouns & places
  ['部屋', 'BỘ ỐC'],
  ['仕事', 'SĨ SỰ'],
  ['家族', 'GIA TỘC'],
  ['友達', 'HỮU ĐẠT'],
  ['病院', 'BỆNH VIỆN'],
  ['会社', 'HỘI XÃ'],
  ['会社員', 'HỘI XÃ VIÊN'],
  ['映画', 'ÁNH HỌA'],
  ['映画館', 'ÁNH HỌA QUÁN'],
  ['写真', 'TẢ CHÂN'],
  ['新聞', 'TÂN VĂN'],
  ['宿題', 'TÚC ĐỀ'],
  ['問題', 'VẤN ĐỀ'],
  ['質問', 'CHẤT VẤN'],
  ['意味', 'Ý VỊ'],
  ['約束', 'ƯỚC THÚC'],
  ['準備', 'CHUẨN BỊ'],
  ['準備する', 'CHUẨN BỊ'],
  ['練習', 'LUYỆN TẬP'],
  ['練習する', 'LUYỆN TẬP'],
  ['復習', 'PHỤC TẬP'],
  ['予習', 'DỰ TẬP'],
  ['結婚', 'KẾT HÔN'],
  ['結婚する', 'KẾT HÔN'],
  ['買い物', 'MÃI VẬT'],
  ['買物', 'MÃI VẬT'],
  ['建物', 'KIẾN VẬT'],
  ['荷物', 'HÀ VẬT'],
  ['果物', 'QUẢ VẬT'],
  ['動物', 'ĐỘNG VẬT'],
  ['植物', 'THỰC VẬT'],
  ['乗り物', 'THỪA VẬT'],
  ['乗物', 'THỪA VẬT'],
  ['食べ物', 'THỰC VẬT'],
  ['飲み物', 'ẨM VẬT'],
  ['調子', 'ĐIỀU TỬ'],
  ['椅子', 'Ỷ TỬ'],
  ['帽子', 'MÃO TỬ'],
  ['菓子', 'QUẢ TỬ'],
  ['辞書', 'TỪ THƯ'],
  ['図書館', 'ĐỒ THƯ QUÁN'],
  ['美術館', 'MỸ THUẬT QUÁN'],
  ['体育館', 'THỂ DỤC QUÁN'],
  ['郵便局', 'BƯU TIỆN CỤC'],
  ['市役所', 'THỊ DỊCH SỞ'],
  ['事務所', 'SỰ VỤ SỞ'],
  ['会議室', 'HỘI NGHỊ THẤT'],
  ['教室', 'GIÁO THẤT'],
  ['食堂', 'THỰC ĐƯỜNG'],
  ['受付', 'THỤ PHÓ'],
  ['階段', 'GIAI ĐOẠN'],
  ['自動販売機', 'TỰ ĐỘNG PHIẾN MẠI CƠ'],
  ['地下鉄', 'ĐỊA HẠ THIẾT'],
  ['自転車', 'TỰ CHUYỂN XA'],
  ['自動車', 'TỰ ĐỘNG XA'],
  ['新幹線', 'TÂN CÁN TUYẾN'],
  ['駐車場', 'TRÚ XA TRƯỜNG'],
  ['交差点', 'GIAO SAI ĐIỂM'],
  ['横断歩道', 'HOÀNH ĐOẠN BỘ ĐẠO'],
  ['信号', 'TÍN HIỆU'],
  ['景色', 'CẢNH SẮC'],
  ['季節', 'QUÝ TIẾT'],

  // Seasons, times of day, calendar
  ['春', 'XUÂN'],
  ['夏', 'HẠ'],
  ['秋', 'THU'],
  ['冬', 'ĐÔNG'],
  ['朝', 'TRIÊU'],
  ['昼', 'TRÚ'],
  ['晩', 'VÃN'],
  ['夜', 'DẠ'],
  ['毎日', 'MỖI NHẬT'],
  ['毎週', 'MỖI CHU'],
  ['毎月', 'MỖI NGUYỆT'],
  ['毎年', 'MỖI NIÊN'],
  ['今日', 'KIM NHẬT'],
  ['昨日', 'TẠC NHẬT'],
  ['明日', 'MINH NHẬT'],
  ['今朝', 'KIM TRIÊU'],
  ['今晩', 'KIM VÃN'],
  ['今週', 'KIM CHU'],
  ['先週', 'TIÊN CHU'],
  ['来週', 'LAI CHU'],
  ['今年', 'KIM NIÊN'],
  ['去年', 'KHỨ NIÊN'],
  ['来年', 'LAI NIÊN'],
  ['朝ご飯', 'TRIÊU PHẠN'],
  ['昼ご飯', 'TRÚ PHẠN'],
  ['晩ご飯', 'VÃN PHẠN'],

  // Other N5 compounds with specific readings
  ['時計', 'THỜI KẾ'],
  ['牛乳', 'NGƯU NHŨ'],
  ['冷蔵庫', 'LÃNH TÀNG KHỐ'],
  ['喫茶店', 'KHIẾT TRÀ ĐIẾM'],
  ['相撲', 'TƯƠNG PHÁC'],
  ['万里の長城', 'VẠN LÝ TRƯỜNG THÀNH'],
  ['乾杯', 'CÀN BÔI'],
  ['乾杯する', 'CÀN BÔI'],
  ['料理', 'LIỆU LÝ'],
  ['日記', 'NHẬT KÝ'],
  ['歌舞伎', 'CA VŨ KỸ'],
  ['予約', 'DỰ ƯỚC'],
  ['予約する', 'DỰ ƯỚC'],
  ['乗り換える', 'THỪA HOÁN'],
  ['乗り場', 'THỪA TRƯỜNG'],
  ['売り場', 'MẠI TRƯỜNG'],
  ['引き出す', 'DẪN XUẤT'],
  ['引き出し', 'DẪN XUẤT'],
  ['引っ越し', 'DẪN VIỆT'],
  ['好き', 'HẢO'],
  ['嫌い', 'HIỀM'],
  ['着る', 'TRƯỚC'],
  ['着く', 'TRƯỚC'],
  ['説明する', 'THUYẾT MINH'],
  ['お土産', 'THỔ SẢN'],
  ['土産', 'THỔ SẢN'],
  ['お花見', 'HOA KIẾN'],
  ['花見', 'HOA KIẾN'],
  ['お手洗い', 'THỦ TẨY'],
  ['手洗い', 'THỦ TẨY'],
  ['お弁当', 'BIỆN ĐƯƠNG'],
  ['弁当', 'BIỆN ĐƯƠNG'],
  ['細かい', 'TẾ'],
  ['温かい', 'ÔN'],
  ['暖かい', 'NOÃN'],
  ['冷たい', 'LÃNH'],
  ['低い', 'ĐÊ'],
  ['易しい', 'DỊ'],
  ['難しい', 'NAN'],
  ['早い', 'TẢO'],
  ['速い', 'TỐC'],
  ['早く', 'TẢO'],
  ['速く', 'TỐC'],
  ['渡る', 'ĐỘ'],
  ['払う', 'PHẤT'],
  ['吸う', 'HẤP'],
  ['主人', 'CHỦ NHÂN'],
  ['家内', 'GIA NỘI'],
  ['紅葉', 'HỒNG DIỆP'],
  ['刺身', 'THÍCH THÂN'],
  ['角', 'GIÁC'],
]);

const SINGLE_KANJI_OVERRIDES = new Map([
  // 95 Kanji missing from kanji/*.json and Unihan kVietnamese
  ['医', 'Y'],
  ['誰', 'THÙY'],
  ['韓', 'HÀN'],
  ['雑', 'TẠP'],
  ['販', 'PHIẾN'],
  ['靴', 'NGOA'],
  ['寝', 'TẨM'],
  ['働', 'ĐỘNG'],
  ['郵', 'BƯU'],
  ['図', 'ĐỒ'],
  ['晩', 'VÃN'],
  ['験', 'NGHIỆM'],
  ['画', 'HỌA'],
  ['曜', 'DIỆU'],
  ['鉄', 'THIẾT'],
  ['幹', 'CÁN'],
  ['線', 'TUYẾN'],
  ['転', 'CHUYỂN'],
  ['歩', 'BỘ'],
  ['誕', 'ĐẢN'],
  ['卵', 'NOÃN'],
  ['肉', 'NHỤC'],
  ['菜', 'THÁI'],
  ['酒', 'TỬU'],
  ['写', 'TẢ'],
  ['題', 'ĐỀ'],
  ['貸', 'THẢI'],
  ['状', 'TRẠNG'],
  ['荷', 'HÀ'],
  ['静', 'TĨNH'],
  ['黒', 'HẮC'],
  ['桜', 'ANH'],
  ['町', 'ĐINH'],
  ['寮', 'LIÊU'],
  ['絵', 'HỘI'],
  ['奥', 'ÁO'],
  ['残', 'TÀN'],
  ['猫', 'MIÊU'],
  ['蔵', 'TÀNG'],
  ['棚', 'BẰNG'],
  ['窓', 'SONG'],
  ['乗', 'THỪA'],
  ['県', 'HUYỆN'],
  ['隣', 'LÂN'],
  ['両', 'LƯỠNG'],
  ['単', 'ĐƠN'],
  ['遅', 'TRÌ'],
  ['暖', 'NOÃN'],
  ['軽', 'KHINH'],
  ['雪', 'TUYẾT'],
  ['曇', 'ĐÀM'],
  ['焼', 'THIÊU'],
  ['豚', 'ĐỒN'],
  ['祇', 'KỲ'],
  ['泳', 'VỊNH'],
  ['婚', 'HÔN'],
  ['狭', 'HIỆP'],
  ['釣', 'ĐIẾU'],
  ['渇', 'KHÁT'],
  ['伝', 'TRUYỀN'],
  ['塩', 'DIÊM'],
  ['砂', 'SA'],
  ['問', 'VẤN'],
  ['資', 'TƯ'],
  ['経', 'KINH'],
  ['済', 'TẾ'],
  ['歯', 'XỈ'],
  ['独', 'ĐỘC'],
  ['換', 'HOÁN'],
  ['浴', 'DỤC'],
  ['髪', 'PHÁT'],
  ['鼻', 'TỊ'],
  ['緑', 'LỤC'],
  ['寺', 'TỰ'],
  ['覚', 'GIÁC'],
  ['薬', 'DƯỢC'],
  ['煙', 'YÊN'],
  ['険', 'HIỂM'],
  ['弾', 'ĐÀN'],
  ['祈', 'KỲ'],
  ['郷', 'HƯƠNG'],
  ['濯', 'TRẠC'],
  ['葛', 'CÁT'],
  ['飾', 'SỨC'],
  ['価', 'GIÁ'],
  ['夢', 'MỘNG'],
  ['弁', 'BIỆN'],
  ['当', 'ĐƯƠNG'],
  ['賃', 'NHẪM'],
  ['団', 'ĐOÀN'],
  ['触', 'XÚC'],
  ['徳', 'ĐỨC'],
  ['直', 'TRỰC'],
  ['菓', 'QUẢ'],
  ['舎', 'XÁ'],

  // Standard Sino-Vietnamese overrides where Unihan's first kVietnamese is Nôm/colloquial
  ['計', 'KẾ'],
  ['傘', 'TẢN'],
  ['吸', 'HẤP'],
  ['乳', 'NHŨ'],
  ['符', 'PHÙ'],
  ['冷', 'LÃNH'],
  ['低', 'ĐÊ'],
  ['細', 'TẾ'],
  ['主', 'CHỦ'],
  ['箱', 'TƯƠNG'],
  ['庫', 'KHỐ'],
  ['喫', 'KHIẾT'],
  ['台', 'ĐÀI'],
  ['温', 'ÔN'],
  ['別', 'BIỆT'],
  ['払', 'PHẤT'],
  ['予', 'DỰ'],
  ['撲', 'PHÁC'],
  ['乾', 'CÀN'],
  ['眼', 'NHÃN'],
  ['鏡', 'KÍNH'],
  ['里', 'LÝ'],
  ['渡', 'ĐỘ'],
  ['角', 'GIÁC'],
  ['美', 'MỸ'],
  ['番', 'PHIÊN'],
  ['案', 'ÁN'],
  ['理', 'LÝ'],
  ['記', 'KÝ'],
  ['伎', 'KỸ'],
  ['季', 'QUÝ'],
  ['和', 'HÒA'],
  ['座', 'TỌA'],
  ['課', 'KHÓA'],
  ['易', 'DỊ'],
  ['束', 'THÚC'],
]);

/** Curated collocation & particle notes for key N5 words (keyed by `${lesson}:${id}`). */
const NOTES_BY_KEY = new Map([
  ['4:yasumimasu', { vi: 'Nghỉ làm/nghỉ học: 会社[かいしゃ]を〜 / 学校[がっこう]を〜 (dùng trợ từ を).' }],
  ['5:ikimasu', { vi: 'Đi đâu: 日本[にほん]へ〜 / 東京[とうきょう]に〜 (cả に và へ đều dùng với địa điểm đến, へ nhấn hướng đi).' }],
  ['5:kaerimasu', { vi: 'Về nhà/về nước: 家[うち]へ〜 / 国[くに]へ〜.' }],
  ['6:nomimasu', { vi: 'Uống đồ uống hoặc thuốc: 水[みず]を〜 / 薬[くすり]を〜.' }],
  ['6:suimasu', { vi: 'Hút thuốc lá: たばこを〜.' }],
  ['6:kikimasu', { vi: 'Nghe nhạc/tin tức: 音楽[おんがく]を〜 / ラジオを〜 (khác với 先生[せんせい]に〜 = hỏi).' }],
  ['6:torimasu', { vi: 'Chụp ảnh: 写真[しゃしん]を〜 (đồng âm với 取[と]る = lấy).' }],
  ['6:aimasu', { vi: 'Gặp ai: 友達[ともだち]に〜 (dùng trợ từ に, không dùng を).' }],
  ['7:agemasu', { vi: 'Tặng/cho ai (từ phía mình ra): 友達[ともだち]に 花[はな]を〜.' }],
  ['7:moraimasu', { vi: 'Nhận từ ai: 先生[せんせい]に 本[ほん]を〜 (hoặc ～から〜).' }],
  ['7:kashimasu', { vi: 'Cho ai mượn gì: 友達[ともだち]に 傘[かさ]を〜.' }],
  ['7:karimasu', { vi: 'Mượn từ ai: 図書館[としょかん]で 本[ほん]を〜 / 友達[ともだち]に お 金[かね]を〜.' }],
  ['7:oshiemasu', { vi: 'Dạy/chỉ cho ai: 学生[がくせい]に 日本語[にほんご]を〜.' }],
  ['7:naraimasu', { vi: 'Học từ ai: 先生[せんせい]に 日本語[にほんご]を〜 (hoặc ～から〜).' }],
  ['7:kakemasu', { vi: 'Gọi điện thoại: 友達[ともだち]に 電話[でんわ]を〜.' }],
  ['11:yasumimasu-kaisha', { vi: 'Nghỉ làm ở công ty: 会社[かいしゃ]を〜 (dùng trợ từ を chỉ nơi làm/công việc mình vắng mặt, không dùng で).' }],
  ['13:asobimasu', { vi: 'Chơi ở đâu: 公園[こうえん]で〜 (dùng で chỉ nơi diễn ra hành động).' }],
  ['13:sanpo-shimasu', { vi: 'Đi dạo qua không gian: 公園[こうえん]を〜 (dùng を chỉ tuyến đường/không gian di chuyển).' }],
  ['14:machimasu', { vi: 'Chờ ai/cái gì: 友達[ともだち]を〜 / バスを〜.' }],
  ['14:torimasu', { vi: 'Lấy vật gì: 塩[しお]を〜 (khác với 撮[と]る = chụp ảnh).' }],
  ['14:oshiemasu-direccion', { vi: 'Cho biết địa chỉ/số điện thoại: 住所[じゅうしょ]を〜.' }],
  ['14:suwarimasu', { vi: 'Ngồi vào đâu: いすに〜 (dùng trợ từ に).' }],
  ['14:hairimasu', { vi: 'Vào đâu: 喫茶店[きっさてん]に〜 (dùng trợ từ に).' }],
  ['14:demasu', { vi: 'Ra khỏi đâu: 喫茶店[きっさてん]を〜 (dùng trợ từ を).' }],
  ['15:sumimasu', { vi: 'Sống ở đâu: 東京[とうきょう]に〜 (dùng に, thường chia thể ～ています).' }],
  ['16:norimasu', { vi: 'Lên xe/tàu: 電車[でんしゃ]に〜 / バスに〜 (dùng trợ từ に).' }],
  ['16:orimasu', { vi: 'Xuống xe/tàu: 電車[でんしゃ]を〜 / バスを〜 (dùng trợ từ を).' }],
  ['16:abimasu', { vi: 'Tắm vòi sen: シャワーを〜 (dùng を; khác với おふろに 入[はい]る).' }],
  ['16:hairimasu-uni', { vi: 'Vào trường đại học: 大学[だいがく]に〜 (dùng trợ từ に).' }],
  ['16:demasu-uni', { vi: 'Tốt nghiệp/ra trường: 大学[だいがく]を〜 (dùng trợ từ を).' }],
  ['16:denwa-shimasu', { vi: 'Gọi điện cho ai: 会社[かいしゃ]に〜 / 友達[ともだち]に〜 (dùng trợ từ に).' }],
  ['17:oboemasu', { vi: 'Ghi nhớ: 漢字[かんじ]を〜 / 言葉[ことば]を〜.' }],
  ['17:wasuremasu', { vi: 'Quên gì: 傘[かさ]を〜 / 宿題[しゅくだい]を〜.' }],
  ['17:kaeshimasu', { vi: 'Trả lại cho ai: 友達[ともだち]に 本[ほん]を〜.' }],
  ['17:nugimasu', { vi: 'Cởi áo/giày, bỏ mũ: 靴[くつ]を〜 / コートを〜 (dùng với quần áo, giày và mũ).' }],
  ['17:hairimasu-ofuro', { vi: 'Tắm bồn: おふろに〜 (dùng に, khác với シャワーを 浴[あ]びる).' }],
  ['18:hikimasu', { vi: 'Chơi nhạc cụ phím/dây: ピアノを〜 / ギターを〜.' }],
  ['19:noborimasu', { vi: 'Leo núi/cầu thang: 山[やま]に〜 (cũng có thể dùng を khi nhấn mạnh quãng đường).' }],
  ['19:tomarimasu', { vi: 'Trọ lại ở đâu: ホテルに〜 (dùng trợ từ に).' }],
  ['22:kimasu-ropa', { vi: 'Mặc quần áo (ví dụ áo sơ mi hoặc áo khoác): シャツを〜.' }],
  ['22:hakimasu', { vi: 'Mặc/mang phần thân dưới (quần, váy, giày, tất): ズボンを〜 / 靴[くつ]を〜.' }],
  ['22:kaburimasu', { vi: 'Đội lên đầu: 帽子[ぼうし]を〜.' }],
  ['22:kakemasu-gafas', { vi: 'Đeo kính: 眼鏡[めがね]を〜.' }],
  ['23:kikimasu-preguntar', { vi: 'Hỏi ai: 先生[せんせい]に〜 (dùng に cho người được hỏi, khác với 音楽[おんがく]を 聞[き]く).' }],
  ['23:sawarimasu', { vi: 'Chạm/sờ vào gì: ドアに〜 / ボタンに〜 (dùng trợ từ に).' }],
  ['23:watarimasu', { vi: 'Băng qua cầu/đường: 橋[はし]を〜 / 道[みち]を〜 (dùng trợ từ を).' }],
  ['23:magarimasu', { vi: 'Rẽ ở ngã tư/góc đường: 右[みぎ]へ〜 / 角[かど]を 右[みぎ]へ〜.' }],
  ['25:tsukimasu', { vi: 'Đến nơi nào: 駅[えき]に〜 / 空港[くうこう]に〜 (dùng trợ từ に).' }],
]);

/** Curated pitch overrides keyed by `${lesson}:${id}` (null explicitly clears homophone false positives). */
const PITCH_OVERRIDES = new Map([
  // Clear homophone false positives
  ['3:ja', null],
  ['11:kagetsu', null],
  ['14:are-sorpresa', null],

  // Disambiguate POS in Kanjium
  ['3:ikura', [1]],
  ['22:tsugou', [0]],

  // Restore core N5 words verified against Kanjium
  ['2:kono', [0]],
  ['2:sono', [0]],
  ['2:kagi', [2]],
  ['3:koko', [0]],
  ['4:kinou', [2]],
  ['4:kyou', [1]],
  ['4:kesa', [1]],
  ['6:shimasu', [0]],
  ['6:gohan', [1]],
  ['7:kakemasu', [2]],
  ['7:hashi', [1]],
  ['10:imasu', [0]],
  ['11:futatsu', [3]],
  ['14:tsukemasu', [2]],
  ['17:nakushimasu', [0]],
  ['18:dekimasu', [2]],
  ['19:narimasu', [1]],
  ['21:yamemasu', [0]],
  ['21:tabun', [1]],
  ['22:hakimasu', [0]],
  ['22:kakemasu-gafas', [2]],
  ['22:shimasu-corbata', [0]],
]);

/** OJAD-verified polite ます-form pitch overrides when different from defaultMasuPitch. */
const MASU_PITCH_OVERRIDES = new Map([
  ['14:kopii-shimasu', [1]],
  ['20:shuuri-shimasu', [1]],
  ['24:annai-shimasu', [3]],
]);

async function downloadFile(url, destPath) {
  if (fs.existsSync(destPath)) return;
  console.log(`Downloading ${url} -> ${path.relative(ROOT_DIR, destPath)}`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: ${res.status} ${res.statusText}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
}

async function ensureSources() {
  fs.mkdirSync(SOURCES_DIR, { recursive: true });
  await downloadFile(ACCENTS_URL, ACCENTS_PATH);
  await downloadFile(UNIHAN_URL, UNIHAN_ZIP_PATH);

  if (!fs.existsSync(UNIHAN_READINGS_PATH)) {
    fs.mkdirSync(UNIHAN_EXTRACT_DIR, { recursive: true });
    console.log('Extracting Unihan_Readings.txt from Unihan.zip...');
    try {
      execFileSync('tar', ['-xf', UNIHAN_ZIP_PATH, '-C', UNIHAN_EXTRACT_DIR, 'Unihan_Readings.txt'], {
        stdio: 'inherit',
      });
    } catch {
      if (process.platform === 'win32') {
        execFileSync(
          'powershell',
          [
            '-NoProfile',
            '-Command',
            `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${UNIHAN_ZIP_PATH.replace(/'/g, "''")}', '${UNIHAN_EXTRACT_DIR.replace(/'/g, "''")}', $true)`,
          ],
          { stdio: 'inherit' },
        );
      } else {
        execFileSync('unzip', ['-o', UNIHAN_ZIP_PATH, 'Unihan_Readings.txt', '-d', UNIHAN_EXTRACT_DIR], {
          stdio: 'inherit',
        });
      }
    }
  }
}

function loadKanjiJsonReadings() {
  const map = new Map();
  for (const file of fs.readdirSync(KANJI_DIR)) {
    if (!file.endsWith('.json')) continue;
    const data = JSON.parse(fs.readFileSync(path.join(KANJI_DIR, file), 'utf8'));
    if (data.character && data.hanviet) {
      map.set(data.character, data.hanviet.toLocaleUpperCase('vi-VN'));
    }
  }
  return map;
}

function loadUnihanReadings() {
  const map = new Map();
  const lines = fs.readFileSync(UNIHAN_READINGS_PATH, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line || line.startsWith('#')) continue;
    const [cp, prop, val] = line.split('\t');
    if (prop === 'kVietnamese' && val) {
      const ch = String.fromCodePoint(Number.parseInt(cp.slice(2), 16));
      const first = val.trim().split(/\s+/)[0];
      if (first) {
        map.set(ch, first.toLocaleUpperCase('vi-VN'));
      }
    }
  }
  return map;
}

function loadKanjiumAccents() {
  const byPair = new Map();
  const byKana = new Map();
  const lines = fs.readFileSync(ACCENTS_PATH, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line) continue;
    const [surface, rawKana, accStr] = line.split('\t');
    const kana = rawKana || surface;
    if (!surface || !kana || !accStr) continue;
    const maxMora = splitMorae(kana).length;
    const nums = [];
    for (const m of accStr.matchAll(/\d+/g)) {
      const n = Number(m[0]);
      if (Number.isInteger(n) && n >= 0 && n <= maxMora && !nums.includes(n)) {
        nums.push(n);
      }
    }
    if (nums.length === 0) continue;

    const key = `${surface}\t${kana}`;
    const existing = byPair.get(key) ?? [];
    for (const n of nums) {
      if (!existing.includes(n)) existing.push(n);
    }
    byPair.set(key, existing);

    if (!byKana.has(kana)) byKana.set(kana, new Set());
    byKana.get(kana).add(nums.join(','));
  }
  return { byPair, byKana };
}

function lookupSingleKanji(ch, kanjiJsonMap, unihanMap, missingSet) {
  const reading = SINGLE_KANJI_OVERRIDES.get(ch) ?? kanjiJsonMap.get(ch) ?? unihanMap.get(ch);
  if (!reading) {
    missingSet.add(ch);
    return null;
  }
  return reading;
}

function resolveHanviet(wordText, kanjiJsonMap, unihanMap, missingSet) {
  // Chỉ lấy âm Hán Việt từ đầu mục (bỏ phần kết hợp trong ngoặc như `[子どもが〜]`), không lấy từ ví dụ.
  const head = extractHeadword(wordText);
  if (!KANJI_CHAR_RE.test(head)) return null;

  const compact = head.replace(/[\s・／()（）[\]「」『』、。！？…〜～]/g, '');
  if (COMPOUND_OVERRIDES.has(compact)) {
    return COMPOUND_OVERRIDES.get(compact);
  }

  // Try matching longest compound substrings in Kanji runs, otherwise read char-by-char (handling `々`).
  const tokens = [];
  let prevReading = null;
  let i = 0;
  while (i < compact.length) {
    const ch = compact[i];
    if (ch === '々') {
      if (prevReading) tokens.push(prevReading);
      i += 1;
      continue;
    }
    if (!KANJI_CHAR_RE.test(ch)) {
      i += 1;
      continue;
    }

    // Check longest compound match starting at i (up to 6 chars)
    let matchedCompound = null;
    for (let len = Math.min(6, compact.length - i); len >= 2; len -= 1) {
      const sub = compact.slice(i, i + len);
      if (COMPOUND_OVERRIDES.has(sub)) {
        matchedCompound = COMPOUND_OVERRIDES.get(sub);
        const subParts = matchedCompound.split(/\s+/);
        prevReading = subParts[subParts.length - 1];
        tokens.push(matchedCompound);
        i += len;
        break;
      }
    }
    if (matchedCompound) continue;

    const single = lookupSingleKanji(ch, kanjiJsonMap, unihanMap, missingSet);
    if (single) {
      tokens.push(single);
      prevReading = single;
    }
    i += 1;
  }

  return tokens.length > 0 ? tokens.join(' ') : null;
}

function resolvePitch(wordText, kanaText, accents, overrideKey) {
  if (overrideKey && PITCH_OVERRIDES.has(overrideKey)) {
    return PITCH_OVERRIDES.get(overrideKey);
  }
  const { byPair, byKana } = accents;
  const plain = stripFurigana(wordText).replace(/\s+/g, '');
  const kana = kanaText.replace(/\s+/g, '');
  const maxMora = splitMorae(kana).length;

  const filterValid = (arr) =>
    arr ? arr.filter((n) => Number.isInteger(n) && n >= 0 && n <= maxMora) : [];

  let found = filterValid(byPair.get(`${plain}\t${kana}`));
  if (found.length > 0) return found;

  const cleanPlain = plain.replace(/\[[^\]]*\]/g, '').replace(/[〜～]/g, '');
  const cleanKana = kana.replace(/\[[^\]]*\]/g, '').replace(/[〜～]/g, '');
  found = filterValid(byPair.get(`${cleanPlain}\t${cleanKana}`));
  if (found.length > 0) return found;

  if (cleanPlain.endsWith('する') && cleanKana.endsWith('する')) {
    const stemPlain = cleanPlain.slice(0, -2);
    const stemKana = cleanKana.slice(0, -2);
    found = filterValid(byPair.get(`${stemPlain}\t${stemKana}`));
    if (found.length > 0) return found;
  }

  // Không fallback theo kana cho hậu tố/thán từ mang dấu `〜`/`？` để tránh khớp nhầm từ đồng âm.
  if (!/[〜～？?]/.test(plain)) {
    const kanaSet = byKana.get(cleanKana);
    if (kanaSet && kanaSet.size === 1) {
      const only = [...kanaSet][0].split(',').map(Number);
      found = filterValid(only);
      if (found.length > 0) return found;
    }
  }

  return null;
}

function buildUpdatedWord(word, updates) {
  const next = {};
  const metaKeys = new Set(['hanviet', 'pitch', 'masuPitch', 'notes']);
  let insertedMeta = false;

  const writeMeta = () => {
    if (insertedMeta) return;
    insertedMeta = true;
    if (updates.hanviet) next.hanviet = updates.hanviet;
    if (updates.pitch) next.pitch = updates.pitch;
    if (updates.masuPitch) next.masuPitch = updates.masuPitch;
    if (updates.notes) next.notes = updates.notes;
  };

  for (const [key, val] of Object.entries(word)) {
    if (metaKeys.has(key)) continue;
    if (key === 'illustration') {
      writeMeta();
    }
    next[key] = val;
  }
  writeMeta();
  return next;
}

async function main() {
  await ensureSources();

  const kanjiJsonMap = loadKanjiJsonReadings();
  const unihanMap = loadUnihanReadings();
  const accents = loadKanjiumAccents();
  const missingKanji = new Set();

  let totalWords = 0;
  let wordsWithKanji = 0;
  let hanvietCount = 0;
  let pitchCount = 0;
  let masuPitchCount = 0;
  let notesCount = 0;

  const staged = [];

  for (let lesson = 1; lesson <= 25; lesson += 1) {
    const fileName = `lesson-${String(lesson).padStart(2, '0')}.json`;
    const filePath = path.join(VOCAB_DIR, fileName);
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

    const updatedWords = data.words.map((word) => {
      totalWords += 1;
      const key = `${lesson}:${word.id}`;
      const head = extractHeadword(word.word);
      const hasKanji = KANJI_CHAR_RE.test(head);
      if (hasKanji) wordsWithKanji += 1;

      const hanviet = hasKanji ? resolveHanviet(word.word, kanjiJsonMap, unihanMap, missingKanji) : null;
      if (hanviet) hanvietCount += 1;

      const pitch = resolvePitch(word.word, word.kana, accents, key);
      if (pitch) pitchCount += 1;

      let masuPitch = null;
      if (word.verbForms?.masuKana) {
        if (MASU_PITCH_OVERRIDES.has(key)) {
          masuPitch = MASU_PITCH_OVERRIDES.get(key);
          masuPitchCount += 1;
        } else {
          const candidate = resolvePitch(word.verbForms.masu, word.verbForms.masuKana, accents, null);
          const def = defaultMasuPitch(word.verbForms.masuKana);
          if (candidate && (def === null || candidate.length !== 1 || candidate[0] !== def)) {
            masuPitch = candidate;
            masuPitchCount += 1;
          }
        }
      }

      const notes = NOTES_BY_KEY.get(key) ?? null;
      if (notes) notesCount += 1;

      return buildUpdatedWord(word, { hanviet, pitch, masuPitch, notes });
    });

    const updatedData = { ...data, words: updatedWords };
    staged.push({ lesson, filePath, updatedData, content: `${JSON.stringify(updatedData, null, 2)}\n` });
  }

  // Validate toàn bộ 25 bài trước khi ghi ra đĩa để tránh ghi dở khi có lỗi.
  if (missingKanji.size > 0) {
    throw new Error(`Missing Kanji characters (${missingKanji.size}): ${[...missingKanji].join(', ')}`);
  }
  for (const { lesson, updatedData } of staged) {
    for (const w of updatedData.words) {
      const head = extractHeadword(w.word);
      if (!KANJI_CHAR_RE.test(head) && w.hanviet) {
        throw new Error(`L${lesson}:${w.id} has non-kanji headword but received hanviet "${w.hanviet}"`);
      }
      const validatePitch = (arr, kana, label) => {
        const maxMora = splitMorae(kana).length;
        const seen = new Set();
        for (const n of arr) {
          if (!Number.isInteger(n) || n < 0 || n > maxMora || seen.has(n)) {
            throw new Error(`L${lesson}:${w.id} invalid ${label} ${JSON.stringify(arr)} for "${kana}"`);
          }
          seen.add(n);
        }
      };
      if (w.pitch) validatePitch(w.pitch, w.kana, 'pitch');
      if (w.masuPitch) {
        if (!w.verbForms?.masuKana) throw new Error(`L${lesson}:${w.id} has masuPitch without masuKana`);
        validatePitch(w.masuPitch, w.verbForms.masuKana, 'masuPitch');
      }
    }
  }

  for (const { filePath, content } of staged) {
    fs.writeFileSync(filePath, content, 'utf8');
  }

  console.log('Missing Kanji characters:', missingKanji.size);
  console.log({
    totalWords,
    wordsWithKanji,
    hanvietCount,
    pitchCount,
    pitchCoveragePct: Number(((pitchCount / totalWords) * 100).toFixed(1)),
    masuPitchCount,
    notesCount,
  });
}

await main();
