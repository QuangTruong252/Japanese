export const passageItems = (passages, voice) =>
  passages.filter((p) => p.kind === 'passage').flatMap((p) => p.sentences.map((s) => ({ id: s.id, jp: s.jp, voice })));
