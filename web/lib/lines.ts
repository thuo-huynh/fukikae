// The Lines a visitor can try on the landing page, from the app's own sample.
import { parseWords } from "../../ui/src/sample";

export const LINES = [
  { at: "4:21", vi: "Hôm nay mình đã đến một ngôi chùa cổ ở Kyoto.", words: parseWords("s:今日[きょう]|p:は|京都[きょうと]|p:の|古[ふる]い|お寺[てら]|p:に|v:行[い]きました|。") },
  { at: "4:34", vi: "Khu vườn rất yên tĩnh và đẹp.", words: parseWords("s:庭[にわ]|p:が|とても|静[しず]か|p:で|、|v:きれいでした|。") },
  { at: "4:45", vi: "Lần nào cũng có điều mới để khám phá.", words: parseWords("毎回[まいかい]|、|新[あたら]しい|s:発見[はっけん]|p:が|v:あります|。") },
];

export interface Entry {
  /** The dictionary form, when the Line has another. */
  lemma?: string;
  reading: string;
  romaji: string;
  hanViet?: string;
  kind: string;
  meaning: string;
}

export const ENTRIES: Record<string, Entry> = {
  今日: { reading: "きょう", romaji: "kyou", hanViet: "KIM NHẬT", kind: "danh từ", meaning: "hôm nay" },
  京都: { reading: "きょうと", romaji: "kyouto", hanViet: "KINH ĐÔ", kind: "danh từ riêng", meaning: "Kyoto" },
  古い: { reading: "ふるい", romaji: "furui", hanViet: "CỔ", kind: "tính từ đuôi い", meaning: "cũ, cổ" },
  お寺: { reading: "おてら", romaji: "otera", hanViet: "TỰ", kind: "danh từ", meaning: "chùa" },
  行きました: { lemma: "行く", reading: "いく", romaji: "iku", hanViet: "HÀNH", kind: "động từ nhóm 1", meaning: "đi" },
  庭: { reading: "にわ", romaji: "niwa", hanViet: "ĐÌNH", kind: "danh từ", meaning: "vườn, sân vườn" },
  とても: { reading: "とても", romaji: "totemo", kind: "phó từ", meaning: "rất" },
  静か: { reading: "しずか", romaji: "shizuka", hanViet: "TĨNH", kind: "tính từ đuôi な", meaning: "yên tĩnh, tĩnh lặng" },
  きれいでした: { lemma: "綺麗", reading: "きれい", romaji: "kirei", hanViet: "KHỈ LỆ", kind: "tính từ đuôi な", meaning: "đẹp, sạch" },
  毎回: { reading: "まいかい", romaji: "maikai", hanViet: "MỖI HỒI", kind: "danh từ", meaning: "mỗi lần, lần nào cũng" },
  新しい: { reading: "あたらしい", romaji: "atarashii", hanViet: "TÂN", kind: "tính từ đuôi い", meaning: "mới" },
  発見: { reading: "はっけん", romaji: "hakken", hanViet: "PHÁT KIẾN", kind: "danh từ", meaning: "sự phát hiện, sự khám phá" },
  あります: { lemma: "ある", reading: "ある", romaji: "aru", kind: "động từ nhóm 1", meaning: "có" },
};
