export const passageItems = (passages, voice) =>
  passages.filter((p) => p.kind === 'passage').flatMap((p) => p.sentences.map((s) => ({ id: s.id, jp: s.jp, voice })));

export const passageLesson = ({ coverage }) =>
  Math.max(...[coverage.vocab, coverage.grammar].flatMap(({ byLesson }) => Object.keys(byLesson).map(Number)));
