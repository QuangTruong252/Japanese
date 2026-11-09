/** Câu của bài đọc dạng đoạn văn; không thuộc nhân vật nào nên dùng giọng người kể. Bài hội thoại đã có audio ở nguồn dialogues. */
export const passageItems = (passages, voice) =>
  passages.filter((p) => p.kind === 'passage').flatMap((p) => p.sentences.map((s) => ({ id: s.id, jp: s.jp, voice })));
